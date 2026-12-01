import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it } from 'vitest';

import { WHEEL_POCKETS } from '../draw/JpTypeDraw';
import { JACKPOT_WHEEL, JackpotWheelPhysics } from './JackpotWheelPhysics';

beforeAll(async () => { await RAPIER.init(); });

function draw(seed: number): { slot: number; seconds: number } {
  const wheel = new JackpotWheelPhysics(seed);
  try {
    while (wheel.seconds < JACKPOT_WHEEL.brakeStart) expect(wheel.step()).toBeUndefined();
    const fullSpeed = wheel.speed;
    while (wheel.seconds < JACKPOT_WHEEL.brakeEnd) {
      const slot = wheel.step();
      if (slot === undefined) continue;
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

it('settles through a real aperture around one minute and reproduces a seeded draw', () => {
  const result = draw(0);
  expect(result.seconds).toBeGreaterThan(55);
  expect(result.seconds).toBeLessThan(66);
  expect(draw(0)).toEqual(result);
}, 15_000);

it('physically reaches all reward values on a fixed seed sample', () => {
  const rewards = new Set<number | 'JP'>();
  for (let seed = 0; seed < 12; seed += 1) rewards.add(WHEEL_POCKETS[draw(seed).slot]!);
  expect(rewards).toEqual(new Set([100, 200, 300, 'JP']));
}, 15_000);
