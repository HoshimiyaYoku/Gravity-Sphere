export const MINI_GAME_BALLS = {
  wheel: { label: '转盘球', color: 0xbb69ff },
  gate: { label: '火种球', color: 0x5eafff },
  balance: { label: '配重球', color: 0xff8f50 },
} as const;

export type MiniGameBall = keyof typeof MINI_GAME_BALLS;

export const MINI_DRAW_CHARGE = 8;
export const MINI_DRAW_INTERVAL = 4;
export const FRONT_CHARGE_CHANCE = 0.20;
export const SUPPLY_RELIEF_LOSS = 50;

/** One roll per full core. Relief upgrades the top 2% of rolls from 10 to 50 balls. */
export function energyDraw(roll: number, accountNet: number): 'wheel' | 3 | 6 | 10 | 50 {
  if (roll < 0.60) return 'wheel';
  if (roll < 0.85) return 3;
  if (roll < 0.95) return 6;
  if (accountNet <= -SUPPLY_RELIEF_LOSS && roll >= 0.98) return 50;
  return 10;
}

export function earnsCharge(event: { outlet: string; qualified: boolean; miniGame?: MiniGameBall }, roll: () => number): boolean {
  return event.outlet === 'front' && !event.qualified && !event.miniGame && roll() < FRONT_CHARGE_CHANCE;
}

type MiniDrawOutcome =
  | { kind: 'mini'; ball: MiniGameBall; color: number; label: string }
  | { kind: 'tower'; amount: number; color: number; label: string }
  | { kind: 'balls'; amount: number; color: number; label: string };

const twenty = { kind: 'balls', amount: 20, color: 0x6fb6a0, label: '20 球' } as const;
const thirty = { kind: 'balls', amount: 30, color: 0x94ac68, label: '30 球' } as const;
const fifty = { kind: 'balls', amount: 50, color: 0xdebf58, label: '50 球' } as const;

export const MINI_DRAW_OPTIONS = [
  { kind: 'mini', ball: 'gate', ...MINI_GAME_BALLS.gate },
  twenty,
  thirty,
  { kind: 'mini', ball: 'balance', ...MINI_GAME_BALLS.balance },
  twenty,
  { kind: 'tower', amount: 50, color: 0xcc965d, label: '塔 +50' },
  thirty,
  twenty,
  { kind: 'mini', ball: 'gate', ...MINI_GAME_BALLS.gate },
  fifty,
  twenty,
  thirty,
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
