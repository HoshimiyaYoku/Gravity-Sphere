import { indexAtWheelAngle } from './miniGameDraw';

const gateWin = { label: '点火', color: 0x70c5a6, pass: true };
const gateMiss = { label: '冷却', color: 0x8496a2, pass: false };
const advance = { label: '晋级', color: 0xe2bc65, pass: true };
const returnBalls = { label: '12 球', color: 0x8391b6, pass: false };

export const CHANCE_DIALS = {
  gate: [gateWin, gateMiss, gateMiss, gateWin, gateWin, gateMiss, gateWin, gateMiss, gateMiss, gateWin, gateWin, gateMiss],
  admission: [advance, returnBalls, advance, returnBalls],
} as const;

export type ChanceMode = keyof typeof CHANCE_DIALS;

export function passesAtWheelAngle(mode: ChanceMode, angle: number): boolean {
  const sectors = CHANCE_DIALS[mode];
  return sectors[indexAtWheelAngle(angle, sectors.length)]!.pass;
}
