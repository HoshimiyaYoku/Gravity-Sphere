export const MAX_TOWER_LEVELS = 12;
export type BallTowerReward = { kind: 'regular' | 'jackpot'; shape: 'cylinder'; payout: number; levels?: number };
export const REGULAR_BALL_TOWER = { kind: 'regular', shape: 'cylinder', payout: 150, levels: 3 } as const;

export function towerLevels(reward: BallTowerReward): number {
  return Math.min(MAX_TOWER_LEVELS, Math.max(3, Math.round(reward.levels ?? 7)));
}
