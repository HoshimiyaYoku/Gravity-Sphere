export const STAR_TOWER_RELEASE_BALLS = 3000;
export const STAR_BALLS_PER_LEVEL = 125;
export const MAX_TOWER_LEVELS = STAR_TOWER_RELEASE_BALLS / STAR_BALLS_PER_LEVEL;
export type BallTowerReward = { kind: 'regular' | 'jackpot'; shape: 'cylinder'; payout: number; levels?: number };
export const REGULAR_BALL_TOWER = { kind: 'regular', shape: 'cylinder', payout: 150, levels: 3 } as const;

export function towerLevels(reward: BallTowerReward): number {
  const levels = reward.levels ?? Math.ceil(reward.payout / STAR_BALLS_PER_LEVEL);
  return Math.min(MAX_TOWER_LEVELS, Math.max(1, Math.round(levels)));
}
