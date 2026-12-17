import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, it, expect } from 'vitest';
import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { TableSimulation } from './TableSimulation';
import { FEED_BACKSTOP } from './tableLayout';

const { table, physics, ball } = EXPERIMENT_CONFIG;
beforeAll(async () => { await RAPIER.init(); });

// Both offsets previously sent a ball onto the fixed shelf within 11 simulated seconds.
it.each([0, 16])('keeps mixed rapid feeds ahead of the rear cover with %i frames of offset', (offset) => {
  const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', true, undefined, true);
  try {
    sim.running = true;
    for (let i = 0; i < offset; i++) sim.step(physics.fixedStepSeconds);
    sim.enqueueRewardBalls(300);
    for (let i = 0; i < 20; i++) sim.enqueueMiniGameBall('wheel');
    const burst = (side: 'left' | 'right') => {
      for (let i = 0; i < 20; i++) sim.enqueue(6, 'sphere', side);
    };
    burst('left');
    sim.startAutoFeed(() => ({ count: 6, shape: 'sphere' }));
    const [, shelfY, shelfZ] = FEED_BACKSTOP.face[0];
    for (let frame = 0; frame < 720; frame++) {
      if (frame === offset) burst('right');
      sim.step(physics.fixedStepSeconds);
      for (const p of sim.pieces.values()) {
        const { x, y, z } = p.body.translation();
        if (Math.abs(x) < table.width / 2 && z < shelfZ - 0.01 && y < shelfY + ball.radius + 0.03) {
          throw new Error(p.id + ' reached the rear cover on frame ' + frame);
        }
      }
    }
    expect(sim.totalSpawned).toBeGreaterThan(ball.initialCount + 100);
    expect(sim.recovered).toBe(0);
  } finally { sim.dispose(); }
});
