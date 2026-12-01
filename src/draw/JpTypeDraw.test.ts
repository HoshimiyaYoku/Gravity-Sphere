import { expect, it } from 'vitest';

import { jpTypeAtCrossing } from './JpTypeDraw';

it('maps the two physical collection halves to the cabinets and their trial payouts', () => {
  expect(jpTypeAtCrossing(0.2)).toMatchObject({ id: 'ember', payout: 120 });
  expect(jpTypeAtCrossing(-0.2)).toMatchObject({ id: 'star', payout: 160 });
});
