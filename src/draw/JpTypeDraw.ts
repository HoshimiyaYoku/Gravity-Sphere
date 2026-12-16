import { JP_BASE } from '../config/jackpot';
import { indexAtWheelAngle } from './miniGameDraw';
import { STAR_TOWER_RELEASE_BALLS } from '../config/ballTower';

const WHEEL_TYPES = [
  { id: 'ember', label: '余烬 JP', machine: '余烬轮盘' },
  { id: 'star', label: '星轨 JP', machine: '星轨轮盘' },
] as const;

export type JpType = (typeof WHEEL_TYPES)[number];
export const FORGE_DESTINATION = { id: 'forge', label: '星炉 JP', machine: '九槽星炉' } as const;
export const THREE_JP = [...WHEEL_TYPES, FORGE_DESTINATION] as const;
export type Destination = (typeof THREE_JP)[number];
// One immutable navigation table per page for the artwork and the stop sensor.
export const JP_TYPES: readonly Destination[] = typeof location !== 'undefined' && new URLSearchParams(location.search).get('jp') === '3'
  ? THREE_JP : WHEEL_TYPES;
export type JpId = JpType['id'];

export const STAR_POCKET_AWARDS = [20, 30, 0, 20, 50, 30, 20, 30, 0, 20, 50, 20] as const;
export const STAR_POCKET_INCREMENT = 50;

export class StarTowerDraw {
  constructor(public balls: number = JP_BASE.star) {}
  readonly pockets: number[] = [...STAR_POCKET_AWARDS];

  land(slot: number) {
    const gained = this.pockets[slot]!;
    if (gained) this.pockets[slot] = gained + STAR_POCKET_INCREMENT;
    this.balls += gained;
    const fullTowers = Math.floor(this.balls / STAR_TOWER_RELEASE_BALLS);
    this.balls %= STAR_TOWER_RELEASE_BALLS;
    return { gained, fullTowers };
  }
}
export const RED_TARGETS = ['单数', '双数', '3 的倍数'] as const;
export const EMBER_STAGE_AWARDS = [200, 200, 300] as const;
export const EMBER_JACKPOT = JP_BASE.ember;

export function redAdvances(round: number, slot: number): boolean {
  const number = slot + 1;
  if (round === 1) return number % 2 === 1;
  if (round === 2) return number % 2 === 0;
  return number % 3 === 0;
}

export function jpTypeAtWheelAngle(angle: number, destinations = JP_TYPES): Destination {
  return destinations[indexAtWheelAngle(angle, destinations.length)]!;
}
