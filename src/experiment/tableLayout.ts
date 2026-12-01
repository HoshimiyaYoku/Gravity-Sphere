import { CYLINDER_TOWER_LEVELS, type BallTowerReward } from '../config/ballTower';
import { EXPERIMENT_CONFIG } from '../config/experiment';

export type Triple = readonly [number, number, number];
export type Outlet = 'front' | 'left' | 'right';
export type TableMaterial = 'upper' | 'middle' | 'lower' | 'rail' | 'chute' | 'rewardGuide';

export interface TableBox {
  size: Triple;
  center: Triple;
  yaw?: number;
}

const { table } = EXPERIMENT_CONFIG;
const halfWidth = table.width / 2;
const railThickness = 0.16;
const railHeight = 1.04;
const pusherClearance = 0.012;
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

// A shallow continuous bevel beside each side slot guides moving balls to the lip.
const bevelStartX = halfWidth - 0.48;
export function lowerDeckHeight(x: number, z: number): number {
  const edge = Math.min(1, Math.max(0, (Math.abs(x) - bevelStartX) / (halfWidth - bevelStartX)));
  const entrance = Math.min(1, Math.max(0, (z - table.sideOpening.rearZ) / 0.40));
  return table.lower.topY - table.sideOpening.edgeDrop * edge * entrance;
}

export function createLowerDeckMeshData() {
  const widths = [-halfWidth, -bevelStartX, bevelStartX, halfWidth];
  const depths = [backingRearZ(2), table.sideOpening.rearZ, table.sideOpening.rearZ + 0.40, table.lower.frontZ];
  const top = depths.flatMap(z => widths.flatMap(x => [x, lowerDeckHeight(x, z), z]));
  const base = depths.flatMap(z => widths.flatMap(x => [x, table.lower.topY - table.lower.thickness, z]));
  const indices: number[] = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const a = row * 4 + col;
      indices.push(a, a + 4, a + 1, a + 1, a + 4, a + 5,
        a + 16, a + 17, a + 20, a + 17, a + 21, a + 20);
    }
  }
  const perimeter = [0, 1, 2, 3, 7, 11, 15, 14, 13, 12, 8, 4];
  perimeter.forEach((a, i) => {
    const b = perimeter[(i + 1) % perimeter.length]!;
    indices.push(a, b, a + 16, b, b + 16, a + 16);
  });
  return { vertices: new Float32Array([...top, ...base]), indices: new Uint32Array(indices) };
}

export const CATCH_FLOOR_Y = -1.66;
export const CATCH_SETTLE_Y = -1.23;

// Viewed from above, the rails narrow toward the front. The gap below them is taller than a standard ball.
export const REWARD_GUIDES = [-1, 1].map((side): TableBox => {
  const rearX = side * 2.35;
  const frontX = side * 1.53;
  const rearZ = 3.23;
  const frontZ = table.lower.frontZ - 0.02;
  return {
    size: [0.075, 0.20, Math.hypot(frontX - rearX, frontZ - rearZ)],
    center: [(rearX + frontX) / 2, 0.416, (rearZ + frontZ) / 2],
    yaw: Math.atan2(frontX - rearX, frontZ - rearZ),
  };
});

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
  ...[-1, 1].map((side) => ({
    box: boxAcrossZ(railThickness, table.lower.topY + table.sideOpening.maxHeight,
      table.lower.topY + 1.42, table.sideOpening.rearZ, table.sideOpening.frontZ,
      side * (halfWidth + railThickness / 2)),
    material: 'rail' as const,
  })),
  ...REWARD_GUIDES.map(box => ({ box, material: 'rewardGuide' as const })),
  { box: boxAcrossZ(table.width + 0.35, CATCH_FLOOR_Y - 0.12, CATCH_FLOOR_Y, table.lower.frontZ, table.lower.frontZ + 2.15), material: 'chute' },
  ...[-1, 1].map((side) => ({
    box: boxAcrossZ(1.38, CATCH_FLOOR_Y - 0.12, CATCH_FLOOR_Y, table.sideOpening.rearZ - 0.13, table.sideOpening.frontZ + 0.13, side * (halfWidth + 0.53)),
    material: 'chute' as const,
  })),
];

// Side sensors begin far enough past the edge that a regular ball's center must leave the deck.
const sideSensorWidth = 1.25;
const sideSensorX = halfWidth + EXPERIMENT_CONFIG.ball.radius + 0.01 + sideSensorWidth / 2;
export const OUTLETS: ReadonlyArray<{ outlet: Outlet; box: TableBox }> = [
  { outlet: 'front', box: boxAcrossZ(table.width + 0.32, CATCH_FLOOR_Y, -0.54, table.lower.frontZ, table.lower.frontZ + 2.2) },
  ...([-1, 1] as const).map((side): { outlet: Outlet; box: TableBox } => ({
    outlet: side < 0 ? 'left' : 'right',
    box: boxAcrossZ(sideSensorWidth, CATCH_FLOOR_Y, -0.16, table.sideOpening.rearZ - 0.13, table.sideOpening.frontZ + 0.13, side * sideSensorX),
  })),
];

