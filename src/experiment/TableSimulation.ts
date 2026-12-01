import RAPIER from '@dimforge/rapier3d-compat';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { SeededRandom } from '../core/SeededRandom';
import { SettlementLedger } from '../core/SettlementLedger';
import type { MiniGameBall } from '../draw/miniGameDraw';
import { PIECES, PIECE_SHAPES, QUALIFICATION_RADII, type PieceShape, type ShapeSelection } from './pieces';
import { PUSHER_BOX, STAGES, pusherTopY, type Outlet } from './tableLayout';
import { applyRollingDrag, createBallTowerCollider, createPieceBody, createTableBodies, positionPusher } from './tablePhysics';

const { ball, physics, table, seed } = EXPERIMENT_CONFIG;
type Tuning = typeof DEFAULT_TUNING;

export type ExperimentEvent =
  | { type: 'settled'; id: string; outlet: Outlet; qualified: boolean; miniGame?: MiniGameBall; total: number; simulationSeconds: number }
  | { type: 'recovered'; id: string; qualified: boolean; miniGame?: MiniGameBall; simulationSeconds: number };

interface LivePiece {
  id: string;
  number: number;
  shape: PieceShape;
  qualified: boolean;
  miniGame?: MiniGameBall;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
}

const feedInterval = 0.55;
const stressBatchSize = 12;
const jackpotFeedInterval = 0.38;

export class TableSimulation {
  readonly world = new RAPIER.World(physics.gravity);
  readonly pieces = new Map<number, LivePiece>();
  readonly outlets = { front: 0, left: 0, right: 0 };
  readonly tuning: Tuning;
  readonly pushers: ReturnType<typeof createTableBodies>['pushers'];
  running = false;
  recovered = 0;
  peakActive = 0;
  totalSpawned = 0;
  seconds = 0;
  stressFed = 0;
  stressTotal = 0;
  crowdStress = false;
  qualification: 'idle' | 'queued' | 'on-table' = 'idle';

  private readonly queue = new RAPIER.EventQueue(true);
  private readonly surfaces: ReturnType<typeof createTableBodies>['surfaces'];
  private readonly outletByHandle: ReturnType<typeof createTableBodies>['outletByHandle'];
  private readonly random = new SeededRandom(seed);
  private readonly ledger = new SettlementLedger();
  private readonly feedOrders: Array<{ remaining: number; shape: ShapeSelection; stress: boolean; miniGame?: MiniGameBall; jackpot?: true; qualificationSupport?: true }> = [];
  private feedTimer = 0;
  private nextQualificationAttempt = 0;
  private dropQualification = false;
  private driveSeconds = 0;
  private readonly exits = new Map<number, Outlet>();
  private tower: RAPIER.Collider | undefined;

  constructor(tuning: Tuning, initialShape: ShapeSelection, populate: boolean, private readonly onEvent?: (event: ExperimentEvent) => void, preloadGate = false) {
    this.tuning = { ...tuning };
    this.world.timestep = physics.fixedStepSeconds;
    const { surfaces, pushers, outletByHandle } = createTableBodies(this.world, tuning.friction);
    this.surfaces = surfaces;
    this.pushers = pushers;
    this.outletByHandle = outletByHandle;
    if (populate) this.populate(initialShape, preloadGate);
  }

  get queued(): number { return this.feedOrders.reduce((sum, order) => sum + order.remaining, 0); }
  get jackpotQueued(): number { return this.feedOrders.reduce((sum, order) => sum + (order.jackpot ? order.remaining : 0), 0); }
  get feedingEarnedQualification(): boolean { return this.dropQualification && this.qualification === 'on-table'; }

  enqueueQualificationSupport(): void {
    this.feedOrders.push({ remaining: ball.spawnBatchSize, shape: 'sphere', stress: false, jackpot: true, qualificationSupport: true });
  }

  setTuning<K extends keyof Tuning>(key: K, value: Tuning[K]): void {
    this.tuning[key] = value;
    if (key === 'friction') {
      for (const collider of this.surfaces) collider.setFriction(value);
      this.tower?.setFriction(value);
      for (const { collider } of this.pieces.values()) collider.setFriction(value);
    }
    if (key === 'rollingDrag') {
      for (const { body } of this.pieces.values()) applyRollingDrag(body, value);
    }
  }

  enqueue(count: number, shape: ShapeSelection, stress = false): void {
    this.feedOrders.push({ remaining: count, shape, stress });
    if (stress) this.stressTotal += count;
  }

  setBallTower(enabled: boolean): void {
    if (enabled && !this.tower) this.tower = createBallTowerCollider(this.world, this.tuning.friction);
    else if (!enabled && this.tower) {
      this.world.removeCollider(this.tower, true);
      this.tower = undefined;
    }
  }

  enqueueMiniGameBall(miniGame: MiniGameBall): void {
    const index = this.feedOrders.findIndex((order) => !order.jackpot);
    this.feedOrders.splice(index < 0 ? this.feedOrders.length : index, 0, { remaining: 1, shape: 'sphere', stress: false, miniGame });
  }

  enqueueJackpotBalls(count: number): void {
    this.feedOrders.unshift({ remaining: count, shape: 'sphere', stress: false, jackpot: true });
    this.feedTimer = Math.min(this.feedTimer, jackpotFeedInterval);
  }

  startStressFeed(shape: ShapeSelection): void {
    this.stressFed = this.totalSpawned;
    this.stressTotal = this.stressFed;
    this.enqueue(ball.stressCount - this.stressFed, shape, true);
  }

  loadCrowdStress(count: 600 | 1000): void {
    this.crowdStress = true;
    this.stressTotal = count;
    const spacing = 0.322;
    const columns = 12;
    const slots = STAGES.flatMap((stage) => {
      const rows = Math.floor((stage.frontZ - stage.rearZ - 0.45) / spacing) + 1;
      return Array.from({ length: columns * rows }, (_, index) => ({
        x: (index % columns - (columns - 1) / 2) * spacing,
        z: stage.frontZ - 0.22 - Math.floor(index / columns) * spacing,
        y: stage.topY + 0.035,
      }));
    });
    for (let index = 0; index < count; index += 1) {
      const { x, y, z } = slots[index % slots.length]!;
      const layer = Math.floor(index / slots.length);
      this.createPiece(x + (layer % 2 ? 0.017 : 0), y + layer * spacing, z, 'sphere');
    }
    this.stressFed = count;
  }

  requestQualification(source: 'test' | 'earned' = 'test'): boolean {
    if (this.qualification !== 'idle' || this.stressTotal) return false;
    this.qualification = 'queued';
    this.dropQualification = source === 'earned';
    this.placeQualification();
    return true;
  }

  step(dt: number): void {
    this.seconds += dt;
    this.feedTimer -= dt;
    if (this.qualification === 'queued' && this.seconds >= this.nextQualificationAttempt) this.placeQualification();
    if (this.feedTimer <= 0) this.feed();

    if (this.running) this.driveSeconds += dt;
    if (this.running) this.pushers.forEach((body, index) => positionPusher(body, index, this.driveSeconds));
    this.world.step(this.queue);
    this.collectExits();

    // Bounds can be sampled at 30 Hz. Exit sensors still run every physics step.
    if (Math.floor((this.seconds - dt) * 30) !== Math.floor(this.seconds * 30)) {
      for (const [handle, piece] of this.pieces) {
        if (piece.body.isSleeping()) continue;
        const position = piece.body.translation();
        if (position.y >= -1.5 && Math.abs(position.x) <= 6 && position.z >= table.upper.rearZ - 3.5 && position.z <= table.lower.frontZ + 3) continue;
        this.remove(handle, piece);
        this.recovered += 1;
        this.onEvent?.({ type: 'recovered', id: piece.id, qualified: piece.qualified, miniGame: piece.miniGame, simulationSeconds: this.seconds });
      }
    }
  }

  dispose(): void {
    this.queue.free();
    this.world.free();
  }

  private createPiece(x: number, y: number, z: number, selection: ShapeSelection | 'qualification', options: {
    resting?: boolean; miniGame?: MiniGameBall; jackpot?: true;
  } = {}): void {
    const number = this.totalSpawned + 1;
    const shape = selection === 'mixed' ? PIECE_SHAPES[(number - 1) % PIECE_SHAPES.length]! : selection;
    const qualified = shape === 'qualification';
    const { body, collider } = createPieceBody(
      this.world, { x, y: y + PIECES[shape].clearance, z }, shape,
      qualified ? 0 : this.random.range(-Math.PI, Math.PI), this.tuning.friction, this.tuning.rollingDrag,
    );
    if (options.jackpot) body.setLinvel({ x: 0, y: 0, z: 0.85 }, true);
    const id = `ball-${String(number).padStart(4, '0')}`;
    this.pieces.set(collider.handle, { id, number, shape, qualified, miniGame: options.miniGame, body, collider });
    if (options.resting) body.sleep();
    this.totalSpawned = number;
    this.peakActive = Math.max(this.peakActive, this.pieces.size);
  }

  private populate(shape: ShapeSelection, preloadGate: boolean): void {
    for (const stage of STAGES) {
      // Fit the starting rows in front of the parked slabs, with a center slot for JPC on the lower deck.
      const lower = stage === table.lower;
      const count = ball.initialCount / STAGES.length + (lower ? 6 : stage === table.middle ? -6 : 0);
      const columns = lower ? 9 : stage === table.middle ? 8 : 7;
      const centerColumn = (columns - 1) / 2;
      const columnSpacing = 4.08 / (columns - 1);
      const lipSetback = lower ? 0.145 : 0.18;
      const rowSpacing = lower ? 0.30 : 0.305;
      for (let index = 0; index < count; index += 1) {
        const slot = lower && index >= centerColumn ? index + 1 : index;
        const column = slot % columns - centerColumn;
        // Leave the outermost starting lanes clear of the recessed side lips.
        const edgeClearance = lower && Math.abs(column) === centerColumn ? 0.35 : 0;
        const lateralJitter = this.random.range(-0.013, 0.013);
        const x = column * columnSpacing - Math.sign(column) * edgeClearance + (lower && column === 0 ? 0 : lateralJitter);
        // Set the middle lane back to leave space for the longer qualification ball at the front.
        const laneSetback = lower && slot % columns === centerColumn ? 0.23 : 0;
        const z = stage.frontZ - lipSetback - Math.floor(slot / columns) * rowSpacing - laneSetback + this.random.range(-0.005, 0.005);
        // The first session has a visible blue target near the front.
        const gate = preloadGate && lower && slot === 2;
        this.createPiece(x, stage.topY + 0.001, z, gate ? 'sphere' : shape, { resting: true, miniGame: gate ? 'gate' : undefined });
      }
    }
  }

  private placeQualification(): void {
    this.nextQualificationAttempt = this.seconds + 0.25;
    if (this.pieces.size >= this.tuning.activeLimit) return;
    if (this.dropQualification) {
      this.createPiece(0, table.lower.topY + 0.82, table.lower.frontZ - 0.38, 'qualification');
      this.qualification = 'on-table';
      return;
    }
    const hull = new RAPIER.ConvexPolyhedron(PIECES.qualification.vertices);
    const rotation = { x: 0, y: 0, z: 0, w: 1 };
    const slabFront = this.pushers[2]!.translation().z + PUSHER_BOX.size[2] / 2;
    const pieces = Array.from(this.pieces.values());
    for (const offset of [0.16, 0.70, 1.045, 1.15]) {
      const z = table.lower.frontZ - offset;
      if (z - QUALIFICATION_RADII.z <= slabFront) continue;
      for (const x of [0, -0.68, 0.68]) {
        const position = { x, y: table.lower.topY + PIECES.qualification.clearance + 0.001, z };
        const occupied = pieces.some(({ body, collider }) => {
          const point = body.translation();
          return Math.abs(point.y - position.y) <= 0.50 && Math.hypot(point.x - x, point.z - z) <= 0.50
            && hull.intersectsShape(position, rotation, collider.shape, point, body.rotation());
        });
        if (occupied) continue;
        this.createPiece(x, table.lower.topY + 0.001, z, 'qualification', { resting: true });
        this.qualification = 'on-table';
        return;
      }
    }
  }

  private feed(): void {
    const order = this.feedOrders[0];
    if (!order) return;
    const count = Math.min(order.remaining, order.stress || order.jackpot ? stressBatchSize : ball.spawnBatchSize, this.tuning.activeLimit - this.pieces.size);
    if (count <= 0) return;

    const feedZ = table.upper.rearZ + 0.43;
    const upperFront = this.pushers[0]!.translation().z + PUSHER_BOX.size[2] / 2;
    // Keep the order queued while the pusher is under the roof or moving past the feed point.
    if (!order.stress && !order.jackpot && (upperFront < feedZ + 0.46
      || (this.running && this.driveSeconds % table.cycleSeconds > table.cycleSeconds / 2))) return;

    const laneCount = 12;
    const lanes = Array.from({ length: laneCount }, (_, index) => index);
    for (let index = lanes.length - 1; index > 0; index -= 1) {
      const other = Math.floor(this.random.next() * (index + 1));
      [lanes[index], lanes[other]] = [lanes[other]!, lanes[index]!];
    }
    for (let index = 0; index < count; index += 1) {
      const laneX = order.qualificationSupport ? (index - (count - 1) / 2) * 0.32 : (lanes[index]! - (laneCount - 1) / 2) * 0.383;
      const x = laneX + this.random.range(-0.015, 0.015);
      const stressStage = order.stress ? (this.stressFed + index) % STAGES.length : 0;
      if (order.jackpot) {
        // Each wave lands on the final deck behind the cutouts, where it can push the existing pile.
        const feedCenter = order.qualificationSupport ? table.lower.frontZ - 1.06 : table.sideOpening.rearZ - 0.26;
        const z = feedCenter + this.random.range(-0.11, 0.11);
        this.createPiece(x, table.lower.topY + 0.55, z, 'sphere', { jackpot: true });
      } else if (order.stress) {
        const stage = STAGES[stressStage]!;
        const z = (stage.rearZ + stage.frontZ) / 2 + 0.23 + this.random.range(-0.11, 0.11);
        this.createPiece(x, stage.topY + 0.30, z, order.shape);
      } else {
        this.createPiece(x, pusherTopY(0) + 0.30, feedZ + this.random.range(-0.045, 0.045), order.shape, { miniGame: order.miniGame });
      }
    }
    order.remaining -= count;
    if (order.stress) this.stressFed += count;
    if (order.remaining === 0) this.feedOrders.shift();
    this.feedTimer = order.jackpot ? jackpotFeedInterval : feedInterval;
  }

  private collectExits(): void {
    this.exits.clear();
    this.queue.drainCollisionEvents((first, second, started) => {
      if (!started) return;
      const firstOutlet = this.outletByHandle.get(first);
      const outlet = firstOutlet ?? this.outletByHandle.get(second);
      if (!outlet) return;
      const handle = firstOutlet ? second : first;
      const piece = this.pieces.get(handle);
      if (piece && this.ledger.settle(piece.id)) this.exits.set(handle, outlet);
    });

    for (const [handle, outlet] of this.exits) {
      const piece = this.pieces.get(handle)!;
      this.remove(handle, piece);
      const total = ++this.outlets[outlet];
      this.onEvent?.({ type: 'settled', id: piece.id, outlet, qualified: piece.qualified, miniGame: piece.miniGame, total, simulationSeconds: this.seconds });
    }
  }

  private remove(handle: number, piece: LivePiece): void {
    this.pieces.delete(handle);
    this.world.removeRigidBody(piece.body);
    if (piece.qualified) this.qualification = 'idle';
  }
}
