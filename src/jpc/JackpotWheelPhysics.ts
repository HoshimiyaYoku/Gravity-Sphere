import RAPIER from '@dimforge/rapier3d-compat';

import { SeededRandom } from '../core/SeededRandom';

export const STAR_TILT = 0.14;

export const JACKPOT_WHEEL = {
  stepSeconds: 1 / 120,
  slots: 12,
  innerRadius: 1.06,
  outerRadius: 1.96,
  ballRadius: 0.151,
  pocketRadius: 0.212,
  pocketOrbit: 1.36,
  speedRange: { ember: [2.5, 4.7], star: [3.85, 4.85] },
  brakeStartRange: [8, 18],
  brakeDurationRange: [5, 9],
  wallTop: 0.56,
  floorY: -0.47,
} as const;

const layout = JACKPOT_WHEEL;
export const pocketPitch = 2 * Math.PI / layout.slots;
const captureY = -layout.ballRadius - 0.035;
const entryY = -0.012;

interface MeshData {
  vertices: Float32Array;
  indices: Uint32Array;
}

export function wheelPlateMesh(): MeshData {
  const vertices: number[] = [];
  const indices: number[] = [];
  // Each bridge is bounded by the facing halves of two circular holes.
  // Continue the mesh up both banks so a slow ball rolls back towards the openings.
  const slices = 4;
  const halfCircle = 12;
  for (let pocket = 0; pocket < layout.slots; pocket += 1) {
    for (let row = -1; row <= halfCircle + 1; row++) {
      const t = Math.PI * row / halfCircle;
      const x = layout.pocketOrbit - layout.pocketRadius * Math.cos(t);
      const z = layout.pocketRadius * Math.sin(t);
      const inner = row < 0;
      const outer = row > halfCircle;
      const inset = inner || outer ? 0 : Math.atan2(z, x);
      const radius = inner ? layout.innerRadius - 0.015 : outer ? layout.outerRadius + 0.015 : Math.hypot(x, z);
      const height = inner ? 0.065 : outer ? 0.16 : 0;
      for (let part = 0; part <= slices; part++) {
        const angle = pocket * pocketPitch + inset + (pocketPitch - 2 * inset) * part / slices;
        const n = vertices.length / 3;
        vertices.push(radius * Math.cos(angle), height, radius * Math.sin(angle));
        if (row > -1 && part > 0) {
          const a = n - slices - 2;
          indices.push(a, a + 1, n - 1, n - 1, a + 1, n);
        }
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
  private readonly ball: RAPIER.RigidBody;
  private readonly direction: number;
  private pocket: number | undefined;
  private enteredSlot: number | undefined;
  private steps = 0;
  readonly brakeStart: number;
  readonly brakeEnd: number;
  angle: number;
  private readonly startSpeed: number;
  speed: number;

  constructor(seed: number, variant: 'ember' | 'star' = 'ember') {
    if (variant === 'star') this.world.gravity = { x: 0, y: -9.81 * Math.cos(STAR_TILT), z: 9.81 * Math.sin(STAR_TILT) };
    const random = new SeededRandom(seed);
    this.angle = random.range(0, 2 * Math.PI);
    this.direction = random.next() < 0.5 ? -1 : 1;
    this.world.timestep = layout.stepSeconds;
    this.world.maxCcdSubsteps = 2;

    this.rotor = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setRotation(pose(this.angle)));
    const plate = wheelPlateMesh();
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(plate.vertices, plate.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
      .setFriction(0.38).setRestitution(0.06), this.rotor);
    const walls = wheelWallsMesh();
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(walls.vertices, walls.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
      .setFriction(0.58).setRestitution(0.15));
    this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.04, layout.outerRadius).setTranslation(0, layout.floorY - 0.04, 0));

    const r = random.range(1.25, 1.79);
    const azimuth = random.range(0, 2 * Math.PI);
    const speed = random.range(0.9, 5.3) * this.direction;
    this.brakeStart = random.range(...layout.brakeStartRange);
    this.brakeEnd = this.brakeStart + random.range(...layout.brakeDurationRange);
    const [slow, fast] = layout.speedRange[variant];
    this.startSpeed = this.speed = random.range(slow, fast);
    this.ball = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(r * Math.cos(azimuth), 0.34, r * Math.sin(azimuth))
      .setLinvel(-speed * Math.sin(azimuth), 0, speed * Math.cos(azimuth))
      .setLinearDamping(0.22).setAngularDamping(0.24).setCcdEnabled(true)
      .setCanSleep(false));
    this.world.createCollider(RAPIER.ColliderDesc.ball(layout.ballRadius)
      .setFriction(0.66).setRestitution(0.17), this.ball);
  }

  get seconds(): number { return this.steps * layout.stepSeconds; }
  get braking(): boolean { return this.seconds >= this.brakeStart; }
  get ballPosition(): RAPIER.Vector { return this.ball.translation(); }

  /** Only a real downward passage through the open deck can settle the draw. */
  step(): number | undefined {
    if (this.pocket !== undefined) return undefined;
    const before = this.ball.translation();
    const previousAngle = this.angle;
    this.steps += 1;
    const linear = Math.min(1, Math.max(0, (this.seconds - this.brakeStart) / (this.brakeEnd - this.brakeStart)));
    const brake = linear * linear * (3 - 2 * linear);
    this.speed = this.startSpeed + (0.32 - this.startSpeed) * brake;
    this.angle += this.direction * this.speed * layout.stepSeconds;
    this.rotor.setNextKinematicRotation(pose(this.angle));
    this.world.step();

    const after = this.ball.translation();
    if (after.y > entryY) this.enteredSlot = undefined;
    if (before.y > entryY && after.y <= entryY) {
      const fraction = (before.y - entryY) / (before.y - after.y);
      const x = before.x + fraction * (after.x - before.x);
      const z = before.z + fraction * (after.z - before.z);
      const local = Math.atan2(z, x) - (previousAngle + fraction * (this.angle - previousAngle));
      const slot = Math.round(local / pocketPitch);
      this.enteredSlot = ((slot % layout.slots) + layout.slots) % layout.slots;
    }
    if (before.y <= captureY || after.y > captureY || this.enteredSlot === undefined) return undefined;
    this.pocket = this.enteredSlot;
    return this.pocket;
  }

  dispose(): void { this.world.free(); }
}
