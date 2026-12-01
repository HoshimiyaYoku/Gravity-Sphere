export const BALL_TOWER_PROGRESS = 150;
export const BALL_TOWER_LEVELS = 4;
export const BALL_TOWER_GOLD_COUNT = 30;
export const REGULAR_BALL_TOWER = { kind: 'regular', goldValue: 5 } as const;

export type BallTowerReward = { kind: 'regular' | 'jackpot'; goldValue: number };

export function towerPayout(tower: BallTowerReward): number {
  return BALL_TOWER_GOLD_COUNT * tower.goldValue;
}
