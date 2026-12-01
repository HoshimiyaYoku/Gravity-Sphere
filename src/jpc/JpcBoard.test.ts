import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';

import { JpcPhysics, LAUNCH_HEIGHT, STEP_SECONDS, TIMEOUT_STEPS, type JpcResult } from './JpcBoard';
import type { JpId } from '../draw/JpTypeDraw';

beforeAll(async () => { await RAPIER.init(); });

function play(seed: number, aim: number, variant: JpId = 'ember') {
  const board = new JpcPhysics(seed, variant);
  try {
    board.release(aim);
    let result: JpcResult | null = null;
    let steps = 0;
    for (; steps < TIMEOUT_STEPS && !result; steps += 1) result = board.step();
    return { result, position: board.ballPosition(), seconds: steps * STEP_SECONDS };
  } finally {
    board.dispose();
  }
}

describe('physical JPC board', () => {
  it('waits for the released ball to reach a pocket', () => {
    const board = new JpcPhysics(36);
    try {
      expect(board.ballPosition()).toBeNull();
      expect(board.step()).toBeNull();
      expect(board.release(0)).toBe(true);
      expect(board.release(1)).toBe(false);
      expect(board.ballPosition()?.y).toBeCloseTo(LAUNCH_HEIGHT, 3);
      for (let step = 0; step < 20; step += 1) expect(board.step()).toBeNull();
      expect(board.ballPosition()?.y).toBeLessThan(LAUNCH_HEIGHT);
    } finally {
      board.dispose();
    }
  });

  it('moves physical rockers and permits both outcomes on the star board', () => {
    const board = new JpcPhysics(13, 'star');
    try {
      expect(board.release(0.2)).toBe(true);
      for (let step = 0; step < 12; step += 1) board.step();
      expect(Math.abs(board.rockerRotation(0))).toBeGreaterThan(0.05);
    } finally {
      board.dispose();
    }
    const sample = [-0.85, -0.55, -0.25, 0, 0.25, 0.55, 0.85].flatMap((aim) =>
      [13, 36, 72].map((seed) => play(seed, aim, 'star')));
    expect(sample.some(({ result }) => result?.status === 'won')).toBe(true);
    expect(sample.some(({ result }) => result?.status === 'miss')).toBe(true);
    expect(sample.every(({ seconds }) => seconds > 4)).toBe(true);
  });

  it('produces wins and misses through actual sensor overlaps, with seeded replay', () => {
    const sample = [-1, -0.55, 0, 0.55, 1].flatMap((aim) => [13, 36, 72].map((seed) => play(seed, aim)));
    expect(sample.some(({ result }) => result?.status === 'won')).toBe(true);
    expect(sample.some(({ result }) => result?.status === 'miss')).toBe(true);
    expect(sample.every(({ seconds }) => seconds > 4)).toBe(true);
    for (const { result, position } of sample) {
      expect(result).not.toBeNull();
      if (result?.status === 'timeout') continue;
      expect(result?.won).toBe(result?.pocket === 3);
      expect(position?.y).toBeLessThan(0.54);
    }
    expect(play(36, 0.55)).toEqual(play(36, 0.55));
  });
});
