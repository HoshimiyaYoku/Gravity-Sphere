import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it } from 'vitest';
import { FALLS, Waterfall, beginWaterfall, waterfallScore } from './Waterfall';

beforeAll(async () => { await RAPIER.init(); });

it('waits for all five physical drops and for the gold slot before multiplying', () => {
  const blueSlots = [0, 1, 2, 3, 4];
  expect(waterfallScore({ bonus: 1, blueSlots })).toEqual({ base: 17, total: undefined, factor: undefined });
  expect(waterfallScore({ bonus: 1, blueSlots: [3], goldSlot: 3 }).total).toBeUndefined();
  for (const roll of [0, 1 / 16]) {
    const start = beginWaterfall(roll);
    const bonus = roll === 0 ? 2 : 1;
    expect(waterfallScore({ ...start, blueSlots, goldSlot: 3 }).total).toBe(170 * bonus);
    expect(waterfallScore({ ...start, blueSlots: [3, 3, 3, 3, 3], goldSlot: 3 }).total).toBe(300 * bonus);
    expect(waterfallScore({ ...start, blueSlots: [0, 0, 0, 0, 0], goldSlot: 0 }).total).toBe(5 * bonus);
  }
});

it('runs a shared multiball board, retires each ball once and reaches all seven channels', () => {
  const blue = new Set<number>();
  const gold = new Set<number>();
  for (let seed = 0; seed < 32; seed++) {
    const board = new Waterfall(seed, beginWaterfall(0.5));
    try {
      let peak = 0;
      let fullAt = 0;
      let switchedAt = 0;
      let goldAt = 0;
      while (!board.finished && board.seconds < FALLS.retryAfter) {
        board.step();
        const count = board.state.blueSlots.length;
        peak = Math.max(peak, board.released - count);
        if (count === 5 && !fullAt) fullAt = board.seconds;
        if (board.gold && !switchedAt) switchedAt = board.seconds;
        if (board.released === 6 && !goldAt) goldAt = board.seconds;
      }
      expect(board.finished).toBe(true);
      expect(peak).toBeGreaterThan(1);
      expect(fullAt).toBeGreaterThan(0);
      expect(switchedAt - fullAt).toBeGreaterThanOrEqual(FALLS.switchDelay - 1e-6);
      expect(goldAt - switchedAt).toBeGreaterThanOrEqual(FALLS.goldDelay - FALLS.step);
      expect(board.state.blueSlots).toHaveLength(5);
      expect(board.released).toBe(6);
      expect(board.landings.size).toBe(6);
      for (const [id, hit] of board.landings) {
        expect(hit.y).toBeLessThanOrEqual(FALLS.catchY);
        expect(hit.x).toBeGreaterThan(FALLS.boundaries[hit.slot]!);
        expect(hit.x).toBeLessThan(FALLS.boundaries[hit.slot + 1]!);
        if (id === 5) expect(hit.slot).toBe(board.state.goldSlot);
      }
      for (let i = 0; i < 6; i++) expect(board.position(i)).toBeUndefined();
      board.state.blueSlots.forEach(slot => blue.add(slot));
      gold.add(board.state.goldSlot!);
      const final = board.state;
      board.step();
      expect(board.state).toBe(final);
    } finally { board.dispose(); }
  }
  expect(blue.size).toBe(7);
  expect(gold.size).toBe(7);
});

it('keeps already settled drops and the opening bonus when only the gold ball needs a retry', () => {
  const prior = { bonus: 2, blueSlots: [1, 2, 5, 6, 3] } as const;
  const board = new Waterfall(0, prior);
  try {
    while (!board.finished && board.seconds < FALLS.retryAfter) board.step();
    expect(board.finished).toBe(true);
    expect(board.state.blueSlots).toEqual(prior.blueSlots);
    expect(board.state.bonus).toBe(2);
  } finally { board.dispose(); }
});
