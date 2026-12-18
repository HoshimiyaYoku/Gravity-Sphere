// Prototype values in balls. One paid launch contributes one hundredth to the ember and forge pools.
export const JP_BASE = { ember: 1200, star: 200, forge: 1200 } as const;
export const JP_SHOTS_PER_BALL = 100;
export type JackpotId = keyof typeof JP_BASE;
export interface JackpotEntry {
  amount: number;
  claim(): void;
}
