export const MINI_GAME_BALLS = {
  wheel: { label: '转盘球', color: 0xbb69ff },
  gate: { label: '火种球', color: 0x5eafff },
  balance: { label: '配重球', color: 0xff8f50 },
} as const;

export type MiniGameBall = keyof typeof MINI_GAME_BALLS;

export const MINI_DRAW_CHARGE = 8;
export const MINI_DRAW_INTERVAL = 4;
export const FRONT_CHARGE_CHANCE = 0.20;

export function energyDraw(roll: number): 'wheel' | 3 | 6 {
  if (roll < 0.60) return 'wheel';
  return roll < 0.90 ? 3 : 6;
}

export function earnsCharge(event: { outlet: string; qualified: boolean; miniGame?: MiniGameBall }, roll: () => number): boolean {
  return event.outlet === 'front' && !event.qualified && !event.miniGame && roll() < FRONT_CHARGE_CHANCE;
}

type MiniDrawOutcome =
  | { kind: 'mini'; ball: MiniGameBall; color: number; label: string }
  | { kind: 'tower'; amount: number; color: number; label: string }
  | { kind: 'balls'; amount: number; color: number; label: string };

export const MINI_DRAW_OPTIONS = [
  { kind: 'mini', ball: 'gate', ...MINI_GAME_BALLS.gate },
  { kind: 'balls', amount: 10, color: 0x6fb6a0, label: '10 球' },
  { kind: 'balls', amount: 20, color: 0x94ac68, label: '20 球' },
  { kind: 'mini', ball: 'balance', ...MINI_GAME_BALLS.balance },
  { kind: 'balls', amount: 30, color: 0xdebf58, label: '30 球' },
  { kind: 'tower', amount: 50, color: 0xcc965d, label: '塔 +50' },
  { kind: 'balls', amount: 3, color: 0xb69dec, label: '3 球' },
  { kind: 'balls', amount: 12, color: 0x588e85, label: '12 球' },
  { kind: 'mini', ball: 'gate', ...MINI_GAME_BALLS.gate },
  { kind: 'balls', amount: 15, color: 0xa68c60, label: '15 球' },
  { kind: 'balls', amount: 6, color: 0x6698a0, label: '6 球' },
  { kind: 'balls', amount: 25, color: 0xb89670, label: '25 球' },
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
