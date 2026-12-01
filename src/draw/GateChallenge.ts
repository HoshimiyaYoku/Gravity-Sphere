import { indexAtCrossing } from './miniGameDraw';

const gateWin = { label: '开闸', color: 0x70c5a6, pass: true };
const gateMiss = { label: '6 球', color: 0x8496a2, pass: false };
const advance = { label: '晋级', color: 0xe2bc65, pass: true };
const returnBalls = { label: '12 球', color: 0x8391b6, pass: false };

export const CHANCE_DIALS = {
  gate: [gateWin, gateMiss, gateMiss, gateWin, gateMiss, gateMiss],
  admission: [advance, returnBalls, advance, returnBalls],
} as const;

export type ChanceMode = keyof typeof CHANCE_DIALS;

export function passesAtCrossing(mode: ChanceMode, point: { x: number; z: number }): boolean {
  const sectors = CHANCE_DIALS[mode];
  return sectors[indexAtCrossing(point, sectors.length)]!.pass;
}
