import { indexAtWheelAngle } from './miniGameDraw';

export const JP_TYPES = [
  { id: 'ember', label: '余烬 JP', machine: '余烬轮盘' },
  { id: 'star', label: '星轨 JP', machine: '星轨轮盘' },
] as const;

export type JpType = (typeof JP_TYPES)[number];
export type JpId = JpType['id'];

export const BLUE_LAYERS = [1, 2, 0, 1, 3, 2, 1, 2, 0, 1, 3, 1] as const;
export const RED_TARGETS = ['单数', '双数', '3 的倍数'] as const;
export const EMBER_STAGE_AWARDS = [200, 200, 300] as const;
export const EMBER_JACKPOT = 1200;

export function redAdvances(round: number, slot: number): boolean {
  const number = slot + 1;
  if (round === 1) return number % 2 === 1;
  if (round === 2) return number % 2 === 0;
  return number % 3 === 0;
}

export function jpTypeAtWheelAngle(angle: number): JpType {
  return JP_TYPES[indexAtWheelAngle(angle, JP_TYPES.length)]!;
}
