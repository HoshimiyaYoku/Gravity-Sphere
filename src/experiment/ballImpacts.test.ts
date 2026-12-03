import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it, vi } from 'vitest';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { TableSimulation } from './TableSimulation';

const dt = EXPERIMENT_CONFIG.physics.fixedStepSeconds;
beforeAll(async () => { await RAPIER.init(); });

function collide(sim: TableSimulation, speed: number): void {
  for (const [index, piece] of [...sim.pieces.values()].entries()) {
    const sign = index ? 1 : -1;
    piece.body.setTranslation({ x: sign * 0.16, y: 5, z: 0 }, true);
    piece.body.setLinvel({ x: -sign * speed, y: 0, z: 0 }, true);
  }
  for (let i = 0; i < 30; ++i) sim.step(dt);
}

it('sounds a real sphere impact once, ignores a gentle touch, and stops listening when muted', () => {
  const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
  const impacts = vi.fn();
  try {
    sim.world.gravity = { x: 0, y: 0, z: 0 };
    sim.setBallImpactListener(impacts);
    sim.enqueue(1, 'sphere', 'left');
    sim.enqueue(1, 'sphere', 'right');
    sim.step(dt);
    expect(sim.pieces.size).toBe(2);
    collide(sim, 0.08);
    expect(impacts).not.toHaveBeenCalled();
    for (const [index, piece] of [...sim.pieces.values()].entries()) {
      piece.body.setTranslation({ x: index ? 1 : -1, y: 5, z: 0 }, true);
    }
    sim.step(dt);
    collide(sim, 1.2);
    expect(impacts).toHaveBeenCalledTimes(1);
    sim.setBallImpactListener(undefined);
    for (const { collider } of sim.pieces.values()) expect(collider.activeEvents()).toBe(RAPIER.ActiveEvents.NONE);
    collide(sim, 2);
    expect(impacts).toHaveBeenCalledTimes(1);
  } finally { sim.dispose(); }
});

it('ignores steel rails and table impacts, and skips contact subscriptions on the stress table', () => {
  const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
  const impacts = vi.fn();
  try {
    sim.enqueue(1, 'sphere');
    sim.step(dt);
    sim.setBallImpactListener(impacts);
    for (let i = 0; i < 180; ++i) sim.step(dt);
    expect(impacts).not.toHaveBeenCalled();
    sim.startStressFeed('sphere');
    sim.setBallImpactListener(impacts);
    sim.step(dt);
    expect(sim.pieces.size).toBeGreaterThan(1);
    for (const { collider } of sim.pieces.values()) expect(collider.activeEvents()).toBe(RAPIER.ActiveEvents.NONE);
  } finally { sim.dispose(); }
});

it('spaces the impact cues out when an entire stocked table starts moving', () => {
  const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', true);
  const strikes: number[] = [];
  try {
    sim.setBallImpactListener(() => strikes.push(sim.seconds));
    sim.running = true;
    sim.enqueue(24, 'sphere', 'left');
    sim.enqueue(24, 'sphere', 'right');
    for (let i = 0; i < 720; ++i) sim.step(dt);
    expect(strikes.length).toBeGreaterThan(1);
    for (let i = 1; i < strikes.length; ++i) expect(strikes[i]! - strikes[i - 1]!).toBeGreaterThanOrEqual(0.15 - 1e-8);
  } finally { sim.dispose(); }
});
