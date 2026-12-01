import { indexAtWheelAngle } from './miniGameDraw';

export const JP_TYPES = [
  { id: 'ember', label: '余烬 JP', machine: '余烬轮盘', towerShape: 'pyramid', towerPayout: 1200 },
  { id: 'star', label: '星轨 JP', machine: '星轨轮盘', towerShape: 'cylinder', towerPayout: 1500 },
] as const;

export type JpType = (typeof JP_TYPES)[number];
export type JpId = JpType['id'];

export const WHEEL_POCKETS = [100, 200, 300, 100, 'JP', 200, 300, 100] as const;

export function jpTypeAtWheelAngle(angle: number): JpType {
  return JP_TYPES[indexAtWheelAngle(angle, JP_TYPES.length)]!;
}
