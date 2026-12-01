export const EXPERIMENT_CONFIG = {
  seed: 20_261_130,
  physics: {
    gravity: { x: 0, y: -9.81, z: 0 },
    fixedStepSeconds: 1 / 60,
    maxSubSteps: 4,
  },
  table: {
    width: 4.8,
    upper: { rearZ: -4.48, frontZ: -0.88, topY: 1.48, thickness: 0.19 },
    middle: { rearZ: -0.88, frontZ: 1.64, topY: 0.74, thickness: 0.19 },
    lower: { rearZ: 1.64, frontZ: 5.20, topY: 0, thickness: 0.19 },
    sideOpening: { rearZ: 2.92, frontZ: 5.20, maxHeight: 0.39, edgeDrop: 0.018 },
    cycleSeconds: 3.6,
  },
  ball: {
    radius: 0.145,
    initialCount: 240,
    spawnBatchSize: 6,
    stressCount: 1000,
    hardLimit: 1000,
  },
} as const;

export const DEFAULT_TUNING = {
  friction: 1.45,
  rollingDrag: 3.5,
  activeLimit: 600,
};
