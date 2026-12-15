import RAPIER from '@dimforge/rapier3d-compat';
import { SeededRandom } from '../core/SeededRandom';
import { DOUBLE_CHANCE } from './Expedition';

// Cross-section of the aqueduct. The view reads these same pivots, pegs and payout cells.
export const FALLS = {
  name: '星泉瀑布',
  step: 1 / 120,
  height: 7.3,
  radius: 0.213,
  pinRadius: 0.162,
  bladeRadius: 0.085,
  bladeReach: 1.13,
  blades: 3,
  wheels: [{ x: -2.38, y: 4.41, speed: 1.73 }, { x: 2.38, y: 4.41, speed: -1.73 }],
  pins: [
    ...[-3.8, -1.55, 0, 1.55, 3.8].map(x => ({ x, y: 6.12 })),
    { x: 0, y: 4.34 },
    ...[-4.1, -2.86, -1.48, 0, 1.48, 2.86, 4.1].map(x => ({ x, y: 2.32 })),
  ],
  boundaries: [-5, -3.52, -1.99, -0.4, 0.4, 1.99, 3.52, 5],
  dividerTop: 0.95,
  dividerRadius: 0.074,
  catchY: 0.35,
  sources: [-3.28, 3.28, -1.14, 1.14, 0],
  values: [1, 2, 4, 6, 4, 2, 1],
  factors: [1, 2, 3, 10, 3, 2, 1],
  spacing: 0.58,
  switchDelay: 1.1,
  goldDelay: 1.35,
  retryAfter: 40,
} as const;

export interface WaterfallState {
  readonly bonus: 1 | 2;
  readonly blueSlots: readonly number[];
  readonly goldSlot?: number;
}

export function beginWaterfall(roll: number): WaterfallState {
  return { bonus: roll < DOUBLE_CHANCE ? 2 : 1, blueSlots: [] };
}

export function waterfallScore(state: WaterfallState) {
  const base = state.blueSlots.reduce((sum, i) => sum + FALLS.values[i]!, 0);
  const factor = state.goldSlot === undefined ? undefined : FALLS.factors[state.goldSlot];
  const total = factor !== undefined && state.blueSlots.length === FALLS.sources.length
    ? base * factor * state.bonus : undefined;
  return { base, factor, total };
}

const rotate = (angle: number) => ({ x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) });
const blueCount = FALLS.sources.length;

export class Waterfall {
  private readonly world = new RAPIER.World({ x: 0, y: -6.1, z: 0 });
  private readonly rng: SeededRandom;
  private readonly wheels: RAPIER.RigidBody[];
  private readonly balls = new Map<number, RAPIER.RigidBody>();
  private readonly starts: number[];
  private nextBall: number;
  private nextAt = 0.46;
  private switchAt = Infinity;
  // Preserve the actual contact point for the result hold after the rigid body is removed.
  readonly landings = new Map<number, { x: number; y: number; slot: number; at: number }>();
  readonly angles: number[];
  seconds = 0;
  state: WaterfallState;

  constructor(readonly seed: number, initial: WaterfallState) {
    this.state = initial;
    this.nextBall = initial.blueSlots.length;
    if (this.nextBall === blueCount) {
      this.switchAt = 0;
      this.nextAt = FALLS.goldDelay;
    }
    this.rng = new SeededRandom(seed);
    this.world.timestep = FALLS.step;
    const { cuboid, capsule, ball } = RAPIER.ColliderDesc;
    for (const sign of [-1, 1]) {
      this.world.createCollider(cuboid(0.1, 4, 0.5).setTranslation(sign * 5.1, 3.5, 0).setRestitution(0.5));
    }
    this.world.createCollider(cuboid(5, 0.1, 0.5).setTranslation(0, FALLS.height + 0.1, 0));
    for (const { x, y } of FALLS.pins) {
      this.world.createCollider(ball(FALLS.pinRadius).setTranslation(x, y, 0).setRestitution(0.68));
    }
    for (const x of FALLS.boundaries.slice(1, -1)) {
      const half = FALLS.dividerTop / 2;
      this.world.createCollider(capsule(half, FALLS.dividerRadius).setTranslation(x, half, 0));
    }
    this.starts = FALLS.wheels.map(() => this.rng.range(0, 2 * Math.PI));
    this.angles = this.starts.slice();
    this.wheels = FALLS.wheels.map(({ x, y }, i) => {
      const rotor = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(x, y, 0).setRotation(rotate(this.starts[i]!)));
      for (let j = 0; j < FALLS.blades; j++) {
        this.world.createCollider(capsule(FALLS.bladeReach, FALLS.bladeRadius)
          .setRotation(rotate(j * Math.PI / FALLS.blades)).setRestitution(0.46), rotor);
      }
      return rotor;
    });
  }

  get gold() { return this.seconds >= this.switchAt; }
  get released() { return this.nextBall; }
  get finished() { return this.state.goldSlot !== undefined; }
  position(id: number) { return this.balls.get(id)?.translation(); }

  private release() {
    const x = (FALLS.sources[this.nextBall] ?? 0) + this.rng.range(-0.32, 0.32);
    const y = FALLS.height - FALLS.radius - 0.06;
    for (const body of this.balls.values()) {
      const p = body.translation();
      if (Math.hypot(x - p.x, y - p.y) < 2.1 * FALLS.radius) return;
    }
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .enabledTranslations(true, true, false).enabledRotations(false, false, true)
      .setTranslation(x, y, 0).setLinvel(this.rng.range(-1.4, 1.4), -0.68, 0)
      .setLinearDamping(0.11).setAngularDamping(0.17).setCcdEnabled(true).setCanSleep(false));
    this.world.createCollider(RAPIER.ColliderDesc.ball(FALLS.radius).setRestitution(0.52).setFriction(0.36), body);
    this.balls.set(this.nextBall++, body);
    this.nextAt = this.nextBall < blueCount ? this.seconds + FALLS.spacing : Infinity;
  }

  step() {
    if (this.finished) return;
    this.seconds += FALLS.step;
    if (this.seconds >= this.nextAt) this.release();
    for (const [i, wheel] of FALLS.wheels.entries()) {
      const angle = this.starts[i]! + wheel.speed * this.seconds;
      this.angles[i] = angle;
      this.wheels[i]!.setNextKinematicRotation(rotate(angle));
    }
    this.world.step();
    for (const [id, body] of this.balls) {
      const { x, y } = body.translation();
      if (y > FALLS.catchY) continue;
      const slot = FALLS.boundaries.findIndex((edge, i) => x >= edge && x < FALLS.boundaries[i + 1]!);
      if (slot < 0) continue;
      this.landings.set(id, { x, y, slot, at: this.seconds });
      this.balls.delete(id);
      this.world.removeRigidBody(body);
      if (id === blueCount) {
        this.state = { ...this.state, goldSlot: slot };
      } else {
        this.state = { ...this.state, blueSlots: [...this.state.blueSlots, slot] };
        if (this.state.blueSlots.length === blueCount) {
          this.switchAt = this.seconds + FALLS.switchDelay;
          this.nextAt = this.switchAt + FALLS.goldDelay;
        }
      }
    }
  }

  dispose() { this.world.free(); }
}
