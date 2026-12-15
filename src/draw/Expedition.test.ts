import { expect, it, vi } from 'vitest';
import { beginTrip, explorationAt, DOUBLE_CHANCE, expeditionAngle, expeditionSample, GOLD_SHARE, RelicVault, tripCells, type Trip } from './Expedition';

it('samples seven bridges at equal angular intervals on each pass, including both turnarounds', () => {
  const trip = beginTrip('bridge', DOUBLE_CHANCE);
  const passes = Array.from({ length: 14 }, (_, i) => expeditionSample(trip, (i + 0.5) * Math.PI / 7).total);
  const values = [3, 8, 15, 40, 15, 8, 3];
  expect(passes).toEqual([...values, ...[...values].reverse()]);
  expect(expeditionSample(trip, Math.PI).index).toBe(6);
  expect(expeditionSample(trip, 2 * Math.PI).index).toBe(0);
});

it('reads the relative position of counter-rotating stars across the seam', () => {
  const trip = beginTrip('resonance', 0.5);
  const orbit = Array.from({ length: 8 }, (_, i) => expeditionSample(trip, Math.PI * i / 8).total);
  expect(orbit).toEqual([40, 10, 8, 5, 3, 5, 8, 10]);
  expect(expeditionSample(trip, 2 * Math.PI - 0.001).total).toBe(40);
});

it.each(['bridge', 'resonance'] as const)('limits the %s gold line to one sixth of the final center cell', game => {
  const first = beginTrip(game, DOUBLE_CHANCE - 1 / 2 ** 32);
  const center = game === 'bridge' ? Math.PI / 2 : 0;
  const second = expeditionSample(first, center).next!;
  const third = expeditionSample(second, center).next!;
  const half = Math.PI / tripCells(third).length / 12;
  for (const angle of [center, center + Math.PI, center + 2 * Math.PI]) {
    for (const sign of [1, -1]) {
      expect(expeditionSample(first, angle).gold).toBe(false);
      expect(expeditionSample(second, angle).gold).toBe(false);
      expect(expeditionSample(third, angle + sign * half * 0.999).total).toBe(600);
      expect(expeditionSample(third, angle + sign * half * 1.001).value).toBe(125);
    }
  }
});

it.each(['bridge', 'resonance'] as const)('speeds up smoothly through the %s high prizes on both passes', game => {
  const center = game === 'bridge' ? Math.PI / 2 : Math.PI;
  const delta = Math.PI / 180;
  const step = (t: number) => {
    const diff = expeditionAngle(game, t + delta) - expeditionAngle(game, t);
    return Math.atan2(Math.sin(diff), Math.cos(diff)) / delta;
  };
  expect(step(center)).toBeCloseTo(1.35, 2);
  expect(step(center + Math.PI / 2)).toBeCloseTo(0.74, 2);
  for (let i = 0; i < 90; i++) {
    const offset = i * delta;
    const speed = step(center + offset);
    expect(speed).toBeCloseTo(step(center - offset - delta), 9);
    expect(speed).toBeCloseTo(step(center + Math.PI + offset), 9);
    if (i) expect(speed).toBeLessThan(step(center + offset - delta));
  }
});

// Find the time at which each visible edge is crossed during a half turn.
// A uniform starting clock makes these durations the actual draw weights.
function clockAt(game: Trip['game'], edge: number) {
  let lo = 0, hi = Math.PI;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (expeditionAngle(game, mid) < edge) lo = mid;
    else hi = mid;
  }
  return hi / Math.PI;
}

it.each([['bridge', 80297, 26.61, 0.7063], ['resonance', 120294, 21.70, 0.4982]] as const)(
  'weights every %s route by dwell time including the gold line', (game, denominator, mean, bigWinsPercent) => {
    const results = new Map<number, number>();
    const count = tripCells(beginTrip(game, 1)).length;
    // Twelfths cover both edges of the 1/6 gold stripe and the split star cell.
    const divisions = count * 2 / GOLD_SHARE;
    const edges = Array.from({ length: divisions + 1 }, (_, i) => clockAt(game, i * Math.PI / divisions));
    function visit(trip: Trip, weight: number) {
      const cells = tripCells(trip);
      const dwell = cells.map(() => 0);
      const next = new Map<number, { trip: Trip; weight: number }>();
      for (let i = 0; i < divisions; i++) {
        const hit = expeditionSample(trip, (i + 0.5) * Math.PI / divisions);
        const duration = edges[i + 1]! - edges[i]!;
        dwell[hit.index] = dwell[hit.index]! + duration;
        const share = weight * duration;
        if (hit.next) {
          const prior = next.get(hit.value)?.weight ?? 0;
          next.set(hit.value, { trip: hit.next, weight: prior + share });
        } else results.set(hit.total, (results.get(hit.total) ?? 0) + share);
      }
      cells.forEach((cell, i) => cells.forEach((other, j) => {
        if (cell.value > other.value) expect(dwell[i]).toBeLessThan(dwell[j]!);
      }));
      for (const step of next.values()) visit(step.trip, step.weight);
    }
    visit(beginTrip(game, 0), DOUBLE_CHANCE);
    visit(beginTrip(game, 1), 1 - DOUBLE_CHANCE);
    const distribution = [...results];
    expect(distribution.reduce((sum, [, p]) => sum + p, 0)).toBeCloseTo(1, 10);
    expect(Math.min(...results.keys())).toBe(3);
    expect(Math.max(...results.keys())).toBe(600);
    expect(Math.round(1 / results.get(600)!)).toBe(denominator);
    expect(distribution.reduce((sum, [n, p]) => sum + n * p, 0)).toBeCloseTo(mean, 2);
    const big = distribution.filter(([n]) => n >= 200 && n <= 300);
    expect(big.reduce((sum, [, p]) => sum + p, 0) * 100).toBeCloseTo(bigWinsPercent, 4);
  });

it('holds through another reveal, releases each fixed result once without auto-starting trips', () => {
  const vault = new RelicVault();
  const begin = vi.fn(), deliver = vi.fn();
  const rewards = [3, 'wheel', 50, 6, 10, 3, 'wheel'] as const;
  rewards.forEach(r => vault.add(r));
  for (let i = 0; i < 40; i++) vault.tick(0.1, begin, deliver, true);
  expect(begin).not.toHaveBeenCalled();
  for (let i = 0; i < 8; i++) vault.tick(0.1, begin, deliver, i > 0);
  expect(deliver).not.toHaveBeenCalled();
  vault.tick(0.1, begin, deliver);
  expect(deliver.mock.calls).toEqual([[3]]);
  for (let i = 0; i < 200; i++) vault.tick(0.1, begin, deliver);
  expect(begin.mock.calls).toEqual(rewards.map(r => [r]));
  expect(deliver.mock.calls).toEqual(begin.mock.calls);
  vault.add(6);
  vault.tick(0.1, begin, deliver);
  vault.reset();
  for (let i = 0; i < 30; i++) vault.tick(0.1, begin, deliver);
  expect(deliver).toHaveBeenCalledTimes(7);
  expect(vault.opening).toBe(false);
});

it('chooses a fresh exploration from either half of the roll', () => {
  expect([0, 0.499, 0.5, 0.999].map(explorationAt)).toEqual(['bridge', 'bridge', 'resonance', 'resonance']);
});
