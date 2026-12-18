import type { PrizeBand } from './SessionRhythm';

export const MINI_GAME_BALLS = {
  wheel: { label: '转盘球', color: 0xbb69ff },
  explore: { label: '探索球', color: 0x5eafff },
  balance: { label: '配重球', color: 0xff8f50 },
} as const;

export type MiniGameBall = keyof typeof MINI_GAME_BALLS;

export const MINI_DRAW_CHARGE = 8;
export const MINI_DRAW_INTERVAL = 4;
export const FRONT_CHARGE_CHANCE = 0.20;
// Trial: +6 orange shares taken only from the smallest supply. No change to purple or exploration.
// Integer shares in the order shown in the supply guide. One roll at full charge.
const supplies = ['wheel', 'explore', 'balance', 3, 6, 10, 20, 50] as const;
const shares = {
  low:  [20, 4, 8, 25, 20, 15, 6, 2],
  base: [25, 5, 8, 19, 20, 15, 6, 2],
  high: [33, 8, 8, 8, 18, 15, 6, 4],
} as const;

export function energyDraw(roll: number, band: PrizeBand) {
  let threshold = 0;
  for (const [i, share] of shares[band].entries()) {
    threshold += share;
    if (roll < threshold / 100) return supplies[i]!;
  }
  throw new RangeError('Supply roll outside [0, 1)');
}

export function earnsCharge(event: { outlet: string; qualified: boolean; miniGame?: MiniGameBall }, roll: () => number): boolean {
  return event.outlet === 'front' && !event.qualified && !event.miniGame && roll() < FRONT_CHARGE_CHANCE;
}

type MiniDrawOutcome =
  | { kind: 'ignite'; amount: 1 | 2; color: number; label: string }
  | { kind: 'mini'; ball: MiniGameBall; color: number; label: string }
  | { kind: 'tower'; amount: number; color: number; label: string }
  | { kind: 'balls'; amount: number; color: number; label: string };

const twenty = { kind: 'balls', amount: 20, color: 0x6fb6a0, label: '20 球' } as const;
const thirty = { kind: 'balls', amount: 30, color: 0x94ac68, label: '30 球' } as const;
const fifty = { kind: 'balls', amount: 50, color: 0xdebf58, label: '50 球' } as const;

const ember = { kind: 'ignite', amount: 1, color: 0xffad60, label: '点火 +1' } as const;
const tower = { kind: 'tower', amount: 50, color: 0xd7b465, label: '塔 +50' } as const;

export const MINI_DRAW_OPTIONS = [
  ember, twenty, thirty, { kind: 'mini', ball: 'explore', ...MINI_GAME_BALLS.explore },
  fifty, ember, twenty, tower,
  thirty, ember, { kind: 'balls', amount: 100, color: 0xffda74, label: '100 球' }, twenty,
  { kind: 'ignite', amount: 2, color: 0xff825b, label: '点火 +2' }, thirty, fifty,
  { kind: 'mini', ball: 'balance', ...MINI_GAME_BALLS.balance },
  ember, twenty, { kind: 'tower', amount: 100, color: 0xe5a154, label: '塔 +100' }, thirty,
  fifty, ember, tower, twenty,
] as const satisfies readonly MiniDrawOutcome[];

export const MINI_BOARDS = {
  low: MINI_DRAW_OPTIONS.map((option, i) => [5, 9, 21].includes(i) ? twenty : option),
  base: MINI_DRAW_OPTIONS,
  high: MINI_DRAW_OPTIONS.map((option, i) => [1, 11, 17].includes(i) ? ember : option),
} as const;

const waterfall = { kind: 'mechanism', game: 'waterfall', color: 0x408db4, label: '星泉瀑布' } as const;
const maze = { kind: 'mechanism', game: 'maze', color: 0x479f91, label: '潮汐迷宫' } as const;
export type Mechanism = typeof waterfall | typeof maze;
export const BALANCE_DRAW_OPTIONS = [
  waterfall, maze,
  { kind: 'balls', amount: 60, color: 0x9a76bd, label: '60 球' },
  waterfall, maze,
  { kind: 'tower', amount: 100, color: 0xcc965d, label: '塔 +100' },
] as const satisfies readonly (MiniDrawOutcome | Mechanism)[];

// Each row uses eight distinct cells of the original pool. All 24 occur once per full circuit.
export const PURPLE_NAMES = ['点火盘','筑塔盘','探险盘'] as const;
const groups = [
  [0,1,5,2,12,4,9,6],
  [7,8,16,11,18,13,22,14],
  [3,17,15,19,21,20,10,23],
] as const;
const split = (band: PrizeBand) => groups.map(row => row.map(i=>MINI_BOARDS[band][i]!));
export const PURPLE_DIALS = {low:split('low'),base:split('base'),high:split('high')};
export const PURPLE_SLOTS = groups[0].length;
export const MINI_SECTOR_ANGLE = 2 * Math.PI / PURPLE_SLOTS;
export function purpleFaces(start:number,count:number) {
  return Array.from({length:count},(_,i)=>(start+i)%groups.length);
}
export type MiniDrawOption = Exclude<(typeof MINI_DRAW_OPTIONS | typeof BALANCE_DRAW_OPTIONS)[number], Mechanism>;

/** The pointer sits above the center of sector zero at a wheel angle of zero. */
export function indexAtWheelAngle(angle: number, sectors: number): number {
  const index = Math.floor(angle * sectors / (2 * Math.PI) + 0.5);
  return ((index % sectors) + sectors) % sectors;
}

export function miniDrawIndexAtWheelAngle(angle: number): number {
  return indexAtWheelAngle(angle, PURPLE_SLOTS);
}
