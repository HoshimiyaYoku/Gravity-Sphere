import { expect, it } from 'vitest';

import { STAR_POCKET_AWARDS, StarTowerDraw, redAdvances, jpTypeAtWheelAngle } from './JpTypeDraw';

it('maps default navigation to three equal physical challenges without a query flag', () => {
  expect(jpTypeAtWheelAngle(0.2)).toMatchObject({ id: 'ember' });
  expect(jpTypeAtWheelAngle(2 * Math.PI / 3)).toMatchObject({ id: 'star' });
  expect(jpTypeAtWheelAngle(-2 * Math.PI / 3)).toMatchObject({ id: 'forge' });
  const counts = { ember: 0, star: 0, forge: 0 };
  for (let i = 0; i < 360; i++) counts[jpTypeAtWheelAngle((i + 0.5) * Math.PI / 180).id]++;
  expect(counts).toEqual({ ember: 120, star: 120, forge: 120 });
});

it('gives 6, 6 and 4 qualifying pockets in the three ember stages', () => {
  expect([1, 2, 3].map(round => Array.from({length: 12}, (_, slot) => redAdvances(round, slot)).filter(Boolean).length)).toEqual([6, 6, 4]);
});

it('marks two opposite pockets for collection on the twelve-pocket star wheel', () => {
  expect(STAR_POCKET_AWARDS).toHaveLength(12);
  expect(STAR_POCKET_AWARDS.flatMap((amount, i) => amount === 0 ? [i + 1] : [])).toEqual([3, 9]);
});

it('banks the displayed award, then grows only the hit pocket until the next challenge', () => {
  const draw = new StarTowerDraw();
  expect(draw.land(0).gained).toBe(20);
  expect(draw.land(1).gained).toBe(30);
  expect(draw.land(0).gained).toBe(70);
  expect(draw.balls).toBe(320);
  expect(draw.land(2)).toEqual({ gained: 0, fullTowers: 0 });
  expect(draw.balls).toBe(320);
  expect(draw.pockets.slice(0, 4)).toEqual([120, 80, 0, 20]);
  expect(new StarTowerDraw().pockets).toEqual(STAR_POCKET_AWARDS);
});

it('carries every ball and every upgraded pocket through one or more full-tower releases', () => {
  const draw = new StarTowerDraw();
  let totalWon = draw.balls;
  let released = 0;
  for (let hit = 0; hit < 130; hit++) {
    const { gained, fullTowers } = draw.land(0);
    expect(gained).toBe(20 + 50 * hit);
    totalWon += gained;
    released += fullTowers;
    expect(draw.balls).toBe(totalWon % 3000);
    expect(released * 3000 + draw.balls).toBe(totalWon);
  }
});
