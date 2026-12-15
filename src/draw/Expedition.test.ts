import { expect, it, vi } from 'vitest';
import { beginTrip, explorationAt, DOUBLE_CHANCE, expeditionSample, GOLD_SHARE, RelicVault, tripCells, type Trip } from './Expedition';

it('samples seven bridges for equal spans on each pass, including both turnarounds', () => {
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

it.each([['bridge', 32928, 480], ['resonance', 49152, 510]] as const)(
  'enumerates every weighted %s route, including the single 600-ball path', (game, denominator, bigWins) => {
    const results: number[] = [];
    function visit(trip: Trip, weight: number) {
      const count = tripCells(trip).length;
      // Divide the last turn into twelfths of each cell so both gold edges
      // land on subdivision boundaries. Earlier exits keep their entire weight.
      const divisions = trip.round === 3 ? 2 / GOLD_SHARE : 1;
      for (let i = 0; i < count * divisions; i++) {
        const position = (i + 0.5) / divisions - (game === 'resonance' ? 0.5 : 0);
        const hit = expeditionSample(trip, position * Math.PI / count);
        const share = weight / (count * divisions);
        if (hit.next) visit(hit.next, share);
        else results.push(...Array<number>(share).fill(hit.total));
      }
    }
    for (let i = 0; i < 16; i++) visit(beginTrip(game, i / 16), denominator * 2 / 16);
    expect(results.length).toBe(denominator * 2);
    expect(Math.min(...new Set(results))).toBe(3);
    expect(Math.max(...new Set(results))).toBe(600);
    expect(results.filter(n => n < 10).length).toBeGreaterThan(denominator);
    expect(results.filter(n => n >= 200 && n <= 300)).toHaveLength(bigWins * 2);
    expect(results.filter(n => n === 300)).toHaveLength(30);
    expect(results.filter(n => n === 600)).toHaveLength(2);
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
