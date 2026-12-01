export const MINI_GAME_BALLS = {
  gate: { label: '闸门球', color: 0x5eafff },
  balance: { label: '配重球', color: 0xff8f50 },
} as const;

export type MiniGameBall = keyof typeof MINI_GAME_BALLS;

export const MINI_DRAW_CHARGE = 8;

/** The two semicircles of the sole collection mouth are measured in the bowl's local coordinates. */
export function miniGameBallAtCrossing(x: number): MiniGameBall {
  return x >= 0 ? 'gate' : 'balance';
}
