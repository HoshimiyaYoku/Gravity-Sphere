import { towerLevels, REGULAR_BALL_TOWER, type BallTowerReward } from '../config/ballTower';
import RAPIER from '@dimforge/rapier3d-compat';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { SeededRandom } from '../core/SeededRandom';
import { SettlementLedger } from '../core/SettlementLedger';
import type { MiniGameBall } from '../draw/miniGameDraw';
import { PIECES, PIECE_SHAPES, type PieceShape, type ShapeSelection } from './pieces';
import { ballTowerLayout, CATCH_FLOOR_Y, CATCH_SETTLE_Y, cylinderTowerBalls, initialSurfaceY, LOWER_STAGE, pusherStroke, PUSHER_BOX, STAGES, TRAY_FRONT_Z, UPPER_FEED, UPPER_RAILS, upperRailGeometry, type FeedSide, type Outlet, type UpperFeed } from './tableLayout';
import { applyRollingDrag, createBallTower, createPieceBody, createTableBodies, createUpperFeedRails, positionPusher } from './tablePhysics';

const { ball, physics, table, seed } = EXPERIMENT_CONFIG;
type Tuning = typeof DEFAULT_TUNING;

export type ExperimentEvent =
  | { type: 'tower-scattered'; reward: BallTowerReward; cause: 'front' | 'tipped'; position: RAPIER.Vector; simulationSeconds: number }
  | { type: 'settled'; id: string; outlet: Outlet; towerValue?: number; qualified: boolean; miniGame?: MiniGameBall; total: number; simulationSeconds: number }
  | { type: 'recovered'; id: string; qualified: boolean; miniGame?: MiniGameBall; simulationSeconds: number };

interface LivePiece {
  id: string;
  number: number;
  shape: PieceShape;
  qualified: boolean;
  gold?: boolean;
  towerValue?: number;
  miniGame?: MiniGameBall;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
}

const feedRoutes = ['playerLeft', 'playerRight', 'reward'] as const;
type FeedRoute = typeof feedRoutes[number] | 'stress';
type PlayerBatch = { count: number; shape: ShapeSelection };

interface FeedOrder {
  route: FeedRoute;
  remaining: number;
  shape: ShapeSelection | 'reward' | 'qualification';
  miniGame?: MiniGameBall;
}

const railFeedInterval = 0.20;
const stressFeedInterval = 0.55;
const stressBatchSize = 12;
const audibleImpactImpulse = 0.003;
const impactSpacingSeconds = 0.15;
const maxImpactChecksPerStep = 12;

export class TableSimulation {
  readonly world = new RAPIER.World(physics.gravity);
  readonly pieces = new Map<number, LivePiece>();
  readonly outlets = { front: 0, left: 0, right: 0 };
  ordinaryFront = 0;
  ordinarySide = 0;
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
  private readonly feedOrders: FeedOrder[] = [];
  private readonly feedReadyAt: Record<FeedRoute, number> = { playerLeft: 0, playerRight: 0, reward: 0, stress: 0 };
  private readonly lastRailBall: Partial<Record<UpperFeed, LivePiece>> = {};
  private nextFeedRoute = 0;
  private reserveAutoBatch?: () => PlayerBatch | undefined;
  private autoOrder?: FeedOrder;
  private nextAutoSide: FeedSide = 'left';
  private nextAutoAt = 0;
  private nextRewardRail: UpperFeed = 'playerLeft';
  private driveSeconds = 0;
  private readonly pendingExits = new Map<number, Outlet>();
  private onBallImpact?: () => void;
  private nextImpactAt = 0;
  tower: RAPIER.RigidBody | undefined;
  towerPhase: 'idle' | 'retracting' | 'lifting' | 'returning' | 'on-table' = 'idle';
  towerCredits = 0;
  activeTowerReward: BallTowerReward | undefined;
  private readonly towerOrders: BallTowerReward[] = [];
  private liftSeconds = 0;
  readonly towers = new Map<RAPIER.RigidBody, BallTowerReward>();
  private readonly frontTowers = new Set<number>();
  private reservedTowerBalls = 0;
  private liftX = 0;

  private freeLiftLane(reward: BallTowerReward): number | undefined {
    const layout = ballTowerLayout(reward);
    return [0, -1.49, 1.49].find(x => {
      for (const body of this.towers.keys()) {
        const pos = body.translation();
        if (Math.hypot(pos.x - x, pos.z - layout.center[2]) < layout.size[0] + 0.08) return false;
      }
      return true;
    });
  }
  private lowerDriveSeconds = 0;

  constructor(tuning: Tuning, initialShape: ShapeSelection, populate: boolean, private readonly onEvent?: (event: ExperimentEvent) => void, preloadGate = false, private readonly onPlayerLaunch?: () => void) {
    this.tuning = { ...tuning };
    this.world.timestep = physics.fixedStepSeconds;
    const { surfaces, pushers, outletByHandle } = createTableBodies(this.world, tuning.friction);
    this.surfaces = surfaces;
    this.pushers = pushers;
    this.outletByHandle = outletByHandle;
    for (const rail of UPPER_RAILS) createUpperFeedRails(this.world, rail);
    if (populate) this.populate(initialShape, preloadGate);
  }

  get queued(): number { return this.feedOrders.reduce((sum, order) => sum + order.remaining, 0); }
  get rewardQueued(): number { return this.feedOrders.reduce((sum, order) => sum + (order.route === 'reward' ? order.remaining : 0), 0); }

  get towerQueued(): number { return this.towerOrders.length; }
  get jackpotTowersQueued(): number { return this.towerOrders.filter(tower => tower.kind === 'jackpot').length; }

  setBallImpactListener(listener?: () => void): void {
    if (this.stressTotal) listener = undefined;
    if (this.onBallImpact === listener) return;
    this.onBallImpact = listener;
    const events = listener ? RAPIER.ActiveEvents.COLLISION_EVENTS : RAPIER.ActiveEvents.NONE;
    for (const piece of this.pieces.values()) {
      if (!PIECES[piece.shape].vertices) piece.collider.setActiveEvents(events);
    }
  }

  setTuning<K extends keyof Tuning>(key: K, value: Tuning[K]): void {
    this.tuning[key] = value;
    if (key === 'friction') {
      for (const collider of this.surfaces) collider.setFriction(value);
      for (const { collider } of this.pieces.values()) collider.setFriction(value);
    }
    if (key === 'rollingDrag') {
      for (const { body, shape } of this.pieces.values()) applyRollingDrag(body, value, shape);
    }
  }

  enqueue(count: number, shape: ShapeSelection, side: FeedSide = 'left'): FeedOrder {
    const order: FeedOrder = { route: side === 'left' ? 'playerLeft' : 'playerRight', remaining: count, shape };
    this.feedOrders.push(order);
    return order;
  }

  get autoFeeding(): boolean { return this.reserveAutoBatch !== undefined; }

  startAutoFeed(reserve: () => PlayerBatch | undefined): void {
    if (this.stressTotal || this.autoFeeding) return;
    this.reserveAutoBatch = reserve;
    this.nextAutoAt = this.seconds;
    this.nextAutoSide = 'left';
    this.running = true;
  }

  stopAutoFeed(): number {
    this.reserveAutoBatch = undefined;
    const order = this.autoOrder;
    this.autoOrder = undefined;
    if (!order || !order.remaining) return 0;
    this.feedOrders.splice(this.feedOrders.indexOf(order), 1);
    return order.remaining;
  }

  private scheduleAutoFeed(): void {
    if (!this.reserveAutoBatch || !this.running || this.seconds < this.nextAutoAt || this.autoOrder?.remaining) return;
    if (this.feedOrders.some(order => order.route === 'playerLeft' || order.route === 'playerRight')) return;
    const batch = this.reserveAutoBatch();
    if (!batch) {
      this.stopAutoFeed();
      return;
    }
    this.autoOrder = this.enqueue(batch.count, batch.shape, this.nextAutoSide);
    this.nextAutoSide = this.nextAutoSide === 'left' ? 'right' : 'left';
    this.nextAutoAt = this.seconds + ball.autoFeedInterval;
  }

  requestTower(reward: BallTowerReward = REGULAR_BALL_TOWER): void {
    this.towerOrders.push(reward);
  }

  private stepLowerPusher(dt: number): void {
    const pusher = this.pushers[LOWER_STAGE]!;
    const next = this.towerOrders[0];
    const hasRoom = !next || this.pieces.size + this.reservedTowerBalls + 9 * towerLevels(next) <= ball.hardLimit;
    if (next && hasRoom && (this.towerPhase === 'idle' || this.towerPhase === 'on-table')) {
      const lane = this.freeLiftLane(next);
      if (lane !== undefined) {
        this.tower = undefined;
        this.reservedTowerBalls += 9 * towerLevels(next);
        this.activeTowerReward = this.towerOrders.shift()!;
        this.towerPhase = 'retracting';
      }
    }
    const { restZ, parkedZ } = pusherStroke(LOWER_STAGE);
    const pos = pusher.translation();
    if (this.towerPhase === 'retracting') {
      const z = Math.max(parkedZ, pos.z - 1.2 * dt);
      pusher.setNextKinematicTranslation({ ...pos, z });
      if (Math.abs(pos.z - parkedZ) < 0.0001) {
        // A standing tower may slide across the lift while the slab retracts.
        const lane = this.freeLiftLane(this.activeTowerReward!);
        if (lane === undefined) {
          this.towerOrders.unshift(this.activeTowerReward!);
          this.reservedTowerBalls -= 9 * towerLevels(this.activeTowerReward!);
          this.activeTowerReward = undefined;
          this.towerPhase = 'returning';
          return;
        }
        this.liftX = lane;
        const layout = ballTowerLayout(this.activeTowerReward!);
        this.tower = createBallTower(this.world, { ...layout, center: [this.liftX, layout.center[1], layout.center[2]] });
        this.towers.set(this.tower, this.activeTowerReward!);
        this.liftSeconds = 0;
        this.towerPhase = 'lifting';
      }
    } else if (this.towerPhase === 'lifting') {
      this.liftSeconds += dt;
      const layout = ballTowerLayout(this.activeTowerReward!);
      const [, y, z] = layout.center;
      const progress = Math.min(1, this.liftSeconds / 1.25);
      this.tower!.setNextKinematicTranslation({ x: this.liftX, y: y - layout.size[1] * (1 - progress), z });
      if (progress === 1 && this.tower!.translation().y >= y - 0.0001) {
        this.tower!.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
        this.tower!.setLinvel({ x: 0, y: 0, z: 0 }, true);
        this.towerPhase = 'returning';
      }
    } else if (this.towerPhase === 'returning') {
      const z = Math.min(restZ, pos.z + 0.85 * dt);
      pusher.setNextKinematicTranslation({ ...pos, z });
      if (z === restZ) {
        this.towerPhase = this.tower ? 'on-table' : 'idle';
        this.lowerDriveSeconds = LOWER_STAGE * table.cycleSeconds * 0.31;
        if (this.activeTowerReward?.shape === 'cylinder') this.tower!.setEnabledRotations(true, true, true, true);
      }
    } else if (this.running) {
      this.lowerDriveSeconds += dt;
      positionPusher(pusher, LOWER_STAGE, this.lowerDriveSeconds);
    }
  }

  enqueueMiniGameBall(miniGame: MiniGameBall): void {
    this.feedOrders.unshift({ route: 'reward', remaining: 1, shape: 'reward', miniGame });
  }

  enqueueJackpotBalls(count: number): void {
    this.feedOrders.push({ route: 'reward', remaining: count, shape: 'sphere' });
  }

  startStressFeed(shape: ShapeSelection): void {
    this.setBallImpactListener(undefined);
    this.stressFed = this.totalSpawned;
    this.stressTotal = this.stressFed;
    const remaining = ball.stressCount - this.stressFed;
    this.feedOrders.push({ route: 'stress', remaining, shape });
    this.stressTotal += remaining;
  }

  loadCrowdStress(count: 600 | 1000): void {
    this.setBallImpactListener(undefined);
    this.crowdStress = true;
    this.stressTotal = count;
    const spacing = 0.322;
    const columns = 12;
    const slots = STAGES.flatMap((stage, stageIndex) => {
      const rows = Math.floor((stage.frontZ - stage.rearZ - 0.45) / spacing) + 1;
      return Array.from({ length: columns * rows }, (_, index) => {
        const z = stage.frontZ - 0.22 - Math.floor(index / columns) * spacing;
        const x = (index % columns - (columns - 1) / 2) * spacing;
        return { x, z, y: initialSurfaceY(stageIndex, x, z) + 0.035 };
      });
    });
    for (let index = 0; index < count; index += 1) {
      const { x, y, z } = slots[index % slots.length]!;
      const layer = Math.floor(index / slots.length);
      this.createPiece(x + (layer % 2 ? 0.017 : 0), y + layer * spacing, z, 'sphere');
    }
    this.stressFed = count;
  }

  requestQualification(): boolean {
    if (this.qualification !== 'idle' || this.stressTotal) return false;
    this.qualification = 'queued';
    this.feedReadyAt.reward = Math.max(this.feedReadyAt.reward, this.seconds + 0.28);
    this.feedOrders.unshift({ route: 'reward', remaining: 1, shape: 'qualification' });
    return true;
  }

  step(dt: number): void {
    this.seconds += dt;
    if (this.reserveAutoBatch) this.scheduleAutoFeed();
    const first = this.nextFeedRoute;
    for (let offset = 0; offset < feedRoutes.length; offset += 1) {
      const index = (first + offset) % feedRoutes.length;
      if (this.feed(feedRoutes[index]!)) this.nextFeedRoute = (index + 1) % feedRoutes.length;
    }
    this.feed('stress');

    if (this.running) {
      this.driveSeconds += dt;
      positionPusher(this.pushers[0]!, 0, this.driveSeconds);
    }
    this.stepLowerPusher(dt);
    this.world.step(this.queue);
    this.collectExits();
    for (const [body, reward] of this.towers) {
      if (body !== this.tower || this.towerPhase === 'on-table') this.scatterCylinderIfTipped(body, reward);
    }

    // Bounds can be sampled at 30 Hz. Exit sensors still run every physics step.
    if (Math.floor((this.seconds - dt) * 30) !== Math.floor(this.seconds * 30)) {
      for (const [body, reward] of this.towers) {
        if (body === this.tower && this.towerPhase !== 'on-table' || body.translation().y >= CATCH_FLOOR_Y - 0.4) continue;
        // A tower that escaped the cabinet still represents an unclaimed reward.
        this.towerOrders.unshift(reward);
        this.removeTower(body, reward);
      }
      for (const [handle, piece] of this.pieces) {
        if (piece.body.isSleeping()) continue;
        const position = piece.body.translation();
        if (position.y >= CATCH_FLOOR_Y - 0.4 && Math.abs(position.x) <= 6 && position.z >= table.upper.rearZ - 3.5 && position.z <= TRAY_FRONT_Z + 0.85) continue;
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

  private createPiece(x: number, y: number, z: number, selection: ShapeSelection | 'reward' | 'qualification', options: {
    resting?: boolean; towerValue?: number; miniGame?: MiniGameBall; velocity?: RAPIER.Vector;
  } = {}): LivePiece {
    const number = this.totalSpawned + 1;
    const shape = selection === 'mixed' ? PIECE_SHAPES[(number - 1) % PIECE_SHAPES.length]! : selection;
    const qualified = shape === 'qualification';
    const { body, collider } = createPieceBody(
      this.world, { x, y: y + PIECES[shape].clearance, z }, shape,
      qualified ? 0 : this.random.range(-Math.PI, Math.PI), this.tuning.friction, this.tuning.rollingDrag,
    );
    if (this.onBallImpact && !PIECES[shape].vertices) collider.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    if (options.velocity) body.setLinvel(options.velocity, true);
    const id = `ball-${String(number).padStart(4, '0')}`;
    const piece = { id, number, shape, qualified, gold: options.towerValue !== undefined, towerValue: options.towerValue, miniGame: options.miniGame, body, collider };
    this.pieces.set(collider.handle, piece);
    if (options.resting) body.sleep();
    this.totalSpawned = number;
    this.peakActive = Math.max(this.peakActive, this.pieces.size);
    return piece;
  }

  private populate(shape: ShapeSelection, preloadGate: boolean): void {
    const lowerStock = Math.round(ball.initialCount * 0.6);
    for (const [stageIndex, stage] of STAGES.entries()) {
      // Leave a clear center lane on the lower deck.
      const lower = stage === table.lower;
      const count = lower ? lowerStock : ball.initialCount - lowerStock;
      const columns = lower ? 11 : 9;
      const centerColumn = (columns - 1) / 2;
      const columnSpacing = (lower ? 3.64 : 4.08) / (columns - 1);
      const lipSetback = lower ? 0.145 : 0.18;
      const rowSpacing = lower ? 0.30 : 0.305;
      for (let index = 0; index < count; index += 1) {
        const slot = lower && index >= centerColumn ? index + 1 : index;
        const column = slot % columns - centerColumn;
        const lateralJitter = this.random.range(-0.013, 0.013);
        const x = column * columnSpacing + (lower && column === 0 ? 0 : lateralJitter);
        // Set the center of the starting stock back from the lower lip.
        const laneSetback = lower && slot % columns === centerColumn ? 0.23 : 0;
        const z = stage.frontZ - lipSetback - Math.floor(slot / columns) * rowSpacing - laneSetback + this.random.range(-0.005, 0.005);
        // The first session has a visible blue target near the front.
        const gate = preloadGate && lower && slot === 0;
        if (gate) this.createPiece(0, stage.topY + 0.001, stage.frontZ - lipSetback, 'reward', { resting: true, miniGame: 'gate' });
        else this.createPiece(x, initialSurfaceY(stageIndex, x, z) + 0.001, z, shape, { resting: true });
      }
    }
  }

  private feed(route: FeedRoute): boolean {
    const towerToAccommodate = this.towerOrders[0];
    const reserve = towerToAccommodate ? 9 * towerLevels(towerToAccommodate) : 0;
    const limit = Math.min(this.tuning.activeLimit, ball.hardLimit - this.reservedTowerBalls - reserve);
    if (this.seconds < this.feedReadyAt[route] || this.pieces.size >= limit) return false;
    const orderIndex = this.feedOrders.findIndex((order) => order.route === route);
    const order = this.feedOrders[orderIndex];
    if (!order) return false;
    let count = 1;
    if (route === 'stress') {
      count = Math.min(order.remaining, stressBatchSize, limit - this.pieces.size);
      this.feedStress(order, count);
    } else {
      const rail = route === 'reward' ? this.nextRewardRail : route;
      if (!this.railHasRoom(rail, order.shape)) return false;
      this.releaseFromUpperRail(rail, order);
      if (route === 'reward') this.nextRewardRail = rail === 'playerLeft' ? 'playerRight' : 'playerLeft';
    }
    order.remaining -= count;
    if (order.remaining === 0) this.feedOrders.splice(orderIndex, 1);
    this.feedReadyAt[route] = this.seconds + (route === 'stress' ? stressFeedInterval : railFeedInterval);
    if (route === 'playerLeft' || route === 'playerRight') this.onPlayerLaunch?.();
    return true;
  }

  private railHasRoom(rail: UpperFeed, nextShape: FeedOrder['shape']): boolean {
    const last = this.lastRailBall[rail];
    if (!last || this.pieces.get(last.collider.handle) !== last) return true;
    const { start, run, yaw, drop } = upperRailGeometry(rail);
    const { x, y, z } = last.body.translation();
    const dx = x - start[0];
    const dz = z - start[2];
    const progress = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    const across = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    if (progress > run + 0.12 || Math.abs(across) > 0.44 || y < start[1] - drop * Math.max(0, progress) / run - 0.08) return true;
    // Irregular pieces may tumble in place. Wait until they, and larger qualification balls, clear the rail.
    if ((last.shape !== 'sphere' && last.shape !== 'reward') || (nextShape !== 'sphere' && nextShape !== 'reward')) return false;
    const releasePoint = 0.13;
    return progress >= releasePoint + PIECES[last.shape].clearance + PIECES[nextShape].clearance + 0.15;
  }

  private releaseFromUpperRail(rail: UpperFeed, order: FeedOrder): void {
    const { start, yaw, speed, length, run, drop } = upperRailGeometry(rail);
    const rollRadius = order.shape === 'reward' || order.shape === 'qualification' ? PIECES[order.shape].clearance : ball.radius;
    const height = Math.sqrt((rollRadius + UPPER_FEED.radius) ** 2 - UPPER_FEED.halfGauge ** 2) * length / run;
    const clearance = order.shape === 'mixed' ? PIECES[PIECE_SHAPES[this.totalSpawned % PIECE_SHAPES.length]!].clearance : PIECES[order.shape].clearance;
    const onward = 0.13;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    this.lastRailBall[rail] = this.createPiece(start[0] + onward * sin, start[1] - onward * drop / run + height + 0.007 - clearance,
      start[2] + onward * cos, order.shape, { miniGame: order.miniGame, velocity: { x: speed * sin, y: -speed * drop / run, z: speed * cos } });
    if (order.shape === 'qualification') this.qualification = 'on-table';
  }

  private feedStress(order: FeedOrder, count: number): void {
    const laneCount = 12;
    const lanes = Array.from({ length: laneCount }, (_, index) => index);
    for (let index = lanes.length - 1; index > 0; index -= 1) {
      const other = Math.floor(this.random.next() * (index + 1));
      [lanes[index], lanes[other]] = [lanes[other]!, lanes[index]!];
    }
    for (let index = 0; index < count; index += 1) {
      const x = (lanes[index]! - (laneCount - 1) / 2) * 0.383 + this.random.range(-0.015, 0.015);
      // Load the pressure line on the long final deck. The upper tier still contains its initial stock.
      const z = table.lower.rearZ + PUSHER_BOX.size[2] + 0.04 + this.random.range(-0.18, 0.18);
      this.createPiece(x, table.lower.topY + 0.30, z, order.shape);
    }
    this.stressFed += count;
  }

  private removeTower(body: RAPIER.RigidBody, reward: BallTowerReward): void {
    this.towers.delete(body);
    this.frontTowers.delete(body.collider(0).handle);
    this.reservedTowerBalls -= 9 * towerLevels(reward);
    this.world.removeRigidBody(body);
    if (body !== this.tower) return;
    this.tower = this.towers.keys().next().value;
    this.activeTowerReward = this.tower && this.towers.get(this.tower);
    this.towerPhase = this.tower ? 'on-table' : 'idle';
  }

  private scatterCylinderIfTipped(tower: RAPIER.RigidBody, reward: BallTowerReward): void {
    const reachedFront = this.frontTowers.has(tower.collider(0).handle);
    const { x, y, z, w } = tower.rotation();
    const position = tower.translation();
    const tilted = 1 - 2 * (x * x + z * z) <= Math.cos(38 * Math.PI / 180);
    // The front sensor sits below the deck. A tall tower can reach it while its center is still high.
    if (!tilted && !reachedFront) {
      // Let the unsupported packing shear once the top ring overhangs its own footprint.
      const forwardLean = 2 * (w * x + y * z);
      const cage = tower.collider(0);
      if (forwardLean <= 0 || tower.worldCom().z <= table.lower.frontZ ||
        2 * cage.halfHeight() * forwardLean < cage.radius()) return;
    }
    const velocity = tower.linvel();
    const angular = tower.angvel();
    const packing = cylinderTowerBalls(towerLevels(reward));
    const payout = reward.payout;
    const cause = reachedFront || position.z > table.lower.frontZ ? 'front' : 'tipped';
    this.removeTower(tower, reward);
    this.onEvent?.({ type: 'tower-scattered', reward, cause, position, simulationSeconds: this.seconds });

    // Rotate the packing with the cage.
    const rewardRadius = ball.radius;
    const offsets = packing.map(([bx, by, bz]) => {
      const tx = 2 * (y * bz - z * by);
      const ty = 2 * (z * bx - x * bz);
      const tz = 2 * (x * by - y * bx);
      return {
        x: bx + w * tx + y * tz - z * ty,
        y: by + w * ty + z * tx - x * tz,
        z: bz + w * tz + x * ty - y * tx,
      };
    });
    // Keep the whole packing inside the cabinet when the tower tips near a wall.
    const lateralLimit = table.width / 2 - rewardRadius - 0.015;
    const minOffsetX = Math.min(...offsets.map(offset => offset.x));
    const maxOffsetX = Math.max(...offsets.map(offset => offset.x));
    const centerX = Math.max(-lateralLimit - minOffsetX, Math.min(lateralLimit - maxOffsetX, position.x));
    for (const [index, { x: offsetX, y: offsetY, z: offsetZ }] of offsets.entries()) {
      // Differences of cumulative shares distribute the remainder without losing tower value.
      const towerValue = Math.floor((index + 1) * payout / offsets.length) - Math.floor(index * payout / offsets.length);
      const floorY = position.z + offsetZ < table.lower.frontZ ? table.lower.topY : CATCH_SETTLE_Y;
      this.createPiece(centerX + offsetX, Math.max(floorY + 0.018, position.y + offsetY - rewardRadius),
        position.z + offsetZ, 'sphere', { towerValue, velocity: {
          x: velocity.x + angular.y * offsetZ - angular.z * offsetY,
          y: velocity.y + angular.z * offsetX - angular.x * offsetZ,
          z: velocity.z + angular.x * offsetY - angular.y * offsetX,
        } });
    }
  }

  private collectExits(): void {
    let impactChecks = 0;
    this.queue.drainCollisionEvents((first, second, started) => {
      if (!started) return;
      const firstOutlet = this.outletByHandle.get(first);
      const outlet = firstOutlet ?? this.outletByHandle.get(second);
      if (!outlet) {
        if (!this.onBallImpact || this.seconds < this.nextImpactAt || impactChecks >= maxImpactChecksPerStep) return;
        const a = this.pieces.get(first);
        const b = this.pieces.get(second);
        if (!a || !b || PIECES[a.shape].vertices || PIECES[b.shape].vertices) return;
        impactChecks++;
        // Two spheres have a single contact point. Resting contacts never retrigger.
        this.world.contactPair(a.collider, b.collider, manifold => {
          if (manifold.numContacts() && manifold.contactImpulse(0) >= audibleImpactImpulse) {
            this.nextImpactAt = this.seconds + impactSpacingSeconds;
            this.onBallImpact?.();
          }
        });
        return;
      }
      const handle = firstOutlet ? second : first;
      if (outlet === 'front' && !this.pieces.has(handle)) {
        for (const body of this.towers.keys()) {
          if (body.collider(0).handle === handle) this.frontTowers.add(handle);
        }
        return;
      }
      const piece = this.pieces.get(handle);
      if (piece && !this.pendingExits.has(handle)) this.pendingExits.set(handle, outlet);
    });

    for (const [handle, outlet] of this.pendingExits) {
      const piece = this.pieces.get(handle)!;
      if (piece.body.translation().y > CATCH_SETTLE_Y || !this.ledger.settle(piece.id)) continue;
      this.remove(handle, piece);
      const total = ++this.outlets[outlet];
      if (piece.towerValue !== undefined && outlet === 'front') this.towerCredits += piece.towerValue;
      if (!piece.gold && piece.shape !== 'reward' && !piece.qualified) {
        if (outlet === 'front') this.ordinaryFront += 1;
        else this.ordinarySide += 1;
      }
      this.onEvent?.({ type: 'settled', id: piece.id, outlet, towerValue: piece.towerValue, qualified: piece.qualified, miniGame: piece.miniGame, total, simulationSeconds: this.seconds });
    }
  }

  private remove(handle: number, piece: LivePiece): void {
    this.pendingExits.delete(handle);
    this.pieces.delete(handle);
    this.world.removeRigidBody(piece.body);
    if (piece.qualified) this.qualification = 'idle';
  }
}
