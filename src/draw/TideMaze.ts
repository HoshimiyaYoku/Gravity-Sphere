import RAPIER from '@dimforge/rapier3d-compat';
import { SeededRandom } from '../core/SeededRandom';
import { DOUBLE_CHANCE } from './Expedition';

// XY cross-section of the upright glass case. Distances are shared with the screen.
export const TIDE = {
  name: '潮汐迷宫',
  step: 1 / 120,
  radius: 0.235,
  railRadius: 0.087,
  dividerRadius: 0.072,
  height: 7,
  dividerTop: 0.98,
  catchY: 0.37,
  peg: { x: 0, y: 3.46, radius: 0.24 },
  boundaries: [-5, -3.22, -1.78, -0.38, 0.38, 1.78, 3.22, 5],
  rails: [
    { x: 0, y: 5.48, span: 3.65, bias: 0, swing: 0.36, speed: 1.18 },
    { x: -4.09, y: 3.84, span: 1.78, bias: -0.23, swing: 0.23, speed: 1.32 },
    { x: 4.09, y: 3.84, span: 1.78, bias: 0.23, swing: 0.23, speed: 1.32 },
    { x: -1.53, y: 2.17, span: 1.85, bias: 0, swing: 0.41, speed: 1.42 },
    { x: 1.53, y: 2.17, span: 1.85, bias: 0, swing: 0.41, speed: 1.42 },
  ],
  payouts: {
    1: [3, 10, 18, 25, 18, 10, 3],
    2: [8, 15, 30, 50, 30, 15, 8],
    3: [15, 40, 85, 225, 85, 40, 15],
  },
} as const;

export type TideRound = {
  round: 1 | 2 | 3;
  multiplier: 1 | 2;
  bank: number;
};

export function beginTide(roll: number): TideRound {
  return { round: 1, multiplier: roll < DOUBLE_CHANCE ? 2 : 1, bank: 0 };
}

export function tideLanding(state: TideRound, slot: number) {
  const value = TIDE.payouts[state.round][slot];
  if (value === undefined) throw new RangeError('Invalid maze slot');
  const bank = state.bank + value;
  const next: TideRound | undefined = slot === 3 && state.round < 3
    ? { ...state, bank, round: state.round === 1 ? 2 : 3 } : undefined;
  return { value, total: bank * state.multiplier, next };
}

const rotation = (angle: number) => ({ x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) });

export class TideMaze {
  private readonly world = new RAPIER.World({ x: 0, y: -6.2, z: 0 });
  private readonly ball: RAPIER.RigidBody;
  private readonly pivots: RAPIER.RigidBody[];
  private readonly phases: number[];
  readonly angles: number[];
  seconds = 0;
  slot?: number;

  constructor(readonly seed: number) {
    const rng = new SeededRandom(seed);
    this.world.timestep = TIDE.step;
    const wall = RAPIER.ColliderDesc.cuboid;
    for (const sign of [-1, 1]) {
      this.world.createCollider(wall(0.1, 4, 0.4).setTranslation(5.1 * sign, 3.5, 0));
    }
    this.world.createCollider(wall(5, 0.1, 0.4).setTranslation(0, TIDE.height + 0.1, 0));
    for (const x of TIDE.boundaries.slice(1, -1)) {
      const half = TIDE.dividerTop / 2;
      this.world.createCollider(RAPIER.ColliderDesc.capsule(half, TIDE.dividerRadius).setTranslation(x, half, 0));
    }
    const { x, y, radius } = TIDE.peg;
    this.world.createCollider(RAPIER.ColliderDesc.ball(radius).setTranslation(x, y, 0).setRestitution(0.48));
    this.phases = TIDE.rails.map(() => rng.range(0, 2 * Math.PI));
    this.angles = TIDE.rails.map(({ bias, swing }, i) => bias + swing * Math.sin(this.phases[i]!));
    this.pivots = TIDE.rails.map(({ x, y, span }, i) => {
      const pivot = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(x, y, 0).setRotation(rotation(this.angles[i]!)));
      this.world.createCollider(RAPIER.ColliderDesc.capsule(span / 2, TIDE.railRadius)
        .setRotation(rotation(-Math.PI / 2)).setRestitution(0.26).setFriction(0.46), pivot);
      return pivot;
    });
    // Glass constrains depth. Contacts, rolling, and moving rail velocities are solved by Rapier.
    this.ball = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .enabledTranslations(true, true, false).enabledRotations(false, false, true)
      .setTranslation(rng.range(-0.55, 0.55), 6.64, 0).setLinvel(rng.range(-1.22, 1.22), -0.4, 0)
      .setAngularDamping(0.18).setLinearDamping(0.13).setCcdEnabled(true).setCanSleep(false));
    this.world.createCollider(RAPIER.ColliderDesc.ball(TIDE.radius).setRestitution(0.32).setFriction(0.44), this.ball);
  }

  get position() { return this.ball.translation(); }

  step(): number | undefined {
    if (this.slot !== undefined) return this.slot;
    this.seconds += TIDE.step;
    for (const [i, rail] of TIDE.rails.entries()) {
      const angle = rail.bias + rail.swing * Math.sin(rail.speed * this.seconds + this.phases[i]!);
      this.angles[i] = angle;
      this.pivots[i]!.setNextKinematicRotation(rotation(angle));
    }
    this.world.step();
    const { x, y } = this.position;
    if (y > TIDE.catchY) return;
    const slot = TIDE.boundaries.findIndex((edge, i) => x >= edge && x < TIDE.boundaries[i + 1]!);
    if (slot >= 0) this.slot = slot;
    return this.slot;
  }

  dispose() { this.world.free(); }
}
