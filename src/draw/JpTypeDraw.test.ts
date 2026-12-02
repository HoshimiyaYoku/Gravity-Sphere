import { expect, it } from 'vitest';

import { BLUE_LAYERS, redAdvances, jpTypeAtWheelAngle } from './JpTypeDraw';

it('maps the two screen wheel halves to the cabinets and their trial payouts', () => {
  expect(jpTypeAtWheelAngle(0.2)).toMatchObject({ id: 'ember' });
  expect(jpTypeAtWheelAngle(Math.PI)).toMatchObject({ id: 'star' });
});

it('gives 6, 6 and 4 qualifying pockets in the three ember stages', () => {
  expect([1, 2, 3].map(round => Array.from({length: 12}, (_, slot) => redAdvances(round, slot)).filter(Boolean).length)).toEqual([6, 6, 4]);
});

it('marks two opposite pockets for collection on the twelve-pocket star wheel', () => {
  expect(BLUE_LAYERS).toHaveLength(12);
  expect(BLUE_LAYERS.flatMap((layers, i) => layers === 0 ? [i + 1] : [])).toEqual([3, 9]);
});
