export const BALL_TOWER_PROGRESS = 150;
export const BALL_TOWER_LEVELS = 4;
export const BALL_TOWER_GOLD_COUNT = 30;
export const CYLINDER_TOWER_LEVELS = 7;
export const CYLINDER_TOWER_GOLD_COUNT = CYLINDER_TOWER_LEVELS * 9;

export type TowerShape = 'pyramid' | 'cylinder';
export type BallTowerReward = { kind: 'regular' | 'jackpot'; shape: TowerShape; payout: number };
export const REGULAR_BALL_TOWER = { kind: 'regular', shape: 'pyramid', payout: 150 } as const;
