import { energyDraw, earnsCharge } from './miniGameDraw';
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';

import { createBowlMeshData, DRAW_FEED_RAIL, isNearDrawMouth, DRAW_LAYOUT, DRAW_RAIL, SingleHolePhysics } from './SingleHolePhysics';
import { MINI_DRAW_OPTIONS, PURPLE_DIALS, MINI_SECTOR_ANGLE, miniDrawIndexAtWheelAngle } from './miniGameDraw';

beforeAll(async () => { await RAPIER.init(); });

function run(seed: number) {
  const physics = new SingleHolePhysics(seed);
  try {
    const maxSteps = Math.ceil(65 / DRAW_LAYOUT.stepSeconds);
    let angle = Math.atan2(physics.ballPosition.z, physics.ballPosition.x);
    let totalAngle = 0;
    let firstRimStep = 0;
    let lipSteps = 0;
    let rimSweep = 0;
    let rimSteps = 0;
    const innerOrbit: number[] = [];
    for (let step = 1; step <= maxSteps; step += 1) {
      const collected = physics.step();
      const position = physics.ballPosition;
      const nextAngle = Math.atan2(position.z, position.x);
      const travel = Math.atan2(Math.sin(nextAngle - angle), Math.cos(nextAngle - angle));
      totalAngle += travel;
      angle = nextAngle;
      const radius = Math.hypot(position.x, position.z);
      if (isNearDrawMouth(radius, position.y)) {
        if (!firstRimStep) firstRimStep = step;
        lipSteps++;
      }
      if (radius >= DRAW_LAYOUT.innerRadius && radius <= DRAW_LAYOUT.innerRadius + DRAW_LAYOUT.ballRadius && position.y >= DRAW_LAYOUT.innerY) {
        rimSteps++;
        rimSweep += Math.abs(travel);
      }
      if (radius <= DRAW_LAYOUT.innerTrackRadius && radius >= DRAW_LAYOUT.innerRadius && position.y >= DRAW_LAYOUT.innerY) innerOrbit.push(travel);
      if (!collected) continue;
      // Leave the chute running after the result to exercise the one-shot latch.
      for (let check = 0; check < 120; check += 1) expect(physics.step()).toBe(false);
      const sweep = (steps: number[]) => Math.abs(steps.reduce((sum, delta) => sum + delta, 0));
      return {
        firstRimSeconds: firstRimStep * DRAW_LAYOUT.stepSeconds, step, position, laps: Math.abs(totalAngle) / (2 * Math.PI), crossing: physics.collectionPoint!,
        nearSeconds: innerOrbit.length * DRAW_LAYOUT.stepSeconds,
        nearLaps: sweep(innerOrbit) / (2 * Math.PI),
        rimAngularSpeed: rimSweep / (rimSteps * DRAW_LAYOUT.stepSeconds),
        lipSeconds: lipSteps * DRAW_LAYOUT.stepSeconds,
      };
    }
    throw new Error(`Seed ${seed} did not cross the sole hole; last pose ${JSON.stringify(physics.ballPosition)}`);
  } finally {
    physics.dispose();
  }
}

describe('single-hole Rapier draw', () => {
  it('leaves the mouth physically open while the annular surface supports balls beside it', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    try {
      const { vertices, indices } = createBowlMeshData();
      world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices));
      world.step();
      const rayFrom = (x: number, z: number) => new RAPIER.Ray({ x, y: 2, z }, { x: 0, y: -1, z: 0 });
      const center = world.castRay(rayFrom(0, 0), 2, true);
      expect(center).toBeNull();
      // Equal radial intervals rise faster at the outer rim of the curved bowl.
      const heights = [0.3, 0.6, 0.9].map(fraction => {
        const ray = rayFrom(fraction * DRAW_LAYOUT.outerRadius, 0);
        return 2 - world.castRay(ray, 2, true)!.timeOfImpact;
      });
      expect(heights[2]! - heights[1]!).toBeGreaterThan(1.3 * (heights[1]! - heights[0]!));
      for (const phi of [0, 0.55, 1.2, 1.95, 2.6, 3.35, 4.12, 4.9, 5.75]) {
        const track = world.castRay(rayFrom(0.8 * DRAW_LAYOUT.outerRadius * Math.cos(phi), 0.8 * DRAW_LAYOUT.outerRadius * Math.sin(phi)), 2, true);
        expect(track).not.toBeNull();
        expect(2 - track!.timeOfImpact).toBeGreaterThan(DRAW_LAYOUT.innerY);
        expect(2 - track!.timeOfImpact).toBeLessThan(DRAW_LAYOUT.outerY);
      }
    } finally {
      world.free();
    }
  });

  it('varies release speed while following the upper feed rails into the bowl', () => {
    const speeds = [1, 2, 7, 13, 23, 35, 72, 109].map((seed) => {
      const physics = new SingleHolePhysics(seed);
      try {
        const start = physics.ballPosition;
        const { feedYaw } = physics;
        expect(start.x * Math.sin(feedYaw) + start.z * Math.cos(feedYaw)).toBeCloseTo(DRAW_FEED_RAIL.z);
        expect(start.y).toBeGreaterThan(DRAW_FEED_RAIL.startY);
        expect(physics.step()).toBe(false);
        const released = physics.ballPosition;
        const speed = ((start.x - released.x) * Math.cos(feedYaw) - (start.z - released.z) * Math.sin(feedYaw)) / DRAW_LAYOUT.stepSeconds;
        expect(speed).toBeGreaterThanOrEqual(DRAW_FEED_RAIL.launchSpeed[0] - 0.01);
        const downSpeed = (start.y - released.y) / DRAW_LAYOUT.stepSeconds;
        expect(downSpeed).toBeGreaterThan(0);
        expect(speed).toBeGreaterThan(downSpeed);
        for (let step = 0; step < 100; step += 1) physics.step();
        const { x, y, z } = physics.ballPosition;
        expect(y).toBeLessThan(DRAW_LAYOUT.wallTopY + DRAW_LAYOUT.ballRadius);
        expect(Math.hypot(x, z)).toBeLessThan(DRAW_LAYOUT.outerRadius);
        return speed;
      } finally {
        physics.dispose();
      }
    });
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeGreaterThan(0.5);
  });

  it('signals genuine downward collection once across varied launches and replays from the same seed', () => {
    const seeds = [1, 2, 7, 13, 23, 35, 72, 109, 2000, 20261201];
    seeds.push(...Array.from({ length: 22 }, (_, i) => Math.imul(i + 5, 0x9e3779b1) >>> 0));
    const runs = seeds.map(run);
    for (const { step, position, laps, nearSeconds, nearLaps, lipSeconds, rimAngularSpeed, firstRimSeconds } of runs) {
      expect(step * DRAW_LAYOUT.stepSeconds).toBeGreaterThan(22);
      expect(laps).toBeGreaterThan(2.5);
      expect(nearSeconds).toBeGreaterThan(8.5);
      expect(nearLaps).toBeGreaterThan(1.85);
      expect(rimAngularSpeed).toBeGreaterThan(2.4);
      expect(firstRimSeconds).toBeGreaterThan(0);
      expect(firstRimSeconds).toBeLessThan(6);
      expect(lipSeconds / (step * DRAW_LAYOUT.stepSeconds)).toBeGreaterThan(0.6);
      expect(position.y + DRAW_LAYOUT.ballRadius).toBeLessThan(DRAW_LAYOUT.innerY);
      expect(Math.hypot(position.x, position.z)).toBeLessThan(DRAW_LAYOUT.innerRadius);
    }
    expect(new Set(runs.map(({ step }) => step)).size).toBeGreaterThan(2);
    expect(new Set(runs.map(({ crossing }) => Math.round(Math.atan2(crossing.z, crossing.x) * 100))).size).toBeGreaterThan(2);
    expect(run(35)).toEqual(runs[5]);
  }, 30_000);

  it('maps each stopped screen angle to its matching wheel option', () => {
    for (const index of PURPLE_DIALS.base[0]!.keys()) {
      for (const offset of [-0.49, 0, 0.49]) {
        const bearing = (index + offset) * MINI_SECTOR_ANGLE;
        expect(miniDrawIndexAtWheelAngle(bearing)).toBe(index);
      }
    }
  });

  it.each([0, 48, 68, 95])('takes a captured ball to the end of the physical rails for seed %i', (seed) => {
    const physics = new SingleHolePhysics(seed);
    try {
      let captured = false;
      for (let step = 0; step < 65 / DRAW_LAYOUT.stepSeconds; step += 1) {
        captured = physics.step() || captured;
        const { x, y, z } = physics.ballPosition;
        if (!captured || z < DRAW_RAIL.endZ) continue;
        expect(Math.abs(x)).toBeLessThan(0.3);
        expect(y).toBeGreaterThan(DRAW_RAIL.endY);
        return;
      }
      throw new Error('The ball did not reach the rail exit');
    } finally {
      physics.dispose();
    }
  });
});

it('rolls once per ordinary front exit and never for a side exit or special', () => {
  let rolls = 0;
  const roll = () => { rolls += 1; return 0.19; };
  expect(earnsCharge({ qualified: false, outlet: 'front' }, roll)).toBe(true);
  expect(earnsCharge({ qualified: false, outlet: 'front' }, () => 0.2)).toBe(false);
  for (const outlet of ['left', 'right']) expect(earnsCharge({ qualified: false, outlet }, roll)).toBe(false);
  expect(earnsCharge({ qualified: true, outlet: 'front' }, roll)).toBe(false);
  expect(earnsCharge({ qualified: false, outlet: 'front', miniGame: 'explore' }, roll)).toBe(false);
  expect(rolls).toBe(1);
});

it('allocates the three published chest tables without changing the physical draw', () => {
  const counts = (band: Parameters<typeof energyDraw>[1]) => {
    const totals: Record<string, number> = {};
    for (let i = 0; i < 100; i++) {
      const key = energyDraw((i + 0.5) / 100, band);
      totals[key] = (totals[key] ?? 0) + 1;
    }
    return totals;
  };
  expect(counts('base')).toEqual({ wheel: 25, explore: 5, balance: 8, 3: 19, 6: 20, 10: 15, 20: 6, 50: 2 });
  expect(counts('low')).toEqual({ ...counts('base'), wheel: 20, explore: 4, 3: 25 });
  expect(counts('high')).toEqual({ ...counts('base'), wheel: 33, explore: 8, 3: 8, 6: 18, 50: 4 });
});

it('keeps the advertised 24 independent purple sectors', () => {
  expect(MINI_DRAW_OPTIONS).toHaveLength(24);
  const counts: Record<string, number> = {};
  for (const {label} of MINI_DRAW_OPTIONS) counts[label] = (counts[label] ?? 0) + 1;
  expect(counts).toEqual({ '20 球':5, '30 球':4, '50 球':3, '100 球':1, '点火 +1':5,
    '点火 +2':1, '塔 +50':2, '塔 +100':1, 配重球:1, 探索球:1 });
});

it.each(['rapid','expedition'] as const)('uses a real crossing with %s drag', profile => {
  const times = [];
  for (let i = 0; i < 12; i++) {
    const ball = new SingleHolePhysics(Math.imul(501+i, 0x9e3779b1) >>> 0, profile);
    try {
      let frames = 1;
      while (frames < 120 * 24 && !ball.step()) frames++;
      expect(ball.collectionPoint).toBeDefined();
      times.push(frames / 120);
    } finally { ball.dispose(); }
  }
  const average = times.reduce((sum, x) => sum + x) / times.length;
  expect(average).toBeGreaterThan(profile === 'rapid' ? 5 : 10);
  expect(average).toBeLessThan(profile === 'rapid' ? 10 : 18);
}, 20000);
