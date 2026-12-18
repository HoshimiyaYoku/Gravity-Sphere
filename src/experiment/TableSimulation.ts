import { towerLevels, REGULAR_BALL_TOWER, type BallTowerReward } from '../config/ballTower';
import RAPIER from '@dimforge/rapier3d-compat';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import type { OpeningRack } from './OpeningRack';
import { SeededRandom } from '../core/SeededRandom';
import { SettlementLedger } from '../core/SettlementLedger';
import { FIRST_WAVE, FOUNDRY_Y, FOUNDRY_RADIUS, PORTS, JackpotPayout, PORT_Y, PORT_Z, type JackpotAward } from './JackpotPayout';
import type { DeckPlay } from './DeckPlay';
import { JackpotRecovery } from './JackpotRecovery';
import type { MiniGameBall } from '../draw/miniGameDraw';
import { PIECES, PIECE_SHAPES, type PieceShape, type ShapeSelection } from './pieces';
import { ballTowerLayout, CATCH_FLOOR_Y, CATCH_SETTLE_Y, cylinderTowerBalls, initialSurfaceY, LOWER_STAGE, pusherStroke, PUSHER_BOX, REWARD_GUIDES, SPECIAL_PORT, STAGES, TRAY_FRONT_Z, UPPER_FEED, UPPER_RAILS, upperRailGeometry, type FeedSide, type Outlet, type UpperFeed } from './tableLayout';
import { applyRollingDrag, createBallTower, createPieceBody, createTableBodies, createUpperFeedRails, positionPusher } from './tablePhysics';

const { ball, physics, table, seed } = EXPERIMENT_CONFIG;
type Tuning = typeof DEFAULT_TUNING;

export type ExperimentEvent =
  | { type: 'tower-scattered'; reward: BallTowerReward; cause: 'front' | 'tipped'; position: RAPIER.Vector; simulationSeconds: number }
  | { type: 'settled'; id: string; outlet: Outlet; towerValue?: number; qualified: boolean; miniGame?: MiniGameBall; total: number; simulationSeconds: number }
  | { type: 'recovered'; id: string; qualified: boolean; miniGame?: MiniGameBall; simulationSeconds: number };

interface LivePiece {
  crossed:boolean;
  stampable:boolean;
  id: string;
  number: number;
  shape: PieceShape;
  qualified: boolean;
  gold?: boolean;
  jackpot?: JackpotRecovery;
  towerValue?: number;
  miniGame?: MiniGameBall;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
}

const feedRoutes = ['playerLeft', 'playerRight', 'reward', 'magazine'] as const;
type FeedRoute = typeof feedRoutes[number] | 'stress';
type PlayerBatch = { count: number; shape: ShapeSelection };

interface FeedOrder {
  jackpot?: JackpotRecovery;
  route: FeedRoute;
  remaining: number;
  batchSize?: number;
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
  deck?:DeckPlay;
  onLip?: () => void;
  onRewardLaunch?: (total: number, sent: number, special?: MiniGameBall | 'qualification') => void;
  readonly world = new RAPIER.World(physics.gravity);
  readonly pieces = new Map<number, LivePiece>();
  readonly outlets = { front: 0, left: 0, right: 0 };
  readonly recovery = { ember: new JackpotRecovery(), forge: new JackpotRecovery(), star: new JackpotRecovery() };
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
  private readonly feedReadyAt: Record<FeedRoute, number> = { playerLeft: 0, playerRight: 0, reward: 0, magazine: 0, stress: 0 };
  private readonly lastRailBall: Partial<Record<UpperFeed, LivePiece>> = {};
  private nextFeedRoute = 0;
  private awaitingFirstInput = false;
  private reserveAutoBatch?: () => PlayerBatch | undefined;
  private autoOrder?: FeedOrder;
  private nextAutoSide: FeedSide = 'left';
  private lastAutoAt = -Infinity;
  autoInterval: number = ball.autoFeedInterval;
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
  private liftIsClear(reward: BallTowerReward): boolean {
    const layout = ballTowerLayout(reward);
    const [x, , z] = layout.center;
    for (const body of this.towers.keys()) {
      const pos = body.translation();
      if (Math.hypot(pos.x - x, pos.z - z) < layout.size[0] + 0.08) return false;
    }
    return true;
  }

  get presentingTower() {
    if (this.towerPhase === 'retracting') {
      const left = this.pushers[LOWER_STAGE]!.translation().z - pusherStroke(LOWER_STAGE).parkedZ;
      // Begin travelling just before the platform emerges.
      if (left <= 0.64) return this.activeTowerReward;
    }
    if (this.towerPhase === 'lifting' || this.towerPhase === 'returning') return this.activeTowerReward;
    return undefined;
  }

  private lowerDriveSeconds = 0;

  constructor(tuning: Tuning, initialShape: ShapeSelection, populate: boolean, private readonly onEvent?: (event: ExperimentEvent) => void, preloadExplorer = false, private readonly onPlayerLaunch?: () => void) {
    this.tuning = { ...tuning };
    this.world.timestep = physics.fixedStepSeconds;
    const { surfaces, pushers, outletByHandle } = createTableBodies(this.world, tuning.friction);
    this.surfaces = surfaces;
    this.pushers = pushers;
    this.outletByHandle = outletByHandle;
    for (const rail of UPPER_RAILS) createUpperFeedRails(this.world, rail);
    if (populate) this.populate(initialShape, preloadExplorer);
  }

  private readonly payouts: JackpotPayout[] = [];
  get payout() { return this.payouts[0]; }

  launchJackpot(award: JackpotAward) {
    this.running = true;
    this.payouts.push(new JackpotPayout(award));
    if (award.id === 'star') this.requestTower(award.tower);
    else this.recovery[award.id].queue(award.amount);
  }

  private extraCapacity = false;
  private readonly portShape = new RAPIER.Ball(ball.radius + 0.012);
  private readonly releaseJackpotBall = (x: number, wave: number) => {
    if (this.pieces.size >= this.feedLimit(this.extraCapacity ? DEFAULT_TUNING.activeLimit : 0)) return false;
    const nozzle=this.payout!.id==='forge';
    const angle=2*Math.PI*PORTS.indexOf(x)/PORTS.length;
    const y=nozzle?FOUNDRY_Y:PORT_Y;
    if(nozzle)x=FOUNDRY_RADIUS*Math.cos(angle);
    const z = PORT_Z + (nozzle?FOUNDRY_RADIUS*Math.sin(angle):0.15*Math.sin(wave*1.7));
    if (this.world.intersectionWithShape({x, y, z}, {x:0,y:0,z:0,w:1}, this.portShape)) return false;
    const jackpot = this.recovery[this.payout!.id];
    this.createPiece(x, y - ball.radius, z, 'sphere', {
      velocity: nozzle ? {x:1.58*Math.cos(angle),y:1.28+0.39*Math.sin(wave*2.4),z:1.09*Math.sin(angle)+0.05} : { x: 0.22 * Math.sin(wave + x), y: -2.65, z: 0.67 + 0.4 * Math.cos(wave + x) }, jackpot,
    });
    jackpot.pending--;
    return true;
  };

  get queued(): number { return (this.payout?.pending ?? 0) + this.feedOrders.reduce((sum, order) => sum + order.remaining, 0); }
  get rewardQueued(): number { return (this.payout?.pending ?? 0) + this.feedOrders.reduce((sum, order) => sum + (order.route === 'reward' || order.route === 'magazine' ? order.remaining : 0), 0); }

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
    if (this.awaitingFirstInput && count > 0) this.running = true;
    const order: FeedOrder = { route: side === 'left' ? 'playerLeft' : 'playerRight', remaining: count, batchSize: count, shape };
    this.feedOrders.push(order);
    return order;
  }

  get autoFeeding(): boolean { return this.reserveAutoBatch !== undefined; }

  startAutoFeed(reserve: () => PlayerBatch | undefined): void {
    if (this.stressTotal || this.autoFeeding) return;
    this.reserveAutoBatch = reserve;
    this.lastAutoAt = -Infinity;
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
    if (!this.reserveAutoBatch || !this.running || this.seconds + 1e-8 < this.lastAutoAt + this.autoInterval || this.autoOrder?.remaining) return;
    if (this.feedOrders.some(order => order.route === 'playerLeft' || order.route === 'playerRight')) return;
    const batch = this.reserveAutoBatch();
    if (!batch) {
      this.stopAutoFeed();
      return;
    }
    this.autoOrder = this.enqueue(batch.count, batch.shape, this.nextAutoSide);
    this.nextAutoSide = this.nextAutoSide === 'left' ? 'right' : 'left';
    this.lastAutoAt = this.seconds;
  }

  requestTower(reward: BallTowerReward = REGULAR_BALL_TOWER): void {
    if (reward.kind === 'jackpot') this.recovery.star.queue(reward.payout);
    this.towerOrders.push(reward);
  }

  private stepLowerPusher(dt: number): void {
    const pusher = this.pushers[LOWER_STAGE]!;
    const next = this.towerOrders[0];
    if (next && (this.towerPhase === 'idle' || this.towerPhase === 'on-table') && this.liftIsClear(next)) {
      this.tower = undefined;
      this.activeTowerReward = this.towerOrders.shift()!;
      this.towerPhase = 'retracting';
    }
    const { restZ, parkedZ } = pusherStroke(LOWER_STAGE);
    const pos = pusher.translation();
    if (this.towerPhase === 'retracting') {
      const z = Math.max(parkedZ, pos.z - 1.2 * dt);
      pusher.setNextKinematicTranslation({ ...pos, z });
      if (Math.abs(pos.z - parkedZ) < 0.0001) {
        // A standing tower may slide across the lift while the slab retracts.
        if (!this.liftIsClear(this.activeTowerReward!)) {
          this.towerOrders.unshift(this.activeTowerReward!);
          this.activeTowerReward = undefined;
          this.towerPhase = 'returning';
          return;
        }
        const reward = this.activeTowerReward!;
        const layout = ballTowerLayout(reward);
        this.tower = createBallTower(this.world, layout);
        if (reward.kind === 'jackpot') this.recovery.star.pending -= reward.payout;
        this.towers.set(this.tower, reward);
        this.liftSeconds = 0;
        this.towerPhase = 'lifting';
      }
    } else if (this.towerPhase === 'lifting') {
      this.liftSeconds += dt;
      const layout = ballTowerLayout(this.activeTowerReward!);
      const [x, y, z] = layout.center;
      // The ram advances once per ring. Rest briefly on the ratchet before the next stroke.
      const levels=towerLevels(this.activeTowerReward!);
      const stroke=this.liftSeconds/(0.44+0.9/levels);
      const phase=Math.min(1,(stroke%1)/0.74);
      const progress=Math.min(1,(Math.floor(stroke)+phase*phase*(3-2*phase))/levels);
      this.tower!.setNextKinematicTranslation({ x, y: y - layout.size[1] * (1 - progress), z });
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
    this.feedOrders.push({ route: 'magazine', remaining: 1, shape: 'reward', miniGame });
  }

  enqueueRewardBalls(count: number, source: 'supply' | 'ember' = 'supply'): void {
    const jackpot = source === 'ember' ? this.recovery.ember : undefined;
    jackpot?.queue(count);
    this.feedOrders.push({ route: 'reward', remaining: count, batchSize: count, shape: 'sphere', jackpot });
  }

  startStressFeed(shape: ShapeSelection): void {
    this.setBallImpactListener(undefined);
    this.stressFed = this.totalSpawned;
    this.stressTotal = this.stressFed;
    const remaining = ball.stressCount - this.stressFed;
    this.feedOrders.push({ route: 'stress', remaining, shape });
    this.stressTotal += remaining;
  }

  loadCrowdStress(count: 600 | 1000 | 3000): void {
    this.setBallImpactListener(undefined);
    this.crowdStress = true;
    this.stressTotal = count;
    this.stackSpheres(count);
    this.stressFed = count;
  }

  loadOpening(rack: OpeningRack): void {
    if (this.pieces.size || this.towers.size) throw new Error('Opening rack requires an empty table');
    for (const {x,z,kind} of rack.targets) {
      this.createPiece(x,table.lower.topY + 0.001,z,'reward',{ resting:true, miniGame:kind });
    }
    for (const {x,base,z} of rack.balls) {
      this.createPiece(x,base,z,'sphere',{ resting:true });
    }
    if (rack.tower) {
      // This is a tower left on the bed, not a lift, an award or a recorded JP.
      const layout = ballTowerLayout(REGULAR_BALL_TOWER);
      const tower = createBallTower(this.world, layout);
      tower.setTranslation({ x:rack.tower.x, y:layout.center[1], z:rack.tower.z },true);
      tower.setBodyType(RAPIER.RigidBodyType.Dynamic,true);
      tower.setEnabledRotations(true,true,true,true);
      tower.sleep();
      this.towers.set(tower,REGULAR_BALL_TOWER);
      this.tower = tower;
      this.activeTowerReward = REGULAR_BALL_TOWER;
      this.towerPhase = 'on-table';
    }
    this.awaitingFirstInput = true;
  }

  startDenseTable(): void {
    // Only the explicit opening preset adds a playable blue ball, never a stress run.
    this.stackSpheres(1000, true);
    this.awaitingFirstInput = true;
  }

  private stackSpheres(count: number, playable = false): void {
    if (this.pieces.size) throw new Error('Opening rack requires an empty table');
    // Leave the rear cover and the rail outlets clear. Keep high loads low and wide.
    const spacing = 0.302;
    const columns = 14;
    const setback = count === 600 ? 0.42 : 0.32;
    const slots = STAGES.flatMap((stage, stageIndex) => {
      const rearMargin = stageIndex === LOWER_STAGE ? 0.42 : 1.32;
      const rows = Math.floor((stage.frontZ - stage.rearZ - setback - rearMargin) / spacing) + 1;
      return Array.from({ length: columns * rows }, (_, index) => {
        const z = stage.frontZ - setback - Math.floor(index / columns) * spacing;
        const x = (index % columns - (columns - 1) / 2) * spacing;
        return { x, z, y: initialSurfaceY(stageIndex, x, z) + 0.035 };
      });
    });
    const blueZ = table.lower.frontZ - 0.16;
    if (playable) {
      this.createPiece(0, table.lower.topY, blueZ, 'reward', { miniGame: 'explore', resting: true });
    }
    for (let index = 0; this.pieces.size < count; index++) {
      const { x, y, z } = slots[index % slots.length]!;
      const layer = Math.floor(index / slots.length);
      const centerX = x + (layer % 2 ? 0.01 : 0);
      // Reserve the space directly under both slanted guides on every layer.
      if (z >= table.sideOpening.rearZ && REWARD_GUIDES.some(({ center, yaw = 0, size }) => {
        const dx = centerX - center[0], dz = z - center[2];
        return Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) < size[0] / 2 + ball.radius
          && Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) < size[2] / 2 + ball.radius;
      })) continue;
      if (playable && Math.hypot(centerX, z - blueZ) < PIECES.reward.clearance + ball.radius) continue;
      this.createPiece(centerX, y + layer * spacing, z, 'sphere', { resting: playable });
    }
  }

  private goldAt=0;
  get descent(){ return this.qualification==='queued' && this.goldAt ? Math.min(1,(this.seconds-this.goldAt)/3.2) : -1; }
  requestQualification(): boolean {
    if (this.qualification !== 'idle' || this.stressTotal) return false;
    this.qualification = 'queued';
    this.goldAt=0;
    this.feedOrders.push({ route: 'magazine', remaining: 1, shape: 'qualification' });
    return true;
  }

  step(dt: number): void {
    // Stack gravity starts with the very first input. Never freeze a running table on drive stop.
    if (this.awaitingFirstInput) {
      if (!this.running && !this.towerQueued) return;
      this.awaitingFirstInput = false;
    }
    this.seconds += dt;
    const payout = this.payout;
    if (payout) {
      const award = payout.award;
      const ready = award.id === 'star' && !this.towerOrders.includes(award.tower) &&
        (this.activeTowerReward !== award.tower || this.towerPhase === 'on-table');
      // A low debug cap can be below the resting bed. After a full blocked
      // stroke, allow JP ports alone to use normal capacity until the curtain.
      if (payout.pending && this.pieces.size >= this.tuning.activeLimit &&
          payout.elapsed - Math.max(FIRST_WAVE,payout.lastRelease) > table.cycleSeconds) this.extraCapacity = true;
      payout.tick(dt, ready, this.releaseJackpotBall);
      if (payout.complete) {
        this.extraCapacity = false;
        this.payouts.shift();
      }
    } else this.stepFeed();

    if (this.running) {
      this.driveSeconds += dt;
      positionPusher(this.pushers[0]!, 0, this.driveSeconds);
    }
    this.stepLowerPusher(dt);
    const deck = this.deck;
    deck?.before(dt,this.seconds,!!payout || this.towerPhase==='retracting' || this.towerPhase==='lifting' || this.towerPhase==='returning');
    this.world.step(this.queue);
    deck?.motion(this.driveSeconds,this.pushers[LOWER_STAGE]!);
    this.collectExits();
    for (const [body, reward] of this.towers) {
      if (body !== this.tower || this.towerPhase === 'on-table') this.scatterCylinderIfTipped(body, reward);
    }

    // Bounds can be sampled at 30 Hz. Exit sensors still run every physics step.
    if (Math.floor((this.seconds - dt) * 30) !== Math.floor(this.seconds * 30)) {
      for (const [body, reward] of this.towers) {
        if (body === this.tower && this.towerPhase !== 'on-table' || body.translation().y >= CATCH_FLOOR_Y - 0.4) continue;
        // A tower that escaped the cabinet still represents an unclaimed reward.
        if (reward.kind === 'jackpot') this.recovery.star.pending += reward.payout;
        this.towerOrders.unshift(reward);
        this.removeTower(body);
      }
      for (const [handle, piece] of this.pieces) {
        if (piece.body.isSleeping() && (!deck || piece.crossed)) continue;
        const position = piece.body.translation();
        deck?.observe(piece,position);
        if (position.y >= CATCH_FLOOR_Y - 0.4 && Math.abs(position.x) <= 6 && position.z >= table.upper.rearZ - 3.5 && position.z <= TRAY_FRONT_Z + 0.85) continue;
        deck?.leave(piece);
        this.remove(handle, piece);
        if (piece.jackpot) piece.jackpot.escaped += piece.towerValue ?? 1;
        this.recovered += 1;
        this.onEvent?.({ type: 'recovered', id: piece.id, qualified: piece.qualified, miniGame: piece.miniGame, simulationSeconds: this.seconds });
      }
      deck?.finishSample();
    }
  }

  dispose(): void {
    this.queue.free();
    this.world.free();
  }

  private createPiece(x: number, y: number, z: number, selection: ShapeSelection | 'reward' | 'qualification', options: {
    resting?: boolean; supply?:boolean; towerValue?: number; miniGame?: MiniGameBall; velocity?: RAPIER.Vector; jackpot?: JackpotRecovery;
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
    const crossed = z>=table.upper.frontZ;
    const stampable = !crossed && shape==='sphere' && !options.supply && !options.jackpot && options.towerValue===undefined;
    const piece = { id, number, shape, qualified, crossed, stampable, gold: options.towerValue !== undefined, towerValue: options.towerValue,
      jackpot: options.jackpot, miniGame: options.miniGame, body, collider };
    this.pieces.set(collider.handle, piece);
    if (options.resting) body.sleep();
    this.totalSpawned = number;
    this.peakActive = Math.max(this.peakActive, this.pieces.size);
    return piece;
  }

  private populate(shape: ShapeSelection, preloadExplorer: boolean): void {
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
        const explorer = preloadExplorer && lower && slot === 0;
        if (explorer) this.createPiece(0, stage.topY + 0.001, stage.frontZ - lipSetback, 'reward', { resting: true, miniGame: 'explore' });
        else this.createPiece(x, initialSurfaceY(stageIndex, x, z) + 0.001, z, shape, { resting: true });
      }
    }
  }

  private stepFeed() {
    if (this.reserveAutoBatch) this.scheduleAutoFeed();
    const first = this.nextFeedRoute;
    for (let offset = 0; offset < feedRoutes.length; offset += 1) {
      const index = (first + offset) % feedRoutes.length;
      if (this.feed(feedRoutes[index]!)) this.nextFeedRoute = (index + 1) % feedRoutes.length;
    }
    this.feed('stress');
  }

  private feedLimit(minimum = 0) {
    const towerToAccommodate = this.activeTowerReward ?? this.towerOrders[0];
    const reserve = towerToAccommodate ? 9 * towerLevels(towerToAccommodate) : 0;
    return Math.min(Math.max(minimum,this.tuning.activeLimit), ball.hardLimit - reserve);
  }

  private feed(route: FeedRoute): boolean {
    const limit = this.feedLimit();
    if (this.seconds < this.feedReadyAt[route] || this.pieces.size >= limit) return false;
    const orderIndex = this.feedOrders.findIndex((order) => order.route === route);
    const order = this.feedOrders[orderIndex];
    if (!order) return false;
    let count = 1;
    if (route === 'stress') {
      count = Math.min(order.remaining, stressBatchSize, limit - this.pieces.size);
      this.feedStress(order, count);
    } else if (route === 'magazine') {
      if(order.shape==='qualification') {
        if(!this.goldAt)this.goldAt=this.seconds;
        if(this.descent<1)return false;
      }
      const { x, y, z } = SPECIAL_PORT;
      const radius = order.shape === 'qualification' ? PIECES.qualification.clearance : PIECES.reward.clearance;
      if (this.world.intersectionWithShape({x,y,z}, {x:0,y:0,z:0,w:1}, new RAPIER.Ball(radius + 0.02))) return false;
      this.createPiece(x, y - radius, z, order.shape, { miniGame: order.miniGame });
      if (order.shape === 'qualification') this.qualification = 'on-table';
    } else {
      const rail = route === 'reward' ? this.nextRewardRail : route;
      if (!this.railHasRoom(rail, order.shape)) return false;
      this.releaseFromUpperRail(rail, order);
      if (route === 'reward') this.nextRewardRail = rail === 'playerLeft' ? 'playerRight' : 'playerLeft';
    }
    const first = order.remaining === order.batchSize;
    order.remaining -= count;
    if (order.remaining === 0) this.feedOrders.splice(orderIndex, 1);
    this.feedReadyAt[route] = this.seconds + (route === 'stress' ? stressFeedInterval : route === 'magazine' ? SPECIAL_PORT.interval : railFeedInterval);
    if (route === 'playerLeft' || route === 'playerRight') {
      this.onPlayerLaunch?.();
      this.deck?.paid(route === 'playerLeft' ? 'left' : 'right', first, this.seconds);
    }
    if (route === 'reward' || route === 'magazine') {
      const total = order.batchSize ?? 1;
      this.onRewardLaunch?.(total, total - order.remaining, order.shape === 'qualification' ? 'qualification' : order.miniGame);
    }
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
    // Irregular pieces may tumble in place. Wait until they clear the rail.
    if (last.shape !== 'sphere' || nextShape !== 'sphere') return false;
    const releasePoint = 0.13;
    return progress >= releasePoint + PIECES[last.shape].clearance + PIECES[nextShape].clearance + 0.15;
  }

  private releaseFromUpperRail(rail: UpperFeed, order: FeedOrder): void {
    const { start, yaw, speed, length, run, drop } = upperRailGeometry(rail);
    const rollRadius = ball.radius;
    const height = Math.sqrt((rollRadius + UPPER_FEED.radius) ** 2 - UPPER_FEED.halfGauge ** 2) * length / run;
    const clearance = order.shape === 'mixed' ? PIECES[PIECE_SHAPES[this.totalSpawned % PIECE_SHAPES.length]!].clearance : PIECES[order.shape].clearance;
    const onward = 0.13;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    this.lastRailBall[rail] = this.createPiece(start[0] + onward * sin, start[1] - onward * drop / run + height + 0.007 - clearance,
      start[2] + onward * cos, order.shape, { miniGame: order.miniGame, jackpot: order.jackpot,
        supply:order.route==='reward', velocity: { x: speed * sin, y: -speed * drop / run, z: speed * cos } });
    if (order.jackpot) order.jackpot.pending--;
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

  private removeTower(body: RAPIER.RigidBody): void {
    this.towers.delete(body);
    this.frontTowers.delete(body.collider(0).handle);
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
    this.removeTower(tower);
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
        position.z + offsetZ, 'sphere', { towerValue, jackpot: reward.kind === 'jackpot' ? this.recovery.star : undefined, velocity: {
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
      if (piece && !this.pendingExits.has(handle)) {
        this.pendingExits.set(handle, outlet);
        if (outlet === 'front') this.onLip?.();
      }
    });

    for (const [handle, outlet] of this.pendingExits) {
      const piece = this.pieces.get(handle)!;
      if (piece.body.translation().y > CATCH_SETTLE_Y || !this.ledger.settle(piece.id)) continue;
      const bonus=this.deck?.leave(piece,outlet);
      if (bonus) this.enqueueRewardBalls(bonus);
      this.remove(handle, piece);
      const total = ++this.outlets[outlet];
      if (piece.jackpot) piece.jackpot[outlet === 'front' ? 'front' : 'side'] += piece.towerValue ?? 1;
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
