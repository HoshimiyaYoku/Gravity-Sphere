import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it } from 'vitest';
import { beginTide, TIDE, tideLanding, TideMaze } from './TideMaze';

beforeAll(async () => { await RAPIER.init(); });

it('lets a ball traverse the actual pivots and settle inside every labelled channel', () => {
  const observed = new Set<number>();
  for (let seed = 0; seed < 40; seed++) {
    const board = new TideMaze(seed);
    try {
      const start = board.angles.slice();
      while (board.slot === undefined && board.seconds < 45) board.step();
      const slot = board.slot!;
      expect(slot).toBeDefined();
      expect(board.seconds).toBeGreaterThan(1);
      expect(board.angles).not.toEqual(start);
      const { x, y } = board.position;
      expect(y).toBeLessThanOrEqual(TIDE.catchY);
      expect(x).toBeGreaterThan(TIDE.boundaries[slot]! + TIDE.radius);
      expect(x).toBeLessThan(TIDE.boundaries[slot + 1]! - TIDE.radius);
      observed.add(slot);
      const stopped = board.seconds;
      expect(board.step()).toBe(slot);
      expect(board.seconds).toBe(stopped);
    } finally { board.dispose(); }
  }
  expect(observed.size).toBe(7);
});

it('gives only the centre chute another ball and doubles the combined bank once', () => {
  for (const roll of [0, 1 / 16]) {
    const start = beginTide(roll);
    const m = roll === 0 ? 2 : 1;
    for (const i of [0, 1, 2, 4, 5, 6]) {
      const landing = tideLanding(start, i);
      expect(landing.total).toBe(TIDE.payouts[1][i]! * m);
      expect(landing.next).toBeUndefined();
    }
    const second = tideLanding(start, 3).next!;
    expect(second).toEqual({ round: 2, multiplier: m, bank: 25 });
    expect(tideLanding(second, 0).total).toBe(33 * m);
    const third = tideLanding(second, 3).next!;
    expect(third).toEqual({ round: 3, multiplier: m, bank: 75 });
    expect(tideLanding(third, 3)).toEqual({ value: 225, total: 300 * m, next: undefined });
    expect(() => tideLanding(start, -1)).toThrow(RangeError);
  }
});
