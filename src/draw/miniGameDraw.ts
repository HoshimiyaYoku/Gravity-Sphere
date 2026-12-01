export const MINI_GAME_BALLS = {
  wheel: { label: '转盘球', color: 0xbb69ff },
  gate: { label: '闸门球', color: 0x5eafff },
  balance: { label: '配重球', color: 0xff8f50 },
} as const;

export type MiniGameBall = keyof typeof MINI_GAME_BALLS;

export const MINI_DRAW_CHARGE = 8;
export const MINI_DRAW_INTERVAL = 10;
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
  | { kind: 'tower'; color: number; label: string }
  | { kind: 'balls'; amount: number; color: number; label: string };

export const MINI_DRAW_OPTIONS = [
  { kind: 'mini', ball: 'gate', ...MINI_GAME_BALLS.gate },
  { kind: 'balls', amount: 10, color: 0x6fb6a0, label: '10 球' },
  { kind: 'balls', amount: 20, color: 0x94ac68, label: '20 球' },
  { kind: 'mini', ball: 'balance', ...MINI_GAME_BALLS.balance },
  { kind: 'balls', amount: 30, color: 0xdebf58, label: '30 球' },
  { kind: 'tower', color: 0xcc965d, label: '球塔' },
  { kind: 'balls', amount: 3, color: 0xb69dec, label: '3 球' },
] as const satisfies readonly MiniDrawOutcome[];

export const MINI_SECTOR_ANGLE = 2 * Math.PI / MINI_DRAW_OPTIONS.length;
export type MiniDrawOption = (typeof MINI_DRAW_OPTIONS)[number];

/** Measure the physical crossing bearing in the bowl's local coordinates. */
export function indexAtCrossing({ x, z }: Readonly<{ x: number; z: number }>, sectors: number): number {
  const index = Math.floor(Math.atan2(z, x) * sectors / (2 * Math.PI) + 0.5);
  return (index + sectors) % sectors;
}

export function miniDrawIndexAtCrossing(point: Readonly<{ x: number; z: number }>): number {
  return indexAtCrossing(point, MINI_DRAW_OPTIONS.length);
}
