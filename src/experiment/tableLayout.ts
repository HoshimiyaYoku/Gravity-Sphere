import { EXPERIMENT_CONFIG } from '../config/experiment';

export type Triple = readonly [number, number, number];
export type Outlet = 'front' | 'left' | 'right';
export type TableMaterial = 'upper' | 'middle' | 'lower' | 'rail' | 'chute';

export interface TableBox {
  size: Triple;
  center: Triple;
}

const { table } = EXPERIMENT_CONFIG;
const halfWidth = table.width / 2;
const railThickness = 0.16;
const railHeight = 1.04;
const pusherClearance = 0.012;
const frontRetainerWidth = 1.3;
const openingLength = table.sideOpening.frontZ - table.sideOpening.rearZ;
const openingCenter = (table.sideOpening.frontZ + table.sideOpening.rearZ) / 2;

export const STAGES = [table.upper, table.middle, table.lower] as const;

const pusherWidth = table.width - 0.08;
export const PUSHER_BOX: TableBox = { size: [pusherWidth, pusherWidth / 10, pusherWidth / 2], center: [0, 0, 0] };

export function pusherStroke(stageIndex: number): { restZ: number; reachZ: number } {
  const { rearZ, frontZ, stroke } = STAGES[stageIndex]!;
  const reachZ = (rearZ + frontZ) / 2 - PUSHER_BOX.size[2] / 2;
  return { restZ: reachZ - stroke, reachZ };
}

export function pusherTopY(stageIndex: number): number {
  return STAGES[stageIndex]!.topY + pusherClearance + PUSHER_BOX.size[1];
}

function backingRearZ(stageIndex: number): number {
  return pusherStroke(stageIndex).restZ - PUSHER_BOX.size[2] / 2 - pusherClearance;
}

function boxAcrossZ(width: number, bottom: number, top: number, rearZ: number, frontZ: number, x = 0): TableBox {
  return {
    size: [width, top - bottom, frontZ - rearZ],
    center: [x, (top + bottom) / 2, (frontZ + rearZ) / 2],
  };
}

const sideRails = [
  [backingRearZ(0), table.upper.frontZ, table.upper.topY + railHeight],
  [table.upper.frontZ, table.middle.frontZ, table.middle.topY + railHeight],
  [table.middle.frontZ, table.sideOpening.rearZ, table.lower.topY + railHeight],
  [table.sideOpening.frontZ, table.lower.frontZ, table.lower.topY + railHeight],
] as const;

export const TABLE_BOXES: ReadonlyArray<{ box: TableBox; material: TableMaterial }> = [
  ...(['upper', 'middle', 'lower'] as const).map((material, index) => {
    const deck = table[material];
    // Extend each fixed deck under the slab's entire sweep. Lower slabs retract beneath the deck above.
    return { box: boxAcrossZ(table.width, deck.topY - deck.thickness, deck.topY, backingRearZ(index), deck.frontZ), material };
  }),
  { box: boxAcrossZ(table.width + railThickness * 2, -0.22, table.upper.topY + railHeight,
    backingRearZ(0) - railThickness, backingRearZ(0)), material: 'rail' },
  // Close the upper retreat pocket while leaving the slab and its feed area free to travel.
  { box: boxAcrossZ(table.width, pusherTopY(0) + 0.025, table.upper.topY + railHeight,
    backingRearZ(0), table.upper.rearZ), material: 'rail' },
  ...[-1, 1].flatMap((side) => sideRails.map(([rear, front, top]) => ({
    box: boxAcrossZ(railThickness, -0.22, top, rear, front, side * (halfWidth + railThickness / 2)),
    material: 'rail' as const,
  }))),
  ...[-1, 1].map((side) => ({
    box: boxAcrossZ(frontRetainerWidth, -0.15, 0.48, table.lower.frontZ - 0.015, table.lower.frontZ + 0.145,
      side * (halfWidth - frontRetainerWidth / 2)),
    material: 'rail' as const,
  })),
  { box: boxAcrossZ(table.width, -0.99, -0.87, table.lower.frontZ, table.lower.frontZ + 1.12), material: 'chute' },
  ...[-1, 1].map((side) => ({
    box: boxAcrossZ(1.06, -0.99, -0.87, table.sideOpening.rearZ, table.sideOpening.frontZ, side * (halfWidth + 0.49)),
    material: 'chute' as const,
  })),
];

// Sensor tops are below the table, beyond the lip. Only actual overlaps are counted.
export const OUTLETS: ReadonlyArray<{ outlet: Outlet; box: TableBox }> = [
  { outlet: 'front', box: boxAcrossZ(table.width + 0.2, -0.81, -0.19, table.lower.frontZ, table.lower.frontZ + 1.6) },
  ...([-1, 1] as const).map((side): { outlet: Outlet; box: TableBox } => ({
    outlet: side < 0 ? 'left' : 'right',
    box: { size: [1.55, 0.62, openingLength], center: [side * (halfWidth + 0.775), -0.5, openingCenter] },
  })),
];

