import { expect, it, vi } from 'vitest';
import { SessionRhythm } from './SessionRhythm';
import { beginTrip, expeditionAngle, expeditionSample, tripCells } from './Expedition';
import { MINI_BOARDS } from './miniGameDraw';

function shots(session: SessionRhythm, n: number, net: number, prize = false) {
  for (let i = 0; i < n; i++) session.launch(net, prize);
  return session.band;
}

it('uses a fresh opening and holds even after a large recovery until the next boundary', () => {
  const rolls = [0, 0.1, 0.999, 0.99, 0, 0.99];
  const roll = vi.fn(() => rolls.shift()!);
  const session = new SessionRhythm(roll);
  expect(shots(session, 179, -3500)).toBe('base');
  expect(roll).not.toHaveBeenCalled();
  expect(shots(session, 1, -3500)).toBe('low');
  expect(shots(session, 299, -4500)).toBe('low');
  expect(shots(session, 1, -4500)).toBe('high');
  expect(shots(session, 539, 3000)).toBe('high');
  expect(shots(session, 1, 3000)).toBe('base');
  expect(roll).toHaveBeenCalledTimes(6);
  expect(new SessionRhythm(roll).band).toBe('base');
});

it('uses only the last window and avoids boosting a loss while large prizes are outstanding', () => {
  function next(delta: number, prize = false) {
    const rolls = [0, 0.5, 0, 0.4];
    const session = new SessionRhythm(() => rolls.shift()!);
    shots(session, 180, 5500);
    return shots(session, 300, 5500 + delta, prize);
  }
  expect(next(-120)).toBe('high');
  expect(next(-119)).toBe('base');
  expect(next(-120, true)).toBe('base');
  expect(next(150)).toBe('low');
});

it.each([['low', 1, 3], ['base', 3, 6], ['high', 5, 9]] as const)(
  'locks %s openings while preserving the rare top path and all physical timing', (band, nextCount, sparks) => {
    expect(MINI_BOARDS[band]).toHaveLength(24);
    expect(MINI_BOARDS[band].filter(x => x.kind === 'ignite')).toHaveLength(sparks);
    for (const game of ['bridge', 'resonance'] as const) {
      const first = beginTrip(game, 0, band);
      const center = game === 'bridge' ? Math.PI / 2 : 0;
      expect(tripCells(first).filter(x => x.next)).toHaveLength(nextCount);
      const second = expeditionSample(first, center).next!;
      expect(second.band).toBe(band);
      expect(tripCells(second).filter(x => x.next)).toHaveLength(3);
      const third = expeditionSample(second, center).next!;
      expect(expeditionSample(third, center).total).toBe(600);
      const regular = beginTrip(game, 0);
      for (let i = 0; i < 360; i++) {
        const angle = expeditionAngle(game, i * Math.PI / 180);
        const hit = expeditionSample(first, angle);
        const ref = expeditionSample(regular, angle);
        expect([hit.index, hit.value]).toEqual([ref.index, ref.value]);
      }
    }
  });
