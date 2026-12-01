import { expect, it } from 'vitest';
import { CHANCE_DIALS, passesAtCrossing } from './GateChallenge';
import { earnsCharge } from './miniGameDraw';

it.each(['gate', 'admission'] as const)('settles %s from the sector the ball physically crosses', mode => {
  const sectors = CHANCE_DIALS[mode];
  for (const [index, option] of sectors.entries()) {
    for (const offset of [-0.49, 0, 0.49]) {
      const angle = (index + offset) * 2 * Math.PI / sectors.length;
      expect(passesAtCrossing(mode, { x: Math.cos(angle), z: Math.sin(angle) })).toBe(option.pass);
    }
  }
});

it('rolls once per ordinary front exit and never for a side exit or special', () => {
  let rolls = 0;
  const roll = () => { rolls += 1; return 0.19; };
  expect(earnsCharge({ qualified: false, outlet: 'front' }, roll)).toBe(true);
  expect(earnsCharge({ qualified: false, outlet: 'front' }, () => 0.2)).toBe(false);
  for (const outlet of ['left', 'right']) expect(earnsCharge({ qualified: false, outlet }, roll)).toBe(false);
  expect(earnsCharge({ qualified: true, outlet: 'front' }, roll)).toBe(false);
  expect(earnsCharge({ qualified: false, outlet: 'front', miniGame: 'gate' }, roll)).toBe(false);
  expect(rolls).toBe(1);
});
