import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it } from 'vitest';

import { WHEEL_POCKETS } from '../draw/JpTypeDraw';
import { JACKPOT_WHEEL, JackpotWheelPhysics } from './JackpotWheelPhysics';

beforeAll(async () => { await RAPIER.init(); });

function draw(seed: number): { slot: number; seconds: number } {
  const wheel = new JackpotWheelPhysics(seed);
  try {
    const fullSpeed = wheel.speed;
    while (wheel.seconds < wheel.brakeEnd + 18) {
      const slot = wheel.step();
      if (slot === undefined) continue;
      expect(wheel.braking).toBe(true);
      expect(wheel.speed).toBeLessThan(fullSpeed);
      expect(wheel.ballPosition.y + JACKPOT_WHEEL.ballRadius).toBeLessThan(JACKPOT_WHEEL.shutterY);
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

it('spreads real landing times while reaching all reward values', () => {
  const seeds = [...Array.from({ length: 20 }, (_, seed) => seed), 64];
  const results = seeds.map(draw);
  const rewards = new Set(results.map(({ slot }) => WHEEL_POCKETS[slot]!));
  const times = results.map(({ seconds }) => seconds);
  expect(Math.min(...times)).toBeLessThan(48);
  expect(Math.max(...times)).toBeGreaterThan(70);
  expect(rewards).toEqual(new Set([100, 200, 300, 'JP']));
}, 25_000);
