import { expect, it } from 'vitest';

import { redAdvances, jpTypeAtWheelAngle } from './JpTypeDraw';

it('maps the two screen wheel halves to the cabinets and their trial payouts', () => {
  expect(jpTypeAtWheelAngle(0.2)).toMatchObject({ id: 'ember' });
  expect(jpTypeAtWheelAngle(Math.PI)).toMatchObject({ id: 'star' });
});

it('gives 6, 6 and 4 qualifying pockets in the three ember stages', () => {
  expect([1, 2, 3].map(round => Array.from({length: 12}, (_, slot) => redAdvances(round, slot)).filter(Boolean).length)).toEqual([6, 6, 4]);
});
