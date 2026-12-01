import RAPIER from '@dimforge/rapier3d-compat';

import { SeededRandom } from '../core/SeededRandom';

export const JACKPOT_WHEEL = {
  stepSeconds: 1 / 120,
  slots: 8,
  innerRadius: 1.06,
  outerRadius: 1.96,
  ballRadius: 0.113,
  holeHalfAngle: 0.177,
  shutterY: -0.093,
  brakeStartRange: [32, 71],
  brakeDurationRange: [12, 19],
  wallTop: 0.56,
  floorY: -0.47,
} as const;

const layout = JACKPOT_WHEEL;
export const pocketPitch = 2 * Math.PI / layout.slots;
const captureY = layout.shutterY - layout.ballRadius - 0.022;
const entryY = layout.shutterY - 0.036;

interface MeshData {
  vertices: Float32Array;
  indices: Uint32Array;
}

export function wheelPlateMesh(): MeshData {
  const vertices: number[] = [];
  const indices: number[] = [];
  const slices = 8;
  for (let pocket = 0; pocket < layout.slots; pocket += 1) {
    const start = pocket * pocketPitch + layout.holeHalfAngle;
    const end = (pocket + 1) * pocketPitch - layout.holeHalfAngle;
    const offset = vertices.length / 3;
    for (let part = 0; part <= slices; part += 1) {
      const angle = start + (end - start) * part / slices;
      for (const radius of [layout.innerRadius - 0.015, layout.outerRadius + 0.015]) {
        vertices.push(radius * Math.cos(angle), 0, radius * Math.sin(angle));
      }
      if (part > 0) {
        const a = offset + 2 * (part - 1);
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}

export function wheelWallsMesh(): MeshData {
  const vertices: number[] = [];
  const indices: number[] = [];
  const segments = 64;
  for (const radius of [layout.innerRadius, layout.outerRadius]) {
    const offset = vertices.length / 3;
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = segment * 2 * Math.PI / segments;
      for (const y of [layout.floorY, layout.wallTop]) vertices.push(radius * Math.cos(angle), y, radius * Math.sin(angle));
      const a = offset + 2 * segment;
      const b = offset + 2 * ((segment + 1) % segments);
      if (radius === layout.innerRadius) indices.push(a, a + 1, b, b, a + 1, b + 1);
      else indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}

function pose(angle: number) {
  return { x: 0, y: -Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) };
}

export class JackpotWheelPhysics {
  private readonly world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  private readonly rotor: RAPIER.RigidBody;
  private readonly shutter: RAPIER.RigidBody;
  private readonly ball: RAPIER.RigidBody;
  private readonly direction: number;
  private pocket: number | undefined;
  private enteredSlot: number | undefined;
  private steps = 0;
  readonly brakeStart: number;
  readonly brakeEnd: number;
  angle: number;
  shutterAngle: number;
  speed = 4.7;

  constructor(seed: number) {
    const random = new SeededRandom(seed);
    this.angle = random.range(0, 2 * Math.PI);
    this.shutterAngle = this.angle + 0.35;
    this.direction = random.next() < 0.5 ? -1 : 1;
    this.world.timestep = layout.stepSeconds;
    this.world.maxCcdSubsteps = 2;

    this.rotor = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setRotation(pose(this.angle)));
    this.shutter = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setRotation(pose(this.shutterAngle)).setTranslation(0, layout.shutterY, 0));

    const plate = wheelPlateMesh();
    for (const body of [this.rotor, this.shutter]) {
      this.world.createCollider(RAPIER.ColliderDesc.trimesh(plate.vertices, plate.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
        .setFriction(0.38).setRestitution(0.06), body);
    }
    const walls = wheelWallsMesh();
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(walls.vertices, walls.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
      .setFriction(0.58).setRestitution(0.15));
    this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.04, layout.outerRadius).setTranslation(0, layout.floorY - 0.04, 0));
    this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.03, layout.outerRadius).setTranslation(0, layout.wallTop + 0.03, 0));

    const r = random.range(1.43, 1.63);
    const azimuth = random.range(0, 2 * Math.PI);
    const speed = random.range(1.5, 2.6) * this.direction;
    this.brakeStart = random.range(...layout.brakeStartRange);
    this.brakeEnd = this.brakeStart + random.range(...layout.brakeDurationRange);
    this.ball = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(r * Math.cos(azimuth), 0.30, r * Math.sin(azimuth))
      .setLinvel(-speed * Math.sin(azimuth), 0, speed * Math.cos(azimuth))
      .setLinearDamping(0.22).setAngularDamping(0.24).setCcdEnabled(true)
      .setCanSleep(false));
    this.world.createCollider(RAPIER.ColliderDesc.ball(layout.ballRadius)
      .setFriction(0.66).setRestitution(0.17), this.ball);
  }

  get seconds(): number { return this.steps * layout.stepSeconds; }
  get braking(): boolean { return this.seconds >= this.brakeStart; }
  get ballPosition(): RAPIER.Vector { return this.ball.translation(); }

  /** Only a real downward passage through the deck and shutter can settle the draw. */
  step(): number | undefined {
    if (this.pocket !== undefined) return undefined;
    const before = this.ball.translation();
    const previousShutterAngle = this.shutterAngle;
    this.steps += 1;
    const linear = Math.min(1, Math.max(0, (this.seconds - this.brakeStart) / (this.brakeEnd - this.brakeStart)));
    const brake = linear * linear * (3 - 2 * linear);
    this.speed = 4.7 + (0.26 - 4.7) * brake;
    this.angle += this.direction * this.speed * layout.stepSeconds;
    // A centrifugal linkage offsets the perforated shutter when the wheel is at speed.
    this.shutterAngle = this.angle + 0.35 * (1 - brake);
    this.rotor.setNextKinematicRotation(pose(this.angle));
    this.shutter.setNextKinematicRotation(pose(this.shutterAngle));
    this.world.step();

    const after = this.ball.translation();
    if (after.y > entryY) this.enteredSlot = undefined;
    if (before.y > entryY && after.y <= entryY) {
      const fraction = (before.y - entryY) / (before.y - after.y);
      const x = before.x + fraction * (after.x - before.x);
      const z = before.z + fraction * (after.z - before.z);
      const local = Math.atan2(z, x) - (previousShutterAngle + fraction * (this.shutterAngle - previousShutterAngle));
      const slot = Math.round(local / pocketPitch);
      this.enteredSlot = ((slot % layout.slots) + layout.slots) % layout.slots;
    }
    if (before.y <= captureY || after.y > captureY || this.enteredSlot === undefined) return undefined;
    this.pocket = this.enteredSlot;
    return this.pocket;
  }

  dispose(): void { this.world.free(); }
}
