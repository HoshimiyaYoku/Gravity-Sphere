export const MINI_GAME_BALLS = {
  wheel: { label: '转盘球', color: 0xbb69ff },
  explore: { label: '探索球', color: 0x5eafff },
  balance: { label: '配重球', color: 0xff8f50 },
} as const;

export type MiniGameBall = keyof typeof MINI_GAME_BALLS;

export const MINI_DRAW_CHARGE = 8;
export const MINI_DRAW_INTERVAL = 4;
export const FRONT_CHARGE_CHANCE = 0.20;
export const SUPPLY_RELIEF_LOSS = 50;

// The 2% relief band is taken from the ordinary 10-ball prize.
export function energyDraw(roll: number, accountNet: number) {
  if (roll < 0.25) return 'wheel';
  if (roll < 0.30) return 'explore';
  if (roll < 0.32) return 'balance';
  if (roll < 0.57) return 3;
  if (roll < 0.77) return 6;
  if (roll < 0.90) return 10;
  if (roll < 0.92) return accountNet <= -SUPPLY_RELIEF_LOSS ? 50 : 10;
  return roll < 0.98 ? 20 : 50;
}

export function earnsCharge(event: { outlet: string; qualified: boolean; miniGame?: MiniGameBall }, roll: () => number): boolean {
  return event.outlet === 'front' && !event.qualified && !event.miniGame && roll() < FRONT_CHARGE_CHANCE;
}

type MiniDrawOutcome =
  | { kind: 'ignite'; amount: 1 | 2; color: number; label: string }
  | { kind: 'mini'; ball: MiniGameBall; color: number; label: string }
  | { kind: 'tower'; amount: number; color: number; label: string }
  | { kind: 'balls'; amount: number; color: number; label: string };

const twenty = { kind: 'balls', amount: 20, color: 0x6fb6a0, label: '20 球' } as const;
const thirty = { kind: 'balls', amount: 30, color: 0x94ac68, label: '30 球' } as const;
const fifty = { kind: 'balls', amount: 50, color: 0xdebf58, label: '50 球' } as const;

const ember = { kind: 'ignite', amount: 1, color: 0xffad60, label: '点火 +1' } as const;
const tower = { kind: 'tower', amount: 50, color: 0xd7b465, label: '塔 +50' } as const;

export const MINI_DRAW_OPTIONS = [
  ember, twenty, thirty, { kind: 'mini', ball: 'explore', ...MINI_GAME_BALLS.explore },
  fifty, ember, twenty, tower,
  thirty, ember, { kind: 'balls', amount: 100, color: 0xffda74, label: '100 球' }, twenty,
  { kind: 'ignite', amount: 2, color: 0xff825b, label: '点火 +2' }, thirty, fifty,
  { kind: 'mini', ball: 'balance', ...MINI_GAME_BALLS.balance },
  ember, twenty, { kind: 'tower', amount: 100, color: 0xe5a154, label: '塔 +100' }, thirty,
  fifty, ember, tower, twenty,
] as const satisfies readonly MiniDrawOutcome[];

export const BALANCE_DRAW_OPTIONS = [
  { kind: 'balls', amount: 30, color: 0x6fb6a0, label: '30 球' },
  { kind: 'tower', amount: 75, color: 0xcc965d, label: '塔 +75' },
  { kind: 'balls', amount: 60, color: 0x6fb6a0, label: '60 球' },
  { kind: 'tower', amount: 100, color: 0xcc965d, label: '塔 +100' },
  { kind: 'balls', amount: 45, color: 0x6fb6a0, label: '45 球' },
  { kind: 'tower', amount: 50, color: 0xcc965d, label: '塔 +50' },
] as const satisfies readonly MiniDrawOutcome[];

export const MINI_SECTOR_ANGLE = 2 * Math.PI / MINI_DRAW_OPTIONS.length;
export type MiniDrawOption = (typeof MINI_DRAW_OPTIONS | typeof BALANCE_DRAW_OPTIONS)[number];

/** The pointer sits above the center of sector zero at a wheel angle of zero. */
export function indexAtWheelAngle(angle: number, sectors: number): number {
  const index = Math.floor(angle * sectors / (2 * Math.PI) + 0.5);
  return ((index % sectors) + sectors) % sectors;
}

export function miniDrawIndexAtWheelAngle(angle: number): number {
  return indexAtWheelAngle(angle, MINI_DRAW_OPTIONS.length);
}
