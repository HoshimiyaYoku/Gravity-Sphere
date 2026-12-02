import { indexAtWheelAngle } from './miniGameDraw';
import { STAR_TOWER_RELEASE_BALLS } from '../config/ballTower';

export const JP_TYPES = [
  { id: 'ember', label: '余烬 JP', machine: '余烬轮盘' },
  { id: 'star', label: '星轨 JP', machine: '星轨轮盘' },
] as const;

export type JpType = (typeof JP_TYPES)[number];
export type JpId = JpType['id'];

export const STAR_POCKET_AWARDS = [20, 30, 0, 20, 50, 30, 20, 30, 0, 20, 50, 20] as const;
export const STAR_POCKET_INCREMENT = 50;

export class StarTowerDraw {
  balls = 375;
  readonly pockets: number[] = [...STAR_POCKET_AWARDS];

  land(slot: number) {
    const gained = this.pockets[slot]!;
    if (gained === 0) return { gained, fullTowers: 0 };
    this.pockets[slot] = gained + STAR_POCKET_INCREMENT;
    this.balls += gained;
    const fullTowers = Math.floor(this.balls / STAR_TOWER_RELEASE_BALLS);
    this.balls %= STAR_TOWER_RELEASE_BALLS;
    return { gained, fullTowers };
  }
}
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
