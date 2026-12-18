import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { PIECES, PIECE_SHAPES, QUALIFICATION_RADIUS } from './pieces';
import { TableSimulation, type ExperimentEvent } from './TableSimulation';
import { OUTLETS, SPECIAL_PORT, LOWER_STAGE, ballTowerLayout, CATCH_SETTLE_Y, pusherTopY, pusherStroke, upperRailGeometry } from './tableLayout';
import { applyRollingDrag, createPieceBody } from './tablePhysics';

const { ball, physics } = EXPERIMENT_CONFIG;
const dt = physics.fixedStepSeconds;

beforeAll(async () => { await RAPIER.init(); });

function stepFor(sim: TableSimulation, seconds: number): void {
  for (let index = 0; index < seconds / dt; index += 1) sim.step(dt);
}

function waitUntilRaised(sim: TableSimulation) {
  for(let i=0;i<20/dt;i++){
    sim.step(dt);
    if(sim.towerPhase==='on-table' && sim.tower?.isDynamic())return;
  }
  throw Error('Tower lift did not complete');
}

function remainingAndCollectedTowerValue(sim: TableSimulation): number {
  return sim.towerCredits + [...sim.pieces.values()].reduce((sum, piece) => sum + (piece.towerValue ?? 0), 0);
}

describe('push table physics', () => {
  it.each(['left', 'right'] as const)('launches the chosen number from the fixed %s rail', (side) => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
    try {
      const rail = upperRailGeometry(side === 'left' ? 'playerLeft' : 'playerRight');
      sim.running = true;
      sim.enqueue(3, 'sphere', side);
      sim.step(dt);
      const first = sim.pieces.values().next().value!.body;
      expect(first.translation().y).toBeGreaterThan(rail.start[1]);
      expect(Math.sign(first.linvel().x)).toBe(side === 'left' ? 1 : -1);
      stepFor(sim, 2.8);
      expect(sim.totalSpawned).toBe(3);
      expect(sim.recovered).toBe(0);
      expect(first.translation().y).toBeGreaterThan(EXPERIMENT_CONFIG.table.upper.topY);
      expect(first.translation().z).toBeLessThan(EXPERIMENT_CONFIG.table.upper.frontZ);
    } finally {
      sim.dispose();
    }
  });

  it.each(['left', 'right', 'supply', 'qualification'] as const)('drops the %s feed onto the top of the upper slab throughout the stroke', route => {
    for (const phase of [0, 0.25, 0.5, 0.75]) {
      const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
      try {
        sim.running = true;
        stepFor(sim, phase * EXPERIMENT_CONFIG.table.cycleSeconds);
        if (route === 'qualification') sim.requestQualification();
        else if (route === 'supply') sim.enqueueRewardBalls(1);
        else sim.enqueue(1, 'sphere', route);
        for (let frame = 0; frame < 240 && !sim.pieces.size; frame++) sim.step(dt);
        expect(sim.pieces.size).toBe(1);
        const piece = [...sim.pieces.values()][0]!;
        const pusher = sim.pushers[0]!.collider(0);
        let landed = false;
        for (let frame = 0; frame < 100 && !landed; frame++) {
          sim.step(dt);
          const center = piece.body.translation();
          sim.world.contactPair(pusher, piece.collider, manifold => {
            if (manifold.numSolverContacts() > 0 && Math.abs(center.y - pusherTopY(0) - piece.collider.radius()) < 0.025) landed = true;
          });
          if (center.y < pusherTopY(0) - 0.03) break;
        }
        expect(landed, route + ' at phase ' + phase).toBe(true);
      } finally { sim.dispose(); }
    }
  });

  it('queues quick presses independently and passes the end of both rails without spilling', () => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
    try {
      for (let batch = 0; batch < 3; batch += 1) {
        sim.enqueue(6, 'sphere', 'left');
        sim.enqueue(6, 'sphere', 'right');
      }
      sim.step(dt);
      expect(sim.totalSpawned).toBe(2);
      expect(sim.queued).toBe(34);
      const left = upperRailGeometry('playerLeft');
      const right = upperRailGeometry('playerRight');
      const ends = new Set<number>();
      for (let step = 0; step < 10 / dt; step += 1) {
        sim.step(dt);
        for (const piece of sim.pieces.values()) {
          const rail = piece.number % 2 ? left : right;
          const { x, y, z } = piece.body.translation();
          const forward = (x - rail.start[0]) * Math.sin(rail.yaw) + (z - rail.start[2]) * Math.cos(rail.yaw);
          if (forward >= rail.run - 0.15 && y > rail.start[1] - rail.drop) ends.add(piece.number);
        }
      }
      expect(sim.totalSpawned).toBe(36);
      expect(sim.recovered).toBe(0);
      expect(ends.size).toBe(36);
      expect(sim.queued).toBe(0);
    } finally {
      sim.dispose();
    }
  });

  it('holds rewards behind player balls using the same two rail entrances', () => {
    let playerLaunches = 0;
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false, undefined, false, () => { playerLaunches += 1; });
    try {
      sim.enqueue(6, 'sphere', 'left');
      sim.enqueue(6, 'sphere', 'right');
      sim.enqueueRewardBalls(12);
      expect(playerLaunches).toBe(0);
      sim.step(dt);
      expect(playerLaunches).toBe(2);
      expect(sim.totalSpawned).toBe(2);
      expect(sim.rewardQueued).toBe(12);
      stepFor(sim, 10);
      expect(sim.queued).toBe(0);
      expect(sim.pieces.size).toBe(24);
      expect(playerLaunches).toBe(12);
      expect(sim.recovered).toBe(0);
    } finally {
      sim.dispose();
    }
  });

  it.each(PIECE_SHAPES)('holds stationary %s on level decks with the pushers stopped', (shape) => {
    const sim = new TableSimulation(DEFAULT_TUNING, shape, true);
    try {
      const initial = [...sim.pieces.values()].map(({ body }) => body.translation());
      stepFor(sim, 15);
      expect(sim.pieces.size).toBe(ball.initialCount);
      expect(sim.outlets).toEqual({ front: 0, left: 0, right: 0 });
      for (const [index, { body }] of [...sim.pieces.values()].entries()) {
        const start = initial[index]!;
        const now = body.translation();
        expect(Math.hypot(start.x - now.x, start.z - now.z)).toBeLessThan(0.035);
      }
    } finally {
      sim.dispose();
    }
  });

  it('starts the two decks with separated spheres, including the first blue ball', () => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', true, undefined, true);
    try {
      const balls = [...sim.pieces.values()].map(piece => ({
        position: piece.body.translation(), radius: piece.collider.radius(),
      }));
      let smallestGap = Infinity;
      for (const [i, a] of balls.entries()) {
        for (let j = 0; j < i; j++) {
          const b = balls[j]!;
          const distance = Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z);
          smallestGap = Math.min(smallestGap, distance - a.radius - b.radius);
        }
      }
      expect(balls).toHaveLength(ball.initialCount);
      expect(smallestGap).toBeGreaterThanOrEqual(-0.00001);
    } finally {
      sim.dispose();
    }
  });

  it('keeps the physical outlets working when mixed balls are added to an ordinary table', () => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', true);
    try {
      sim.running = true;
      for (let frame = 0; frame < 32 / dt; frame += 1) {
        if (frame % 120 === 0 && sim.queued < 48) sim.enqueue(6, 'mixed', frame % 240 ? 'left' : 'right');
        sim.step(dt);
      }
      const { front, left, right } = sim.outlets;
      expect(front + left + right).toBeGreaterThan(0);
      expect([...sim.pieces.values()].some(piece => piece.shape !== 'sphere')).toBe(true);
    } finally {
      sim.dispose();
    }
  }, 15_000);

  it('feeds the drawn mini-game ball through the real upper feed after capacity opens', () => {
    const sim = new TableSimulation({ ...DEFAULT_TUNING, activeLimit: 0 }, 'sphere', false);
    try {
      sim.enqueueMiniGameBall('explore');
      stepFor(sim, 0.5);
      expect(sim.pieces.size).toBe(0);
      sim.setTuning('activeLimit', 1);
      stepFor(sim, 0.5);
      expect(sim.queued).toBe(0);
      const ballOnTable = sim.pieces.values().next().value!;
      expect(ballOnTable.miniGame).toBe('explore');
      expect(ballOnTable.body.translation().y).toBeGreaterThan(EXPERIMENT_CONFIG.table.upper.topY);
      expect(ballOnTable.body.translation().z).toBeCloseTo(SPECIAL_PORT.z, 1);
    } finally {
      sim.dispose();
    }
  });

  it('feeds a real wheel ball and settles it only at the front outlet', () => {
    const events: ExperimentEvent[] = [];
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false, event => events.push(event));
    const { table } = EXPERIMENT_CONFIG;
    try {
      sim.enqueueMiniGameBall('wheel');
      stepFor(sim, 0.85);
      const piece = sim.pieces.values().next().value!;
      expect(piece.miniGame).toBe('wheel');
      expect(piece.body.translation().y).toBeGreaterThan(table.upper.topY);
      expect(events).toEqual([]);
      piece.body.setTranslation({ x: 1.37, y: PIECES.reward.clearance, z: table.sideOpening.rearZ + 0.4 }, true);
      piece.body.setLinvel({ x: 4, y: 0, z: 0 }, true);
      stepFor(sim, 0.7);
      expect(events).toEqual([]);
      expect(sim.pieces.size).toBe(1);
      piece.body.setTranslation({ x: 0, y: -0.55, z: table.lower.frontZ + 0.5 }, true);
      piece.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      stepFor(sim, 0.15);
      expect(piece.body.translation().y).toBeGreaterThan(CATCH_SETTLE_Y);
      expect(events).toEqual([]);
      stepFor(sim, 0.65);
      expect(events).toEqual([expect.objectContaining({ type: 'settled', outlet: 'front', miniGame: 'wheel' })]);
      expect(sim.ordinaryFront).toBe(0);
    } finally {
      sim.dispose();
    }
  });

  it('starts a separated playable thousand-ball rack with one exploration target', () => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
    try {
      sim.startDenseTable();
      expect(sim.stressTotal).toBe(0);
      expect(sim.pieces.size).toBe(1000);
      const pieces = [...sim.pieces.values()];
      expect(pieces.filter(p => p.miniGame === 'explore')).toHaveLength(1);
      const positions = pieces.map(p => ({ ...p.body.translation(), radius: p.collider.radius() }));
      let gap = Infinity;
      for (const [i, a] of positions.entries()) for (let j = 0; j < i; j++) {
        const b = positions[j]!;
        gap = Math.min(gap, Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z)-a.radius-b.radius);
      }
      expect(gap).toBeGreaterThanOrEqual(0);
      stepFor(sim, 15);
      expect(sim.pieces.size).toBe(1000);
      expect(sim.outlets).toEqual({ front: 0, left: 0, right: 0 });
      sim.setTuning('activeLimit', 3000);
      sim.enqueueRewardBalls(1);
      sim.enqueue(1, 'sphere');
      expect(sim.running).toBe(true);
      sim.step(dt);
      expect(sim.totalSpawned).toBeGreaterThan(1000);
      sim.running = false;
      stepFor(sim, 1);
      expect(sim.totalSpawned).toBe(1002);
    } finally { sim.dispose(); }
  });

  it.each([600, 1000] as const)('starts the %d crowd test with that many distinct live colliders', (count) => {
    const sim = new TableSimulation({ ...DEFAULT_TUNING, activeLimit: count }, 'sphere', false);
    try {
      sim.loadCrowdStress(count);
      expect(sim.pieces.size).toBe(count);
      expect(sim.peakActive).toBe(count);
      expect(sim.queued).toBe(0);
      expect(new Set([...sim.pieces.values()].map(({ body }) => body.handle)).size).toBe(count);
      sim.running = true;
      stepFor(sim, 3);
      expect(sim.pieces.size).toBeGreaterThanOrEqual(count * 0.95);
      expect(sim.recovered).toBe(0);
    } finally {
      sim.dispose();
    }
  });

  it('releases real jackpot balls in waves and preserves the award when the table is full', () => {
    const sim = new TableSimulation({ ...DEFAULT_TUNING, activeLimit: 0 }, 'sphere', false);
    try {
      const receipts: number[][] = [];
      sim.onRewardLaunch = (total, sent) => receipts.push([total, sent]);
      sim.enqueueRewardBalls(120, 'ember');
      const { ember } = sim.recovery;
      stepFor(sim, 0.5);
      expect(receipts).toEqual([]);
      expect(sim.rewardQueued).toBe(120);
      expect([ember.pending, ember.released, ember.rate]).toEqual([120, 0, undefined]);
      sim.setTuning('activeLimit', 12);
      sim.step(dt);
      expect(sim.pieces.size).toBe(1);
      expect(sim.rewardQueued).toBe(119);
      expect([ember.pending, ember.onTable, ember.rate]).toEqual([119, 1, 0]);
      expect(receipts).toEqual([[120, 1]]);
      expect(sim.pieces.values().next().value!.body.translation().y).toBeGreaterThan(upperRailGeometry('playerLeft').start[1]);
      stepFor(sim, 0.24);
      const launched = [...sim.pieces.values()];
      expect(launched).toHaveLength(2);
      expect(launched[0]!.body.translation().x).toBeLessThan(0);
      expect(launched[1]!.body.translation().x).toBeGreaterThan(0);
      sim.setTuning('activeLimit', 120);
      stepFor(sim, 30);
      expect(sim.rewardQueued).toBe(0);
      expect(sim.totalSpawned).toBe(120);
      expect(ember.released).toBe(120);
      expect(ember.onTable).toBe(sim.pieces.size);
      expect(receipts).toEqual(Array.from({ length: 120 }, (_, i) => [120, i + 1]));
      expect(sim.peakActive).toBeLessThanOrEqual(120);
    } finally {
      sim.dispose();
    }
  });

  it('separates interleaved JP payouts from supplies and player balls, including escaped balls', () => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
    try {
      sim.enqueueRewardBalls(2, 'ember');
      sim.enqueueRewardBalls(1);
      sim.enqueueRewardBalls(2, 'ember');
      sim.enqueue(1, 'sphere');
      stepFor(sim, 2);
      const { ember, star } = sim.recovery;
      const pieces = [...sim.pieces.values()];
      const jp = pieces.filter(p => p.jackpot === ember);
      const others = pieces.filter(p => !p.jackpot);
      expect(jp).toHaveLength(4);
      expect(others).toHaveLength(2);
      const positions = [OUTLETS[0]!, OUTLETS[1]!, OUTLETS[2]!, OUTLETS[0]!, OUTLETS[0]!];
      [jp[0]!, jp[1]!, jp[2]!, ...others].forEach((piece, i) => {
        const [x, , z] = positions[i]!.box.center;
        piece.body.setTranslation({ x, y: CATCH_SETTLE_Y, z: z + (i > 2 ? i - 2 : 0) * 0.42 }, true);
        piece.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      });
      jp[3]!.body.setTranslation({ x: 7, y: -4, z: 0 }, true);
      stepFor(sim, 0.5);
      expect([ember.front, ember.side, ember.onTable, ember.escaped]).toEqual([1, 2, 0, 1]);
      expect(ember.rate).toBe(0.25);
      expect(sim.ordinaryFront).toBe(3);
      expect(sim.ordinarySide).toBe(2);
      expect(star.awarded).toBe(0);
    } finally { sim.dispose(); }
  });

  it('clears all 600 jackpot balls on the populated table without increasing the default capacity', () => {
    const events: ExperimentEvent[] = [];
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', true, event => events.push(event));
    try {
      sim.running = true;
      stepFor(sim, 12);
      const before = sim.totalSpawned;
      sim.enqueueRewardBalls(600, 'ember');
      for (let elapsed = 0; sim.rewardQueued && elapsed < 240; elapsed += dt) sim.step(dt);
      expect(sim.rewardQueued).toBe(0);
      expect(sim.totalSpawned - before).toBe(600);
      // At the last launch, both drains and the front must be working.
      const exits = sim.ordinarySide + sim.ordinaryFront;
      expect(exits).toBeGreaterThanOrEqual(300);
      expect(sim.ordinarySide / exits).toBeGreaterThanOrEqual(1 / 3);
      expect(sim.ordinarySide / exits).toBeLessThanOrEqual(2 / 3);
      // Use the same five-cycle coast as the full JP audit for the front count.
      stepFor(sim, 5 * EXPERIMENT_CONFIG.table.cycleSeconds);
      expect(sim.outlets.front).toBeGreaterThanOrEqual(150);
      expect(sim.towerQueued).toBe(0);
      expect(sim.towerPhase).toBe('idle');
      expect(sim.peakActive).toBeLessThanOrEqual(DEFAULT_TUNING.activeLimit);
      expect(sim.recovered).toBe(0);
      const settledAwards = events.filter(event => event.type === 'settled' && Number(event.id.slice(5)) > before);
      const { ember } = sim.recovery;
      expect(ember.front).toBe(settledAwards.filter(e => e.type === 'settled' && e.outlet === 'front').length);
      expect(ember.front + ember.side).toBe(settledAwards.length);
      expect(ember.onTable).toBe([...sim.pieces.values()].filter(p => p.number > before).length);
      expect(settledAwards.length).toBeGreaterThan(0);
      expect(settledAwards.some(event => event.type === 'settled' && event.outlet !== 'front')).toBe(true);
      expect([...sim.pieces.values()].filter(piece => piece.number > before).every(piece => piece.shape === 'sphere')).toBe(true);
    } finally {
      sim.dispose();
    }
  }, 40_000);

  it('lifts two independent towers in sequence after the last slab fully retracts, then resumes normal half strokes', () => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
    try {
      const baseline = sim.world.colliders.len();
      const stroke = pusherStroke(LOWER_STAGE);
      sim.running = true;
      sim.requestTower();
      sim.requestTower();
      sim.step(dt);
      expect(sim.tower).toBeUndefined();
      while (sim.seconds < 3 && !sim.tower) sim.step(dt);
      expect(sim.towerPhase).toBe('lifting');
      expect(sim.pushers[LOWER_STAGE]!.translation().z).toBeCloseTo(stroke.parkedZ);
      expect(sim.tower!.translation().y).toBeLessThan(0);
      expect(sim.world.colliders.len()).toBe(baseline + 1);
      expect(sim.towerQueued).toBe(1);
      stepFor(sim, 3);
      const first = sim.towers.keys().next().value!;
      first.setTranslation({ x: -1, y: first.translation().y, z: 4 }, true);
      stepFor(sim, 7);
      expect(sim.towers.size).toBe(2);
      expect(sim.towerPhase).toBe('on-table');
      expect(sim.tower!.isDynamic()).toBe(true);
      expect(sim.tower!.translation().y).toBeCloseTo(ballTowerLayout({kind: 'regular', shape: 'cylinder', payout: 150, levels: 3}).center[1], 1);
      expect(sim.pushers[LOWER_STAGE]!.translation().z).toBeGreaterThanOrEqual(stroke.restZ - 0.001);
      sim.setTuning('activeLimit', 0);
      sim.tower!.setTranslation({ x: 0, y: 0.6, z: EXPERIMENT_CONFIG.table.lower.frontZ + 0.65 }, true);
      stepFor(sim, 0.8);
      expect(remainingAndCollectedTowerValue(sim)).toBe(150);
      expect(sim.rewardQueued).toBe(0);
      expect(sim.towerQueued).toBe(0);
    } finally {
      sim.dispose();
    }
  });

  it('keeps three towers with separate face values and scatters them independently', () => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
    try {
      sim.requestTower();
      sim.requestTower({ kind: 'jackpot', shape: 'cylinder', payout: 3000 });
      sim.requestTower();
      for (const x of [-1, 1]) {
        for (let frame = 0; frame < 480 && sim.towerPhase !== 'lifting'; frame++) sim.step(dt);
        expect(sim.towerPhase).toBe('lifting');
        expect(sim.tower!.translation().x).toBeCloseTo(0);
        waitUntilRaised(sim);
        expect(sim.towerQueued).toBe(x === -1 ? 2 : 1);
        sim.tower!.setTranslation({ x, y: sim.tower!.translation().y, z: 4.6 }, true);
      }
      stepFor(sim, 7);
      expect(sim.towers.size).toBe(3);
      const gold = [...sim.towers].find(([, reward]) => reward.kind === 'jackpot')![0];
      gold.setRotation({ x: 0.5, y: 0, z: 0, w: Math.sqrt(0.75) }, true);
      sim.step(dt);
      expect(sim.towers.size).toBe(2);
      expect(sim.towerCredits).toBe(0);
      expect(remainingAndCollectedTowerValue(sim)).toBe(3000);
    } finally { sim.dispose(); }
  });

  it('lets the player push a tall JP cylinder off the front and separates collected gold from side losses', () => {
    const exits: ExperimentEvent[] = [];
    let sideLoss = 0;
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', true, event => {
      if (event.type === 'settled' && event.outlet !== 'front') sideLoss += event.towerValue ?? 0;
      if (event.type === 'tower-scattered') exits.push(event);
    });
    try {
      const reward = { kind: 'jackpot', shape: 'cylinder', payout: 3000 } as const;
      sim.requestTower(reward);
      sim.running = true;
      for (let frame = 0; frame < 110 / dt && !exits.length; frame += 1) {
        if (frame % 96 === 0 && sim.queued < 60) sim.enqueue(6, 'sphere', frame % 192 ? 'left' : 'right');
        expect(sim.towerCredits).toBe(0);
        sim.step(dt);
      }
      expect(exits).toEqual([expect.objectContaining({ type: 'tower-scattered', reward })]);
      expect(remainingAndCollectedTowerValue(sim) + sideLoss).toBe(3000);
      expect([...sim.pieces.values()].filter(piece => piece.gold)).toHaveLength(216);
      expect(sim.rewardQueued).toBe(0);
      expect(sim.tower).toBeUndefined();
      stepFor(sim, 1);
      expect(exits).toHaveLength(1);
      expect(remainingAndCollectedTowerValue(sim) + sideLoss).toBe(3000);
      expect(sim.peakActive).toBeLessThanOrEqual(ball.hardLimit);
    } finally {
      sim.dispose();
    }
  }, 25_000);

  it('catches the top rings flying over the V when a full tower falls diagonally', () => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
    try {
      sim.requestTower({ kind: 'jackpot', shape: 'cylinder', payout: 3000 });
      waitUntilRaised(sim);
      const tower = sim.tower!;
      // Recorded at the first tilt past 38 degrees with the 1.74 side slot.
      tower.setTranslation({ x: -0.98237, y: 3.27246, z: 6.12773 }, true);
      tower.setRotation({ x: 0.326958, y: -0.471211, z: -0.035061, w: 0.818431 }, true);
      tower.setLinvel({ x: -0.15352, y: -1.61312, z: 1.57260 }, true);
      tower.setAngvel({ x: 1.02676, y: 0.24347, z: 0.30510 }, true);
      stepFor(sim, 4);
      expect(sim.towers.size).toBe(0);
      expect(sim.recovered).toBe(0);
      expect(sim.recovery.star.front).toBeGreaterThan(0);
      expect(remainingAndCollectedTowerValue(sim) + sim.recovery.star.side).toBe(3000);
    } finally { sim.dispose(); }
  });

  it.each([-1, 1])('catches the top of a full tower leaning into the side glass at %d', side => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
    try {
      const reward = { kind: 'jackpot', shape: 'cylinder', payout: 3000 } as const;
      const [diameter, height] = ballTowerLayout(reward).size;
      sim.requestTower(reward);
      waitUntilRaised(sim);
      const tower = sim.tower!;
      tower.setTranslation({ x: side * 0.9, y: height / 2 + 0.1, z: 3.8 }, true);
      const halfAngle = 6 * Math.PI / 180;
      tower.setRotation({ x: 0, y: 0, z: -side * Math.sin(halfAngle), w: Math.cos(halfAngle) }, true);
      tower.setLinvel({ x: side * 1.8, y: 0, z: 0 }, true);
      tower.setAngvel({ x: 0, y: 0, z: -side * 1.65 }, true);
      let touchedGlass = false;
      let furthestEdge = 0;
      for (let frame = 0; frame < 90 && sim.tower; frame++) {
        sim.step(dt);
        if (!sim.tower) break;
        const { x, y, z, w } = tower.rotation();
        const axisX = 2 * (x * y - w * z);
        const reach = Math.abs(axisX) * height / 2 + Math.sqrt(Math.max(0, 1 - axisX ** 2)) * diameter / 2;
        furthestEdge = Math.max(furthestEdge, Math.abs(tower.translation().x) + reach);
        sim.world.contactPairsWith(tower.collider(0), collider => {
          if (collider.shapeType() !== RAPIER.ShapeType.ConvexPolyhedron) return;
          sim.world.contactPair(tower.collider(0), collider, manifold => {
            for (let i = 0; i < manifold.numSolverContacts(); i++) {
              const point = manifold.solverContactPoint(i);
              if (point && Math.abs(point.x) >= EXPERIMENT_CONFIG.table.width / 2 - 0.02 && point.y > 3) touchedGlass = true;
            }
          });
        });
      }
      expect(touchedGlass).toBe(true);
      expect(furthestEdge).toBeLessThanOrEqual(EXPERIMENT_CONFIG.table.width / 2 + 0.035);
    } finally { sim.dispose(); }
  });

  it.each([-1, 1])('keeps all 216 gold balls in the cabinet after an oblique full-tower collapse at %d', side => {
    let sideLoss = 0;
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false, event => {
      if (event.type === 'settled' && event.outlet !== 'front') sideLoss += event.towerValue ?? 0;
    });
    try {
      sim.requestTower({ kind: 'jackpot', shape: 'cylinder', payout: 3000 });
      waitUntilRaised(sim);
      const tower = sim.tower!;
      const halfAngle = 20 * Math.PI / 180;
      tower.setTranslation({ x: side * 0.65, y: tower.translation().y + 0.2, z: 2.8 }, true);
      tower.setRotation({ x: Math.sqrt(0.75) * Math.sin(halfAngle), y: 0,
        z: -side * 0.5 * Math.sin(halfAngle), w: Math.cos(halfAngle) }, true);
      tower.setLinvel({ x: side * 3, y: 0, z: 0 }, true);
      sim.step(dt);
      expect(sim.pieces.size).toBe(216);
      let furthest = 0;
      for (let frame = 0; frame < 150; frame++) {
        sim.step(dt);
        for (const piece of sim.pieces.values()) {
          const { x, y } = piece.body.translation();
          if (y > EXPERIMENT_CONFIG.table.sideOpening.maxHeight + ball.radius) furthest = Math.max(furthest, Math.abs(x));
        }
      }
      expect(furthest).toBeLessThan(EXPERIMENT_CONFIG.table.width / 2);
      expect(sim.recovered).toBe(0);
      expect(remainingAndCollectedTowerValue(sim) + sideLoss).toBe(3000);
    } finally { sim.dispose(); }
  });

  it.each([12, 24])('sheds a leaning %i-level tower into the V-shaped catch when its weight passes the lip', levels => {
    const events: ExperimentEvent[] = [];
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false, e => { if (e.type === 'tower-scattered') events.push(e); });
    try {
      const reward = { kind: 'jackpot', shape: 'cylinder', payout: levels * 125 } as const;
      sim.requestTower(reward);
      waitUntilRaised(sim);
      const tower = sim.tower!;
      const [diameter, height] = ballTowerLayout(reward).size;
      const angle = 4 * Math.PI / 180;
      const lip = EXPERIMENT_CONFIG.table.lower.frontZ;
      tower.setRotation({ x: Math.sin(angle / 2), y: 0, z: 0, w: Math.cos(angle / 2) }, true);
      // The foot initially straddles the deck, with the top still clear of the glass.
      tower.setTranslation({ x: 0, y: height / 2 * Math.cos(angle) + diameter / 2 * Math.sin(angle) + 0.002,
        z: lip - 0.1 + height / 2 * Math.sin(angle) }, true);
      tower.setLinvel({ x: 0, y: 0, z: 0.3 }, true);
      sim.step(dt);
      expect(sim.tower).toBeDefined();
      for (let step = 0; step < 3 / dt && sim.tower; step++) sim.step(dt);
      expect(events).toEqual([expect.objectContaining({ cause: 'front', reward })]);
      expect(sim.pieces.size).toBe(9 * levels);
      stepFor(sim, 3);
      expect(sim.outlets.front).toBeGreaterThan(0);
      expect(sim.recovered).toBe(0);
      expect(remainingAndCollectedTowerValue(sim)).toBe(reward.payout);
      expect(events).toHaveLength(1);
    } finally { sim.dispose(); }
  });

  it('keeps an upright jackpot tower whole as it passes the side slots, with no credit yet', () => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
    try {
      sim.requestTower({ kind: 'jackpot', shape: 'cylinder', payout: 3000 });
      waitUntilRaised(sim);
      const tower = sim.tower!;
      const start = EXPERIMENT_CONFIG.table.sideOpening.rearZ - 0.05;
      tower.setTranslation({ x: 0, y: tower.translation().y, z: start }, true);
      tower.setLinvel({ x: 0, y: 0, z: 1.65 }, true);
      sim.running = true;
      stepFor(sim, 0.18);
      expect(sim.towers.has(tower)).toBe(true);
      expect(tower.translation().z).toBeGreaterThan(EXPERIMENT_CONFIG.table.sideOpening.rearZ);
      expect(sim.pieces.size).toBe(0);
      expect(sim.recovery.star.onTable).toBe(3000);
      expect(sim.towerCredits).toBe(0);
    } finally { sim.dispose(); }
  });

  it('catches an upright full tower that clears the front lip before it reaches the outer glass', () => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
    try {
      sim.requestTower({ kind: 'jackpot', shape: 'cylinder', payout: 3000 });
      waitUntilRaised(sim);
      const tower = sim.tower!;
      tower.setTranslation({ x: 0, y: tower.translation().y, z: EXPERIMENT_CONFIG.table.lower.frontZ + 0.7 }, true);
      tower.setLinvel({ x: 0.15, y: -0.5, z: 2.0 }, true);
      for (let step = 0; step < 90 && sim.tower; step++) sim.step(dt);
      expect(sim.tower).toBeUndefined();
      expect(remainingAndCollectedTowerValue(sim)).toBe(3000);
      expect(sim.pieces.size).toBe(216);
      stepFor(sim, 3);
      expect(sim.outlets.front).toBeGreaterThan(0);
      expect(sim.recovered).toBe(0);
      expect(remainingAndCollectedTowerValue(sim)).toBe(3000);
    } finally { sim.dispose(); }
  });

  it('reuses the center lift with four full JP towers already standing beyond it', () => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
    try {
      const reward = { kind: 'jackpot', shape: 'cylinder', payout: 3000 } as const;
      for (const [x, z] of [[-1, 3.4], [1, 3.4], [-1, 5.1], [1, 5.1]] as const) {
        sim.requestTower(reward);
        waitUntilRaised(sim);
        const tower = sim.tower!;
        expect(sim.towerPhase).toBe('on-table');
        tower.setTranslation({ x, y: tower.translation().y, z }, true);
      }
      sim.requestTower(reward);
      waitUntilRaised(sim);
      expect(sim.towers.size).toBe(5);
      expect(sim.recovery.star.onTable).toBe(15000);
      expect(sim.towerCredits).toBe(0);
    } finally { sim.dispose(); }
  });

  it('starts lifting at a free site even when the table is packed', () => {
    const sim = new TableSimulation({ ...DEFAULT_TUNING, activeLimit: ball.hardLimit }, 'sphere', false);
    try {
      sim.loadCrowdStress(ball.hardLimit);
      sim.requestTower({ kind: 'jackpot', shape: 'cylinder', payout: 3000 });
      sim.enqueueRewardBalls(24);
      for (const piece of [...sim.pieces.values()].slice(0, 24)) {
        piece.body.setTranslation({ x: 0, y: -4, z: 0 }, true);
      }
      stepFor(sim, 0.4);
      expect(sim.pieces.size).toBeLessThan(ball.hardLimit);
      expect(sim.pieces.size).toBeGreaterThan(ball.hardLimit - 216);
      expect(sim.rewardQueued).toBe(24);
      expect(sim.towerQueued).toBe(0);
      expect(sim.towerPhase).not.toBe('idle');
    } finally {
      sim.dispose();
    }
  });

  it('keeps a ball-grazed cylinder upright, then scatters 63 standard-size gold balls when pushed over the front', () => {
    const exits: ExperimentEvent[] = [];
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', true, event => {
      if (event.type === 'tower-scattered') exits.push(event);
    });
    try {
      sim.requestTower({ kind: 'jackpot', shape: 'cylinder', levels: 7, payout: 1500 });
      sim.running = true;
      for (let frame = 0; frame < 130 / dt && !exits.length; frame += 1) {
        if (frame % 96 === 0 && sim.queued < 60) sim.enqueue(6, 'sphere', frame % 192 ? 'left' : 'right');
        sim.step(dt);
        if (frame === Math.round(10 / dt)) {
          const tower = sim.tower!;
          const pose = tower.translation();
          expect(tower.collider(0).shapeType()).toBe(RAPIER.ShapeType.Cylinder);
          expect(tower.mass()).toBeGreaterThan(0.25);
          expect(pose.y).toBeGreaterThan(1);
          expect(sim.towerCredits).toBe(0);
        }
      }
      expect(exits).toEqual([expect.objectContaining({ type: 'tower-scattered', cause: 'front' })]);
      const gold = [...sim.pieces.values()].filter(piece => piece.gold);
      expect(gold).toHaveLength(63);
      expect(gold.every(piece => Math.abs(piece.collider.radius() - ball.radius) < 0.00001)).toBe(true);
      expect(sim.peakActive).toBeLessThanOrEqual(ball.hardLimit);
      stepFor(sim, 1);
      expect(remainingAndCollectedTowerValue(sim)).toBe(1500);
      expect(exits).toHaveLength(1);
    } finally {
      sim.dispose();
    }
  }, 20_000);

  it('ignores a shallow lean but settles and scatters a cylinder that tips on the deck', () => {
    const exits: ExperimentEvent[] = [];
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false, event => {
      if (event.type === 'tower-scattered') exits.push(event);
    });
    try {
      sim.requestTower({ kind: 'jackpot', shape: 'cylinder', levels: 7, payout: 1500 });
      waitUntilRaised(sim);
      expect(sim.towerPhase).toBe('on-table');
      const tower = sim.tower!;
      tower.setRotation({ x: Math.sin(Math.PI / 36), y: 0, z: 0, w: Math.cos(Math.PI / 36) }, true);
      sim.step(dt);
      expect(exits).toHaveLength(0);
      tower.setRotation({ x: Math.sin(Math.PI / 6), y: 0, z: 0, w: Math.cos(Math.PI / 6) }, true);
      sim.step(dt);
      expect(exits).toEqual([expect.objectContaining({ type: 'tower-scattered', cause: 'tipped' })]);
      expect(sim.pieces.size).toBe(63);
      expect(sim.towerCredits).toBe(0);
      expect(remainingAndCollectedTowerValue(sim)).toBe(1500);
      const coins = [...sim.pieces.values()];
      coins[3]!.body.setTranslation({ x: 9, y: -3, z: 0 }, true);
      for (const [index, { box }] of OUTLETS.entries()) {
        const [x, , z] = box.center;
        coins[index]!.body.setTranslation({ x, y: CATCH_SETTLE_Y, z }, true);
        coins[index]!.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
      stepFor(sim, 0.4);
      expect(sim.outlets).toEqual({ front: 1, left: 1, right: 1 });
      expect(sim.recovered).toBe(1);
      expect(sim.towerCredits).toBe(coins[0]!.towerValue);
      const { star } = sim.recovery;
      expect(star.front).toBe(sim.towerCredits);
      expect(star.side).toBe(coins[1]!.towerValue! + coins[2]!.towerValue!);
      expect(star.escaped).toBe(coins[3]!.towerValue);
      expect(star.onTable).toBe(remainingAndCollectedTowerValue(sim) - sim.towerCredits);
      expect(star.rate).toBe(sim.towerCredits / 1500);
      expect(sim.recovery.ember.awarded).toBe(0);
      expect(sim.ordinaryFront).toBe(0);
    } finally {
      sim.dispose();
    }
  });

  it('queues one larger spherical qualification from the upper magazine', () => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
    try {
      expect(sim.requestQualification()).toBe(true);
      expect(sim.requestQualification()).toBe(false);
      expect(sim.qualification).toBe('queued');
      stepFor(sim, 1.62);
      expect(sim.descent).toBeCloseTo(0.5,1);
      expect(sim.pieces.size).toBe(0);
      stepFor(sim,1.62);
      expect(sim.qualification).toBe('on-table');
      const qualification = [...sim.pieces.values()].find(({ qualified }) => qualified)!;
      expect(qualification.collider.shapeType()).toBe(RAPIER.ShapeType.Ball);
      expect(qualification.collider.radius()).toBeCloseTo(QUALIFICATION_RADIUS);
      expect(qualification.body.translation().y).toBeGreaterThan(upperRailGeometry('playerLeft').start[1]);
      expect(sim.totalSpawned).toBe(1);
      const upper = EXPERIMENT_CONFIG.table.upper;
      for (let step = 0; step < 2 / dt; step += 1) {
        if (qualification.body.translation().y <= pusherTopY(0) + QUALIFICATION_RADIUS + 0.006) break;
        sim.step(dt);
      }
      const firstDeck = qualification.body.translation();
      expect(firstDeck.y).toBeCloseTo(pusherTopY(0) + QUALIFICATION_RADIUS, 1);
      expect(firstDeck.z).toBeLessThan(upper.frontZ);
      expect(sim.outlets).toEqual({ front: 0, left: 0, right: 0 });
    } finally {
      sim.dispose();
    }
  });

  it('takes a starting blue ball and a separate real JPC qualification through the front', () => {
    const exits: ExperimentEvent[] = [];
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', true, (event) => exits.push(event), true);
    try {
      expect(sim.totalSpawned).toBe(ball.initialCount);
      sim.running = true;
      stepFor(sim, 15);
      expect(exits.filter((event) => event.type !== 'tower-scattered' && event.miniGame === 'explore')).toEqual([
        expect.objectContaining({ type: 'settled', outlet: 'front' }),
      ]);
      expect(sim.requestQualification()).toBe(true);
      expect(sim.requestQualification()).toBe(false);
      stepFor(sim, 1);
      expect(sim.descent).toBeGreaterThan(0);
      expect(sim.totalSpawned).toBe(ball.initialCount);
      stepFor(sim, 3);
      expect(sim.totalSpawned).toBe(ball.initialCount + 1);
      expect(exits.filter((event) => event.type !== 'tower-scattered' && event.qualified)).toEqual([]);
      for (let frame = 0; frame < 240 / dt && sim.qualification !== 'idle'; frame += 1) {
        if (frame % 120 === 0 && sim.queued < 60) sim.enqueue(6, 'sphere', frame % 240 ? 'left' : 'right');
        sim.step(dt);
      }
      expect(exits.filter((event) => event.type !== 'tower-scattered' && event.qualified)).toEqual([
        expect.objectContaining({ type: 'settled', outlet: 'front' }),
      ]);
      expect(sim.qualification).toBe('idle');
    } finally {
      sim.dispose();
    }
  }, 40_000);

  it('updates the contact coefficient and damping of existing pieces', () => {
    const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', true);
    try {
      sim.setTuning('friction', 2.25);
      sim.setTuning('rollingDrag', 7);
      const piece = sim.pieces.values().next().value!;
      expect(piece.collider.friction()).toBeCloseTo(2.25);
      expect(piece.body.angularDamping()).toBeCloseTo(7);
    } finally {
      sim.dispose();
    }
  });

  it('shortens rolling distance at the new default damping', () => {
    const distance = (drag: number): number => {
      const world = new RAPIER.World(physics.gravity);
      world.timestep = dt;
      world.createCollider(RAPIER.ColliderDesc.cuboid(4, 0.1, 4).setTranslation(0, -0.1, 0).setFriction(1.45));
      const { body } = createPieceBody(world, { x: 0, y: ball.radius, z: 0 }, 'sphere');
      applyRollingDrag(body, drag);
      body.setLinvel({ x: 0, y: 0, z: 1 }, true);
      body.setAngvel({ x: 1 / ball.radius, y: 0, z: 0 }, true);
      for (let step = 0; step < 240; step += 1) world.step();
      const result = body.translation().z;
      world.free();
      return result;
    };
    expect(distance(DEFAULT_TUNING.rollingDrag)).toBeLessThan(distance(1.6) * 0.78);
  });

  it('keeps the thousand-piece feed bounded and accounts for physical pieces separately from the queue', () => {
    const ids = new Set<string>();
    const tuning = { ...DEFAULT_TUNING, activeLimit: 360 };
    const sim = new TableSimulation(tuning, 'sphere', true, (event) => {
      if (event.type === 'tower-scattered') return;
      expect(ids.has(event.id)).toBe(false);
      ids.add(event.id);
    });
    try {
      sim.running = true;
      sim.startStressFeed('sphere');
      for (let frame = 0; sim.queued && frame < 180 / dt; frame += 1) sim.step(dt);
      const { front, left, right } = sim.outlets;
      const exits = front + left + right;
      expect(sim.stressFed).toBe(ball.stressCount);
      expect(sim.totalSpawned).toBe(sim.stressFed);
      expect(sim.queued + sim.stressFed).toBe(ball.stressCount);
      expect(sim.peakActive).toBeLessThanOrEqual(tuning.activeLimit);
      expect(sim.pieces.size + exits + sim.recovered).toBe(sim.stressFed);
      expect(exits).toBeGreaterThan(0);
      expect((left + right) / exits).toBeGreaterThanOrEqual(1 / 3);
      expect((left + right) / exits).toBeLessThanOrEqual(2 / 3);
    } finally {
      sim.dispose();
    }
  }, 60_000);
});
