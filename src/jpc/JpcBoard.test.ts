import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';

import { JpcPhysics, type JpcResult } from './JpcBoard';

beforeAll(async () => { await RAPIER.init(); });

function play(seed: number, aim: number) {
  const board = new JpcPhysics(seed);
  try {
    board.release(aim);
    let result: JpcResult | null = null;
    for (let step = 0; step < 960 && !result; step += 1) result = board.step();
    return { result, position: board.ballPosition() };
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
      expect(board.ballPosition()?.y).toBeCloseTo(3.94, 3);
      for (let step = 0; step < 20; step += 1) expect(board.step()).toBeNull();
      expect(board.ballPosition()?.y).toBeLessThan(3.94);
    } finally {
      board.dispose();
    }
  });

  it('produces wins and misses through actual sensor overlaps, with seeded replay', () => {
    const sample = [-1, -0.55, 0, 0.55, 1].flatMap((aim) => [13, 36, 72].map((seed) => play(seed, aim)));
    expect(sample.some(({ result }) => result?.status === 'won')).toBe(true);
    expect(sample.some(({ result }) => result?.status === 'miss')).toBe(true);
    for (const { result, position } of sample) {
      expect(result).not.toBeNull();
      if (result?.status === 'timeout') continue;
      expect(result?.won).toBe(result?.pocket === 3);
      expect(position?.y).toBeLessThan(0.54);
    }
    expect(play(36, 0.55)).toEqual(play(36, 0.55));
  });
});
