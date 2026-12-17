import { MAX_TOWER_LEVELS, towerLevels, type BallTowerReward } from '../config/ballTower';
import { EXPERIMENT_CONFIG } from '../config/experiment';

export type Triple = readonly [number, number, number];
export type Outlet = 'front' | 'left' | 'right';
export type TableMaterial = 'upper' | 'lower' | 'rail' | 'chute' | 'rewardGuide';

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
export const STAGES = [table.upper, table.lower] as const;
export const LOWER_STAGE = STAGES.length - 1;
export function ballTowerLayout(reward: BallTowerReward): TableBox {
  const height = towerLevels(reward) * spherePitch + 0.04;
  const diameter = 1.28;
  return { size: [diameter, height, diameter], center: [0, height / 2, table.lower.rearZ + diameter / 2 + 0.06] };
}

const spherePitch = 2 * EXPERIMENT_CONFIG.ball.radius + 0.014;

export const cylinderTowerBalls = (levels: number): Triple[] => Array.from({ length: levels }, (_, level) =>
  Array.from({ length: 9 }, (_, index): Triple => {
    const angle = (index + (level % 2) * 0.5) * Math.PI / 4;
    const radius = index === 8 ? 0 : 0.43;
    return [Math.cos(angle) * radius, (level - (levels - 1) / 2) * spherePitch, Math.sin(angle) * radius];
  }),
).flat();

// The rotary magazine clears the two ordinary feed tips. Its exit is above the upper slab.
export const SPECIAL_PORT = { x: 0, y: 3.16, z: table.upper.rearZ + 1.02, interval: 0.52 } as const;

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
  const start: Triple = [-direction * (run + 0.78), table.upper.topY + 2, table.upper.rearZ + 0.72];
  return { start, yaw: direction * (Math.PI / 2 - 0.08), speed: 2.36,
    length: Math.hypot(drop, run), tilt: Math.atan2(run, -drop), run, drop };
}

const pusherWidth = table.width - 0.08;
export const PUSHER_BOX: TableBox = { size: [pusherWidth, pusherWidth / 10, pusherWidth / 2], center: [0, 0, 0] };

export function pusherStroke(stageIndex: number) {
  const { rearZ, frontZ } = STAGES[stageIndex]!;
  const halfDepth = PUSHER_BOX.size[2] / 2;
  const parkedZ = rearZ - halfDepth - pusherClearance;
  // The trailing edge always overlaps its cover, even on an elongated deck.
  const reachDepth = Math.min((frontZ - rearZ) / 2, 2 * halfDepth - pusherClearance);
  const reachZ = rearZ + reachDepth - halfDepth;
  const restZ = (parkedZ + reachZ) / 2;
  return { restZ, reachZ, parkedZ };
}

export function pusherTopY(stageIndex: number): number {
  return STAGES[stageIndex]!.topY + pusherClearance + PUSHER_BOX.size[1];
}

export function backingRearZ(stageIndex: number): number {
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
  [table.upper.frontZ, table.sideOpening.rearZ, table.lower.topY + railHeight],
] as const;

// A shallow continuous bevel beside each side slot guides moving balls to the lip.
const bevelStartX = halfWidth - 0.48;
export function lowerDeckHeight(x: number, z: number): number {
  const edge = Math.min(1, Math.max(0, (Math.abs(x) - bevelStartX) / (halfWidth - bevelStartX)));
  const entrance = Math.min(1, Math.max(0, (z - table.sideOpening.rearZ) / 0.40));
  // Keep the starting row and the flat deck level. Only the final 12 cm roll over.
  const lip = Math.max(0, Math.min(1, (z - table.lower.frontZ + 0.12) / 0.12));
  return table.lower.topY - table.sideOpening.edgeDrop * edge * entrance - 0.058 * lip * lip;
}

export function initialSurfaceY(stageIndex: number, x: number, z: number): number {
  const leadingFace = pusherStroke(stageIndex).restZ + PUSHER_BOX.size[2] / 2;
  if (z < leadingFace + EXPERIMENT_CONFIG.ball.radius) return pusherTopY(stageIndex);
  return stageIndex === LOWER_STAGE ? lowerDeckHeight(x, z) : STAGES[stageIndex]!.topY;
}

export function createLowerDeckMeshData() {
  const widths = [-halfWidth, -bevelStartX, bevelStartX, halfWidth];
  const depths = [backingRearZ(LOWER_STAGE), table.sideOpening.rearZ, table.sideOpening.rearZ + 0.40,
    ...[0.12, 0.08, 0.04, 0].map(offset => table.lower.frontZ - offset)];
  const top = depths.flatMap(z => widths.flatMap(x => [x, lowerDeckHeight(x, z), z]));
  const base = depths.flatMap(z => widths.flatMap(x => [x, table.lower.topY - table.lower.thickness, z]));
  const indices: number[] = [];
  const bottom = widths.length * depths.length;
  for (let row = 0; row < depths.length - 1; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const a = row * 4 + col;
      indices.push(a, a + 4, a + 1, a + 1, a + 4, a + 5,
        a + bottom, a + bottom + 1, a + bottom + 4, a + bottom + 1, a + bottom + 5, a + bottom + 4);
    }
  }
  const side = depths.slice(1,-1).map((_, i) => (i+1)*4);
  const perimeter = [0, 1, 2, 3, ...side.map(i => i+3), bottom-1, bottom-2, bottom-3, bottom-4, ...side.reverse()];
  perimeter.forEach((a, i) => {
    const b = perimeter[(i + 1) % perimeter.length]!;
    indices.push(a, b, a + bottom, b, b + bottom, a + bottom);
  });
  return { vertices: new Float32Array([...top, ...base]), indices: new Uint32Array(indices) };
}

export const CATCH_FLOOR_Y = -1.66;
export const CATCH_SETTLE_Y = -1.23;

// Viewed from above, the rails narrow toward the front. The gap below them is taller than a standard ball.
export const REWARD_GUIDES = [-1, 1].map((side): TableBox => {
  const rearX = side * 2.35;
  const frontX = side * 1.53;
  const rearZ = table.sideOpening.rearZ + 0.31;
  const frontZ = table.lower.frontZ - 0.31;
  return {
    size: [0.075, 0.20, Math.hypot(frontX - rearX, frontZ - rearZ)],
    center: [(rearX + frontX) / 2, 0.416, (rearZ + frontZ) / 2],
    yaw: Math.atan2(frontX - rearX, frontZ - rearZ),
  };
});

export const TRAY_FRONT_Z = table.lower.frontZ + 3.0;
export const FRONT_CATCH_TRAY = boxAcrossZ(table.width + 0.35, CATCH_FLOOR_Y - 0.12, CATCH_FLOOR_Y, table.lower.frontZ, TRAY_FRONT_Z);

// Each trapezoid describes the visible inner face and its outward extrusion.
export interface GuardPane {
  face: [Triple, Triple, Triple, Triple];
  outward: Triple;
}

const wingHeight = table.lower.topY + MAX_TOWER_LEVELS * spherePitch + 0.60;
const inlet = upperRailGeometry('playerLeft');
const inletZ = inlet.start[2] + (Math.abs(inlet.start[0]) - halfWidth) / Math.tan(inlet.yaw);
const windowHalfWidth = 0.55;

// Close the exposed top of the fixed cover at its front edge, behind both rail mouths.
const coverFrontZ = table.upper.rearZ + 0.62;
const coverTop = table.upper.topY + railHeight;
const backstopTop = inlet.start[1] + 0.77;
export const FEED_BACKSTOP: GuardPane = {
  face: [[-halfWidth, coverTop, coverFrontZ], [-halfWidth, backstopTop, coverFrontZ],
    [halfWidth, backstopTop, coverFrontZ], [halfWidth, coverTop, coverFrontZ]],
  outward: [0, 0, -0.05],
};
const slotLintelY = table.lower.topY + 1.42;

const shoulderY = 3.65;
const notchY = 1.2;
const outerX = halfWidth + railThickness;

export const TRAY_WINGS: GuardPane[] = [-1, 1].map(side => ({
  face: [[0, CATCH_FLOOR_Y, TRAY_FRONT_Z], [0, notchY, TRAY_FRONT_Z],
    [side * outerX, shoulderY, TRAY_FRONT_Z], [side * outerX, CATCH_FLOOR_Y, TRAY_FRONT_Z]],
  outward: [0, 0, railThickness],
}));

// A clear outer guard sits at the front of the cabinet. The short sloped
// return above the V sends high, loose balls back into the existing tray.
const guardZ = TRAY_FRONT_Z + 0.26;
const guardRise = 0.60;
export const TRAY_GUARD = [-1, 1].flatMap((side): GuardPane[] => {
  const x = side * halfWidth;
  const rimY = notchY + (shoulderY - notchY) * halfWidth / outerX;
  const low: Triple = [0, notchY + guardRise, guardZ];
  const high: Triple = [x, rimY + guardRise, guardZ];
  const outward: Triple = [0, 0, 0.05];
  return [
    { face: [[0, notchY, TRAY_FRONT_Z], low, high, [x, rimY, TRAY_FRONT_Z]], outward },
    { face: [low, [0, wingHeight, guardZ], [x, wingHeight, guardZ], high], outward },
    { face: [[x, rimY, TRAY_FRONT_Z], [x, wingHeight, TRAY_FRONT_Z],
      [x, wingHeight, guardZ], [x, rimY, guardZ]], outward: [side * railThickness, 0, 0] },
  ];
});

export const SIDE_WINGS = [-1, 1].map(side => {
  const x = side * halfWidth;
  const pane = (rear: number, front: number, bottom: number, rearTop: number, frontTop: number): GuardPane => ({
    face: [[x, bottom, rear], [x, rearTop, rear], [x, frontTop, front], [x, bottom, front]],
    outward: [side * railThickness, 0, 0],
  });
  const inletTop = inlet.start[1] + 0.77;
  return [
    pane(backingRearZ(0), inletZ - windowHalfWidth, sideRails[0][2], 2.10, inletTop),
    pane(inletZ - windowHalfWidth, inletZ + windowHalfWidth, inlet.start[1] + 0.62, inletTop, inletTop),
    pane(inletZ + windowHalfWidth, table.upper.frontZ, sideRails[0][2], inletTop, 5.4),
    pane(table.upper.frontZ, table.lower.rearZ + 0.75, sideRails[1][2], 5.4, wingHeight),
    pane(table.lower.rearZ + 0.75, table.sideOpening.rearZ, sideRails[1][2], wingHeight, wingHeight),
    pane(table.sideOpening.rearZ, table.lower.frontZ, slotLintelY, wingHeight, wingHeight),
    pane(table.lower.frontZ, TRAY_FRONT_Z, CATCH_FLOOR_Y, wingHeight, wingHeight),
  ];
});

export const TABLE_BOXES: ReadonlyArray<{ box: TableBox; material: TableMaterial }> = [
  { box: boxAcrossZ(table.width, table.upper.topY - table.upper.thickness, table.upper.topY,
    backingRearZ(0), table.upper.frontZ), material: 'upper' },
  { box: boxAcrossZ(table.width + railThickness * 2, -0.22, table.upper.topY + railHeight,
    backingRearZ(0) - railThickness, backingRearZ(0)), material: 'rail' },
  // The fixed cover strips balls from the retreating slab before they can lodge in the rear corners.
  { box: boxAcrossZ(table.width, pusherTopY(0) + 0.025, table.upper.topY + railHeight,
    backingRearZ(0), coverFrontZ), material: 'rail' },
  ...[-1, 1].flatMap((side) => sideRails.map(([rear, front, top]) => ({
    box: boxAcrossZ(railThickness, -0.22, top, rear, front, side * (halfWidth + railThickness / 2)),
    material: 'rail' as const,
  }))),
  ...[-1, 1].map((side) => ({
    box: boxAcrossZ(railThickness, table.lower.topY + table.sideOpening.maxHeight,
      slotLintelY, table.sideOpening.rearZ, table.sideOpening.frontZ,
      side * (halfWidth + railThickness / 2)),
    material: 'rail' as const,
  })),
  ...REWARD_GUIDES.map(box => ({ box, material: 'rewardGuide' as const })),
  { box: FRONT_CATCH_TRAY, material: 'chute' },
  ...[-1, 1].map((side) => ({
    box: boxAcrossZ(1.38, CATCH_FLOOR_Y - 0.12, CATCH_FLOOR_Y, table.sideOpening.rearZ - 0.13, table.sideOpening.frontZ + 0.13, side * (halfWidth + 0.53)),
    material: 'chute' as const,
  })),
];

// Side sensors begin far enough past the edge that a regular ball's center must leave the deck.
const sideSensorWidth = 1.25;
const sideSensorX = halfWidth + EXPERIMENT_CONFIG.ball.radius + 0.01 + sideSensorWidth / 2;
export const OUTLETS: ReadonlyArray<{ outlet: Outlet; box: TableBox }> = [
  { outlet: 'front', box: boxAcrossZ(table.width + 0.32, CATCH_FLOOR_Y, -0.54, table.lower.frontZ, TRAY_FRONT_Z + 0.05) },
  ...([-1, 1] as const).map((side): { outlet: Outlet; box: TableBox } => ({
    outlet: side < 0 ? 'left' : 'right',
    box: boxAcrossZ(sideSensorWidth, CATCH_FLOOR_Y, -0.16, table.sideOpening.rearZ - 0.13, table.sideOpening.frontZ + 0.13, side * sideSensorX),
  })),
];

