import { expect, it, vi } from 'vitest';
import { BRIDGE, expeditionSample, RelicVault } from './Expedition';

it('samples seven bridges for equal spans on each pass, including both turnarounds', () => {
  const passes = Array.from({ length: 14 }, (_, i) => expeditionSample('bridge', (i + 0.5) * Math.PI / 7).amount);
  expect(passes).toEqual([...BRIDGE, ...[...BRIDGE].reverse()]);
  expect(expeditionSample('bridge', Math.PI).index).toBe(6);
  expect(expeditionSample('bridge', 2 * Math.PI).index).toBe(0);
});

it('reads the relative position of counter-rotating stars across the seam', () => {
  const orbit = Array.from({ length: 8 }, (_, i) => expeditionSample('resonance', Math.PI * i / 8).amount);
  expect(orbit).toEqual([50, 30, 20, 10, 10, 10, 20, 30]);
  expect(expeditionSample('resonance', 2 * Math.PI - 0.001).amount).toBe(50);
});

it('holds through another reveal, releases each fixed result once and alternates earned trips', () => {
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
  expect(vault.progress).toBe(1);
  expect(vault.pending).toBe(2);
  expect([vault.take(), vault.take(), vault.take()]).toEqual(['bridge', 'resonance', undefined]);
  vault.add(6);
  vault.tick(0.1, begin, deliver);
  vault.reset();
  for (let i = 0; i < 30; i++) vault.tick(0.1, begin, deliver);
  expect(deliver).toHaveBeenCalledTimes(7);
  expect(vault.opening).toBe(false);
  expect(vault.progress).toBe(0);
});
