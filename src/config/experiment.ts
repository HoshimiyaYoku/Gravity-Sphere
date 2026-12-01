export const EXPERIMENT_CONFIG = {
  seed: 20_261_130,
  physics: {
    gravity: { x: 0, y: -9.81, z: 0 },
    fixedStepSeconds: 1 / 120,
    maxSubSteps: 8,
  },
  table: {
    width: 4.8,
    upper: { rearZ: -4.48, frontZ: -0.88, topY: 1.48, thickness: 0.19, stroke: 0.94 },
    middle: { rearZ: -0.88, frontZ: 1.64, topY: 0.74, thickness: 0.19, stroke: 0.765 },
    lower: { rearZ: 1.64, frontZ: 4.58, topY: 0, thickness: 0.19, stroke: 0.97 },
    sideOpening: { rearZ: 3.12, frontZ: 4.51, inset: 0.40, maxHeight: 0.35 },
    cycleSeconds: 3.6,
  },
  ball: {
    radius: 0.145,
    initialCount: 144,
    spawnBatchSize: 6,
    stressCount: 1000,
    hardLimit: 1000,
  },
} as const;

export const DEFAULT_TUNING = {
  friction: 1.45,
  rollingDrag: 3.5,
  activeLimit: 180,
};
