import { CYLINDER_TOWER_LEVELS, type BallTowerReward } from '../config/ballTower';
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
const sideEdgeX = halfWidth - table.sideOpening.inset;
const openingLength = table.sideOpening.frontZ - table.sideOpening.rearZ;
const openingCenter = (table.sideOpening.frontZ + table.sideOpening.rearZ) / 2;

// Flare the inboard edge of each drain hood out to the sidewall at its entrance.
const guideRun = 1.20;
export const SIDE_GUIDES = [-1, 1].map(side => ({
  box: {
    size: [0.065, 0.27, Math.hypot(guideRun, halfWidth - sideEdgeX)],
    center: [side * (halfWidth + sideEdgeX) / 2, table.sideOpening.maxHeight + 0.135,
      table.sideOpening.rearZ - guideRun / 2],
  } satisfies TableBox,
  yaw: -side * Math.atan2(halfWidth - sideEdgeX, guideRun),
}));

export const STAGES = [table.upper, table.middle, table.lower] as const;
export const BALL_TOWER: TableBox = { size: [0.98, 0.66, 0.98], center: [0, table.lower.topY + 0.33, table.lower.rearZ + 0.52] };

export const JP_TOWER_SCALE: Triple = [1.38, 2.12, 1.28];

export function ballTowerLayout(reward: BallTowerReward): TableBox {
  if (reward.shape === 'cylinder') {
    const height = CYLINDER_TOWER_LEVELS * spherePitch + 0.04;
    const diameter = 1.28;
    return { size: [diameter, height, diameter], center: [0, height / 2, table.lower.rearZ + diameter / 2 + 0.06] };
  }
  if (reward.kind === 'regular') return BALL_TOWER;
  const [width, height, depth] = BALL_TOWER.size;
  const size: Triple = [width * JP_TOWER_SCALE[0], height * JP_TOWER_SCALE[1], depth * JP_TOWER_SCALE[2]];
  return { size, center: [0, table.lower.topY + size[1] / 2, table.lower.rearZ + size[2] / 2 + 0.04] };
}

const spherePitch = 2 * EXPERIMENT_CONFIG.ball.radius + 0.014;

export const CYLINDER_TOWER_BALLS: readonly Triple[] = Array.from({ length: CYLINDER_TOWER_LEVELS }, (_, level) =>
  Array.from({ length: 9 }, (_, index): Triple => {
    const angle = (index + (level % 2) * 0.5) * Math.PI / 4;
    const radius = index === 8 ? 0 : 0.43;
    return [Math.cos(angle) * radius, (level - (CYLINDER_TOWER_LEVELS - 1) / 2) * spherePitch, Math.sin(angle) * radius];
  }),
).flat();

export function ballTowerVertices(size = BALL_TOWER.size): Float32Array {
  const [width, height, depth] = size;
  const x = width / 2;
  const y = height / 2;
  const z = depth / 2;
  return new Float32Array([-x, -y, -z, x, -y, -z, x, -y, z, -x, -y, z, 0, y, 0]);
}

export const UPPER_FEED = {
  halfGauge: 0.112,
  radius: 0.033,
} as const;

export const UPPER_RAILS = ['playerLeft', 'playerRight'] as const;
export type UpperFeed = typeof UPPER_RAILS[number];
export type FeedSide = 'left' | 'right';

export function upperRailGeometry(rail: UpperFeed) {
  const direction = rail === 'playerLeft' ? 1 : -1;
  const run = 2.53;
  const drop = 0.94;
  const start: Triple = [-direction * (run + 0.78), 3.48, -3.37];
  return { start, yaw: direction * (Math.PI / 2 - 0.08), speed: 2.36,
    length: Math.hypot(drop, run), tilt: Math.atan2(run, -drop), run, drop };
}

const pusherWidth = table.width - 0.08;
export const PUSHER_BOX: TableBox = { size: [pusherWidth, pusherWidth / 10, pusherWidth / 2], center: [0, 0, 0] };

export function pusherStroke(stageIndex: number) {
  const { rearZ, frontZ } = STAGES[stageIndex]!;
  const halfDepth = PUSHER_BOX.size[2] / 2;
  const parkedZ = rearZ - halfDepth - pusherClearance;
  const reachZ = (rearZ + frontZ) / 2 - halfDepth;
  const restZ = stageIndex === 2 ? (parkedZ + reachZ) / 2 : parkedZ;
  return { restZ, reachZ, parkedZ };
}

export function pusherTopY(stageIndex: number): number {
  return STAGES[stageIndex]!.topY + pusherClearance + PUSHER_BOX.size[1];
}

function backingRearZ(stageIndex: number): number {
  return pusherStroke(stageIndex).parkedZ - PUSHER_BOX.size[2] / 2 - pusherClearance;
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
] as const;

export function createLowerDeckMeshData(): { vertices: Float32Array; indices: Uint32Array } {
  const deck = table.lower;
  const widths = [-halfWidth, -sideEdgeX, sideEdgeX, halfWidth];
  const depths = [backingRearZ(2), table.sideOpening.rearZ, table.sideOpening.frontZ, deck.frontZ];
  const vertices = [deck.topY, deck.topY - deck.thickness].flatMap((y) =>
    depths.flatMap((z) => widths.flatMap((x) => [x, y, z])));
  const bottom = widths.length * depths.length;
  const indices: number[] = [];
  for (let row = 0; row < depths.length - 1; row += 1) {
    for (let column = 0; column < widths.length - 1; column += 1) {
      if (row === 1 && column !== 1) continue;
      const a = row * widths.length + column;
      const b = a + 1;
      const c = a + widths.length;
      const d = c + 1;
      indices.push(a, c, b, b, c, d, a + bottom, b + bottom, c + bottom, b + bottom, d + bottom, c + bottom);
    }
  }
  // Join the outline of the side cutouts and front lip to the bottom face.
  const outline = [0, 1, 2, 3, 7, 6, 10, 11, 15, 14, 13, 12, 8, 9, 5, 4];
  outline.forEach((a, index) => {
    const b = outline[(index + 1) % outline.length]!;
    indices.push(a, b, a + bottom, b, b + bottom, a + bottom);
  });
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}

export const TABLE_BOXES: ReadonlyArray<{ box: TableBox; material: TableMaterial }> = [
  ...(['upper', 'middle'] as const).map((material, index) => {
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
  ...[-1, 1].flatMap((side) => [{
    box: boxAcrossZ(railThickness, table.lower.topY + table.sideOpening.maxHeight,
      table.lower.topY + railHeight, table.sideOpening.rearZ, table.lower.frontZ,
      side * (halfWidth + railThickness / 2)),
    material: 'rail' as const,
  }, {
    // The outer lip keeps the deck full-width on both sides of the drain.
    box: boxAcrossZ(0.13, table.lower.topY - table.lower.thickness, table.lower.topY,
      table.sideOpening.rearZ, table.sideOpening.frontZ, side * (halfWidth - 0.065)),
    material: 'lower' as const,
  }, {
    box: boxAcrossZ(halfWidth - sideEdgeX, table.sideOpening.maxHeight, table.sideOpening.maxHeight + 0.055,
      table.sideOpening.rearZ, table.sideOpening.frontZ, side * (halfWidth + sideEdgeX) / 2),
    material: 'rail' as const,
  }]),
  { box: boxAcrossZ(table.width, -0.99, -0.87, table.lower.frontZ, table.lower.frontZ + 1.12), material: 'chute' },
  ...[-1, 1].map((side) => ({
    box: boxAcrossZ(1.06, -0.99, -0.87, table.sideOpening.rearZ, table.sideOpening.frontZ, side * (sideEdgeX + 0.49)),
    material: 'chute' as const,
  })),
];

// Sensor tops are below the table, beyond the lip. Only actual overlaps are counted.
export const OUTLETS: ReadonlyArray<{ outlet: Outlet; box: TableBox }> = [
  { outlet: 'front', box: boxAcrossZ(table.width + 0.2, -0.81, -0.19, table.lower.frontZ, table.lower.frontZ + 1.6) },
  ...([-1, 1] as const).map((side): { outlet: Outlet; box: TableBox } => ({
    outlet: side < 0 ? 'left' : 'right',
    box: { size: [1.55, 0.62, openingLength], center: [side * (sideEdgeX + 0.775), -0.5, openingCenter] },
  })),
];

