import { expect, it } from 'vitest';

import { jpTypeAtCrossing } from './JpTypeDraw';

it('maps the two physical collection halves to the cabinets and their trial payouts', () => {
  expect(jpTypeAtCrossing(0.2)).toMatchObject({ id: 'ember', towerShape: 'pyramid', towerPayout: 1200 });
  expect(jpTypeAtCrossing(-0.2)).toMatchObject({ id: 'star', towerShape: 'cylinder', towerPayout: 1500 });
});
