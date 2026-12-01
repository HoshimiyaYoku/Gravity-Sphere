import { expect, it } from 'vitest';

import { jpTypeAtWheelAngle } from './JpTypeDraw';

it('maps the two screen wheel halves to the cabinets and their trial payouts', () => {
  expect(jpTypeAtWheelAngle(0.2)).toMatchObject({ id: 'ember', towerShape: 'pyramid', towerPayout: 1200 });
  expect(jpTypeAtWheelAngle(Math.PI)).toMatchObject({ id: 'star', towerShape: 'cylinder', towerPayout: 1500 });
});
