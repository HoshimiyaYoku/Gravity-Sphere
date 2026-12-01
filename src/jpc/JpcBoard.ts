import RAPIER from '@dimforge/rapier3d-compat';

import type { JpId } from '../draw/JpTypeDraw';
import { SeededRandom } from '../core/SeededRandom';

export const WIDTH = 5.6;
export const HEIGHT = 7.65;
export const PLAY_HALF_WIDTH = 2.55;
export const POCKET_COUNT = 5;
export const POCKET_WIDTH = (2 * PLAY_HALF_WIDTH) / POCKET_COUNT;
export const WINNING_POCKET = 3;
export const DIVIDER_TOP = 0.78;
export const FLOOR_TOP = 0.12;
export const LAUNCH_HEIGHT = 7.32;
export const LAUNCH_RANGE = 1.56;
export const BALL_RADIUS = 0.125;
export const PIN_RADIUS = 0.075;
export const STEP_SECONDS = 1 / 120;
export const TIMEOUT_STEPS = 18 * 120;

const JP_INFEED = [
  { x: -0.32, y: 6.56, halfWidth: 2.08, angle: -0.15 },
  { x: 1.10, y: 5.42, halfWidth: 1.45, angle: 0.16 },
] as const;
const starReturnRamp = { x: -1.25, y: 4.39, halfWidth: 1.23, angle: -0.13 };

export function jackpotInfeed(variant: JpId) {
  return variant === 'star' ? [...JP_INFEED, starReturnRamp] : JP_INFEED;
}

const pegRows = [
  { y: 3.1, xs: [-1.84, -1.11, -0.38, 0.36, 1.1, 1.85] },
  { y: 2.53, xs: [-2.17, -1.48, -0.74, 0, 0.74, 1.48, 2.17] },
  { y: 1.97, xs: [-1.85, -1.11, -0.38, 0.38, 1.12, 1.85] },
  { y: 1.39, xs: [-2.17, -1.47, -0.74, 0, 0.73, 1.48, 2.17] },
];

export const JP_BOARD_LAYOUT = {
  ember: { pins: pegRows, rockers: [] },
  star: {
    pins: [{ y: 3.27, xs: [-1.55, -0.66, 0.71, 1.55] }, { y: 1.20, xs: [-1.6, -0.75, 0.75, 1.6] }],
    rockers: [
      { x: -1.27, y: 2.60, halfWidth: 0.69, phase: 0 },
      { x: 1.32, y: 2.46, halfWidth: 0.70, phase: Math.PI },
      { x: 0.70, y: 1.69, halfWidth: 0.43, phase: 1.80 },
    ],
  },
} as const;

function rockerAngle(seconds: number, phase: number): number {
  return 0.50 * Math.sin(seconds * 2.8 + phase);
}

export type JpcResult =
  | { status: 'won'; won: true; pocket: number }
  | { status: 'miss'; won: false; pocket: number }
  | { status: 'timeout'; won: false; pocket: null };

export function pocketCenter(pocket: number): number {
  return -PLAY_HALF_WIDTH + (pocket - 0.5) * POCKET_WIDTH;
}

function normalizeAim(aim: number): number {
  return Number.isFinite(aim) ? Math.max(-1, Math.min(1, aim)) : 0;
}

/** The fixed timestep, peg geometry, collisions and pocket sensors are shared by view and tests. */
export class JpcPhysics {
  private readonly world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  private readonly events = new RAPIER.EventQueue(true);
  private readonly pocketByHandle = new Map<number, number>();
  private readonly launchRandom: SeededRandom;
  private ball?: { body: RAPIER.RigidBody; collider: RAPIER.Collider };
  private readonly rockers: { body: RAPIER.RigidBody; phase: number }[] = [];
  private steps = 0;
  private result: JpcResult | null = null;
  private disposed = false;

  constructor(seed: number, variant: JpId = 'ember') {
    this.launchRandom = new SeededRandom(seed ^ 0x79427ad5);
    this.world.timestep = STEP_SECONDS;

    for (const side of [-1, 1]) {
      this.addBox(side * (PLAY_HALF_WIDTH + 0.06), HEIGHT / 2, 0.06, HEIGHT / 2);
    }
    this.addBox(0, FLOOR_TOP / 2, PLAY_HALF_WIDTH + 0.06, FLOOR_TOP / 2);
    for (const { x, y, halfWidth, angle } of jackpotInfeed(variant)) {
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(halfWidth, 0.055, 0.27)
        .setTranslation(x, y, 0).setRotation({ x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) })
        .setFriction(0.35).setRestitution(0.09));
    }
    for (const { y, xs } of JP_BOARD_LAYOUT[variant].pins) {
      for (const x of xs) this.addPin(x, y, PIN_RADIUS);
    }
    for (const { x, y, halfWidth, phase } of JP_BOARD_LAYOUT[variant].rockers) {
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, 0));
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(halfWidth, 0.053, 0.23).setRestitution(0.31), body);
      this.rockers.push({ body, phase });
    }
    for (let boundary = 1; boundary < POCKET_COUNT; boundary += 1) {
      const x = -PLAY_HALF_WIDTH + boundary * POCKET_WIDTH;
      this.addBox(x, DIVIDER_TOP / 2, 0.043, DIVIDER_TOP / 2);
      this.addPin(x, DIVIDER_TOP, 0.048);
    }
    for (let pocket = 1; pocket <= POCKET_COUNT; pocket += 1) {
      const sensor = this.world.createCollider(RAPIER.ColliderDesc.cuboid(POCKET_WIDTH / 2 - 0.09, 0.13, 0.3)
        .setTranslation(pocketCenter(pocket), FLOOR_TOP + 0.15, 0)
        .setSensor(true).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS));
      this.pocketByHandle.set(sensor.handle, pocket);
    }
  }

  release(aim: number): boolean {
    if (this.ball || this.disposed) return false;

    const x = normalizeAim(aim) * LAUNCH_RANGE + this.launchRandom.range(-0.08, 0.08);
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, LAUNCH_HEIGHT, 0)
      .setLinvel(this.launchRandom.range(-0.34, 0.34), 0, 0)
      .enabledTranslations(true, true, false)
      .enabledRotations(false, false, true)
      .setCcdEnabled(true));
    const collider = this.world.createCollider(RAPIER.ColliderDesc.ball(BALL_RADIUS)
      .setFriction(0.16).setRestitution(0.44), body);
    this.ball = { body, collider };
    return true;
  }

  ballPosition(): { x: number; y: number } | null {
    if (!this.ball || this.disposed) return null;
    const { x, y } = this.ball.body.translation();
    return { x, y };
  }

  rockerRotation(index: number): number {
    const rotation = this.rockers[index]?.body.rotation();
    return rotation ? 2 * Math.atan2(rotation.z, rotation.w) : 0;
  }

  step(): JpcResult | null {
    if (!this.ball || this.result || this.disposed) return this.result;

    const ballHandle = this.ball.collider.handle;
    this.steps += 1;
    for (const { body, phase } of this.rockers) {
      const halfAngle = rockerAngle(this.steps * STEP_SECONDS, phase) / 2;
      body.setNextKinematicRotation({ x: 0, y: 0, z: Math.sin(halfAngle), w: Math.cos(halfAngle) });
    }
    this.world.step(this.events);

    let pocket: number | undefined;
    this.events.drainCollisionEvents((a, b, started) => {
      if (!started) return;
      const other = a === ballHandle ? b : b === ballHandle ? a : undefined;
      if (other !== undefined) pocket ??= this.pocketByHandle.get(other);
    });
    if (pocket !== undefined) {
      this.result = pocket === WINNING_POCKET
        ? { status: 'won', won: true, pocket }
        : { status: 'miss', won: false, pocket };
    } else if (this.steps >= TIMEOUT_STEPS || this.ball.body.translation().y < -BALL_RADIUS) {
      this.result = { status: 'timeout', won: false, pocket: null };
    }
    return this.result;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.events.free();
    this.world.free();
  }

  private addBox(x: number, y: number, halfWidth: number, halfHeight: number): void {
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(halfWidth, halfHeight, 0.3)
      .setTranslation(x, y, 0).setFriction(0.18).setRestitution(0.27));
  }

  private addPin(x: number, y: number, radius: number): void {
    this.world.createCollider(RAPIER.ColliderDesc.ball(radius)
      .setTranslation(x, y, 0).setFriction(0.11).setRestitution(0.47));
  }
}
