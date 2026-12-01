import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';

import { createBowlMeshData, DRAW_LAYOUT, SingleHolePhysics } from './SingleHolePhysics';
import { miniGameBallAtCrossing } from './miniGameDraw';

beforeAll(async () => { await RAPIER.init(); });

function run(seed: number) {
  const physics = new SingleHolePhysics(seed);
  try {
    const maxSteps = Math.ceil(15 / DRAW_LAYOUT.stepSeconds);
    let angle = Math.atan2(physics.ballPosition.z, physics.ballPosition.x);
    let totalAngle = 0;
    for (let step = 1; step <= maxSteps; step += 1) {
      const collected = physics.step();
      const position = physics.ballPosition;
      const nextAngle = Math.atan2(position.z, position.x);
      totalAngle += Math.atan2(Math.sin(nextAngle - angle), Math.cos(nextAngle - angle));
      angle = nextAngle;
      if (!collected) continue;
      // Leave the chute running after the result to exercise the one-shot latch.
      for (let check = 0; check < 120; check += 1) expect(physics.step()).toBe(false);
      return { step, position, laps: Math.abs(totalAngle) / (2 * Math.PI), crossingX: physics.collectionX! };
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
      expect(center?.timeOfImpact).toBeCloseTo(2 - DRAW_LAYOUT.chuteBottomY, 4);
      for (const phi of [0, 0.55, 1.2, 1.95, 2.6, 3.35, 4.12, 4.9, 5.75]) {
        const track = world.castRay(rayFrom(Math.cos(phi), Math.sin(phi)), 2, true);
        expect(track).not.toBeNull();
        expect(2 - track!.timeOfImpact).toBeGreaterThan(DRAW_LAYOUT.innerY);
        expect(2 - track!.timeOfImpact).toBeLessThan(DRAW_LAYOUT.outerY);
      }
    } finally {
      world.free();
    }
  });

  it('varies launch position, direction, entry angle and speed across seeds', () => {
    const velocities: { azimuth: number; radial: number; tangent: number; speed: number }[] = [];
    for (const seed of [1, 2, 7, 13, 23, 35, 72, 109]) {
      const physics = new SingleHolePhysics(seed);
      try {
        const start = physics.ballPosition;
        expect(physics.step()).toBe(false);
        const launched = physics.ballPosition;
        const azimuth = Math.atan2(start.z, start.x);
        const dx = launched.x - start.x;
        const dz = launched.z - start.z;
        const relativeHeading = Math.atan2(dz, dx) - azimuth;
        velocities.push({
          azimuth,
          radial: Math.cos(relativeHeading),
          tangent: Math.sin(relativeHeading),
          speed: Math.hypot(dx, dz) / DRAW_LAYOUT.stepSeconds,
        });
      } finally {
        physics.dispose();
      }
    }
    const azimuths = velocities.map(({ azimuth }) => azimuth);
    const radials = velocities.map(({ radial }) => radial);
    const speeds = velocities.map(({ speed }) => speed);
    expect(Math.max(...azimuths) - Math.min(...azimuths)).toBeGreaterThan(Math.PI);
    expect(Math.min(...radials)).toBeLessThan(-0.04);
    expect(Math.max(...radials)).toBeGreaterThan(0.04);
    expect(new Set(velocities.map(({ tangent }) => Math.sign(tangent))).size).toBe(2);
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeGreaterThan(2);
  });

  it('signals genuine downward collection once across varied launches and replays from the same seed', () => {
    const seeds = [1, 2, 7, 13, 23, 35, 72, 109, 2000, 20261201];
    const runs = seeds.map(run);
    for (const { step, position, laps } of runs) {
      expect(step * DRAW_LAYOUT.stepSeconds).toBeGreaterThan(10);
      expect(laps).toBeGreaterThan(2.5);
      expect(position.y + DRAW_LAYOUT.ballRadius).toBeLessThan(DRAW_LAYOUT.innerY);
      expect(Math.hypot(position.x, position.z)).toBeLessThan(DRAW_LAYOUT.innerRadius);
    }
    expect(new Set(runs.map(({ step }) => step)).size).toBeGreaterThan(2);
    expect(new Set(runs.map(({ crossingX }) => miniGameBallAtCrossing(crossingX)))).toEqual(new Set(['gate', 'balance']));
    expect(run(35)).toEqual(runs[5]);
  });
});
