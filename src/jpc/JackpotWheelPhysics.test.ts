import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it } from 'vitest';

import { JACKPOT_WHEEL, JackpotWheelPhysics } from './JackpotWheelPhysics';

beforeAll(async () => { await RAPIER.init(); });

function draw(seed: number, variant: 'ember' | 'star' = 'ember'): { slot: number; seconds: number } {
  const wheel = new JackpotWheelPhysics(seed, variant);
  try {

    while (wheel.seconds < wheel.brakeEnd + 18) {
      const slot = wheel.step();
      if (slot === undefined) continue;

      expect(wheel.ballPosition.y + JACKPOT_WHEEL.ballRadius).toBeLessThan(0);
      expect(wheel.step()).toBeUndefined();
      return { slot, seconds: wheel.seconds };
    }
    throw new Error(`Seed ${seed} did not fall through an aperture while the wheel slowed`);
  } finally {
    wheel.dispose();
  }
}

it('reproduces the physical landing time and award for the same seed', () => {
  const result = draw(0);
  expect(draw(0)).toEqual(result);
}, 15_000);

it.each(['ember', 'star'] as const)('allows early physical falls and reaches all twelve pockets on %s', variant => {
  const seeds = Array.from({ length: 96 }, (_, seed) => seed);
  const results = seeds.map(seed => draw(seed, variant));
  const rewards = new Set(results.map(({ slot }) => slot));
  const times = results.map(({ seconds }) => seconds);
  times.sort((a, b) => a - b);
  expect(times[47]).toBeGreaterThan(13);
  expect(Math.min(...times)).toBeLessThan(JACKPOT_WHEEL.brakeStartRange[0]);
  expect(Math.max(...times)).toBeGreaterThan(Math.min(...times) + 1);
  expect(rewards).toEqual(new Set(Array.from({length: 12}, (_, slot) => slot)));
}, 25_000);
