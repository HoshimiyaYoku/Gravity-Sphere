import { indexAtWheelAngle } from './miniGameDraw';

export const IGNITION_MISS_BALLS = 50;

const gateWin = { label: '点火', color: 0x70c5a6, pass: true };
const gateMiss = { label: '冷却', color: 0x8496a2, pass: false };

export const CHANCE_DIALS = {
  gate: [gateWin, gateMiss, gateMiss, gateWin, gateWin, gateMiss, gateWin, gateMiss, gateMiss, gateWin, gateWin, gateMiss],
} as const;

export type ChanceMode = keyof typeof CHANCE_DIALS;

export function passesAtWheelAngle(mode: ChanceMode, angle: number): boolean {
  const sectors = CHANCE_DIALS[mode];
  return sectors[indexAtWheelAngle(angle, sectors.length)]!.pass;
}
