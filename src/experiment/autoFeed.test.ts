import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it } from 'vitest';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { BallAccount } from '../core/BallAccount';
import { TableSimulation } from './TableSimulation';

const dt = EXPERIMENT_CONFIG.physics.fixedStepSeconds;
beforeAll(async () => { await RAPIER.init(); });

it('starts automatic single balls 1.2 seconds apart on unobstructed alternating rails', () => {
  const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
  const reservations: number[] = [];
  try {
    sim.startAutoFeed(() => {
      reservations.push(Math.round(sim.seconds / dt));
      return { count: 1, shape: 'sphere' };
    });
    for (let i = 0; i < 146; i++) sim.step(dt);
    expect(reservations).toEqual([1,73,145]);
    expect(sim.totalSpawned).toBe(3);
  } finally { sim.dispose(); }
});

it('paces the next automatic batch without holding manual balls or rail rewards', () => {
  const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false);
  try {
    sim.autoInterval = 12;
    sim.startAutoFeed(() => ({ count: 1, shape: 'sphere' }));
    sim.step(dt);
    sim.enqueue(1, 'sphere', 'right');
    sim.enqueueRewardBalls(2);
    for (let i = 0; i < 180; i++) sim.step(dt);
    expect(sim.totalSpawned).toBe(4);
    sim.autoInterval = 2;
    sim.step(dt);
    expect(sim.totalSpawned).toBe(5);
    expect(sim.queued).toBe(0);
  } finally { sim.dispose(); }
});

it('alternates paid player batches, reads the new batch size and stops with insufficient funds', () => {
  const account = new BallAccount();
  account.record('spent', account.balance - 3);
  const launches: number[] = [];
  const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false, undefined, false, () => {
    account.launch();
    const latest = [...sim.pieces.values()].at(-1)!;
    launches.push(Math.sign(latest.body.translation().x));
  });
  try {
    let count = 2;
    sim.startAutoFeed(() => account.reserve(count) ? { count, shape: 'sphere' } : undefined);
    for (let i = 0; i < 68; i++) sim.step(dt);
    expect(launches).toEqual([-1, -1]);
    count = 1;
    for (let i = 0; i < 200; i++) sim.step(dt);
    expect(launches).toEqual([-1, -1, 1]);
    expect(sim.autoFeeding).toBe(false);
    expect(account.balance).toBe(0);
    expect(account.queued).toBe(0);
  } finally { sim.dispose(); }
});

it('limits automatic reservations at capacity and cancels only unlaunched automatic balls', () => {
  const account = new BallAccount();
  const sim = new TableSimulation({ ...DEFAULT_TUNING, activeLimit: 1 }, 'sphere', false, undefined, false, () => account.launch());
  try {
    sim.startAutoFeed(() => account.reserve(6) ? { count: 6, shape: 'sphere' } : undefined);
    for (let i = 0; i < 360; i++) sim.step(dt);
    expect([sim.queued, account.queued, account.spent]).toEqual([5, 5, 1]);
    expect(account.reserve(2)).toBe(true);
    sim.enqueue(2, 'sphere', 'right');
    sim.enqueueRewardBalls(3);
    account.queued -= sim.stopAutoFeed();
    expect(sim.stopAutoFeed()).toBe(0);
    expect([sim.queued, sim.rewardQueued, account.queued]).toEqual([5, 3, 2]);
    sim.setTuning('activeLimit', 10);
    for (let i = 0; i < 360; i++) sim.step(dt);
    expect([sim.totalSpawned, account.spent, account.queued]).toEqual([6, 3, 0]);
  } finally { sim.dispose(); }
});
