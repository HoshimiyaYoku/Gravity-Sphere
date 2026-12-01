export const MINI_GAME_BALLS = {
  gate: { label: '闸门球', color: 0x5eafff },
  balance: { label: '配重球', color: 0xff8f50 },
} as const;

export type MiniGameBall = keyof typeof MINI_GAME_BALLS;

export const MINI_DRAW_CHARGE = 8;
export const MINI_DRAW_INTERVAL = 10;

type MiniDrawOutcome =
  | { kind: 'mini'; ball: MiniGameBall; color: number; label: string }
  | { kind: 'balls' | 'charge'; amount: number; color: number; label: string };

export const MINI_DRAW_OPTIONS = [
  { kind: 'mini', ball: 'gate', ...MINI_GAME_BALLS.gate },
  { kind: 'balls', amount: 10, color: 0x6fb6a0, label: '10 球' },
  { kind: 'balls', amount: 20, color: 0x94ac68, label: '20 球' },
  { kind: 'mini', ball: 'balance', ...MINI_GAME_BALLS.balance },
  { kind: 'balls', amount: 30, color: 0xdebf58, label: '30 球' },
  { kind: 'charge', amount: 3, color: 0xb69dec, label: '蓄能 +3' },
] as const satisfies readonly MiniDrawOutcome[];

export const MINI_SECTOR_ANGLE = 2 * Math.PI / MINI_DRAW_OPTIONS.length;
export type MiniDrawOption = (typeof MINI_DRAW_OPTIONS)[number];

/** Measure the physical crossing bearing in the bowl's local coordinates. */
export function miniDrawIndexAtCrossing({ x, z }: Readonly<{ x: number; z: number }>): number {
  const index = Math.floor(Math.atan2(z, x) / MINI_SECTOR_ANGLE + 0.5);
  return (index + MINI_DRAW_OPTIONS.length) % MINI_DRAW_OPTIONS.length;
}
