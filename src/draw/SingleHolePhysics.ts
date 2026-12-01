import RAPIER from '@dimforge/rapier3d-compat';

import { SeededRandom } from '../core/SeededRandom';

export const DRAW_LAYOUT = {
  stepSeconds: 1 / 120,
  segments: 96,
  ballRadius: 0.20,
  innerRadius: 0.49,
  innerTrackRadius: 0.98,
  outerRadius: 2.14,
  innerY: 0.52,
  outerY: 0.982,
  wallTopY: 1.4,
  chuteBottomY: 0.03,
} as const;

export const DRAW_RAIL = {
  halfGauge: 0.13,
  radius: 0.055,
  startY: -0.94,
  startZ: 0.86,
  endY: -1.88,
  endZ: 3.45,
} as const;

const passageY = DRAW_LAYOUT.innerY - DRAW_LAYOUT.ballRadius - 0.04;

function floorY(radius: number): number {
  const distance = radius - DRAW_LAYOUT.innerRadius;
  // A gentle inner profile lets the orbit tighten gradually before the open lip.
  return DRAW_LAYOUT.innerY + distance * (0.14 + 0.085 * distance);
}

/** The collider and the view share the annulus, outer wall and open collection chute. */
export function createBowlMeshData(): { vertices: Float32Array; indices: Uint32Array } {
  const layout = DRAW_LAYOUT;
  const rings: ReadonlyArray<readonly [number, number]> = [
    [layout.innerRadius, layout.chuteBottomY],
    ...[layout.innerRadius, 0.61, 0.73, 0.85, layout.innerTrackRadius, 1.12, 1.32, 1.56, 1.85]
      .map((radius) => [radius, floorY(radius)] as const),
    [layout.outerRadius, layout.outerY],
    [layout.outerRadius, layout.wallTopY],
  ] as const;
  const vertices = new Float32Array(rings.length * layout.segments * 3);
  const indices: number[] = [];

  for (const [ring, [radius, y]] of rings.entries()) {
    for (let segment = 0; segment < layout.segments; segment += 1) {
      const angle = segment * Math.PI * 2 / layout.segments;
      const offset = (ring * layout.segments + segment) * 3;
      vertices[offset] = radius * Math.cos(angle);
      vertices[offset + 1] = y;
      vertices[offset + 2] = radius * Math.sin(angle);
    }
  }

  for (let segment = 0; segment < layout.segments; segment += 1) {
    const next = (segment + 1) % layout.segments;
    for (let ring = 0; ring < rings.length - 1; ring += 1) {
      const a = ring * layout.segments + segment;
      const b = ring * layout.segments + next;
      const c = a + layout.segments;
      const d = b + layout.segments;
      indices.push(a, b, d, a, d, c);
    }
  }

  return { vertices, indices: new Uint32Array(indices) };
}

/** The open V below the throat funnels the already captured ball onto the two rails. */
export function createDrawGuideMeshData() {
  return {
    vertices: new Float32Array([
      -0.72, -0.12, -0.76, 0, -0.48, -0.76, 0.72, -0.12, -0.76,
      -0.24, -0.72, DRAW_RAIL.startZ, 0, DRAW_RAIL.startY, DRAW_RAIL.startZ, 0.24, -0.72, DRAW_RAIL.startZ,
      -0.72, 0.12, -0.76, 0.72, 0.12, -0.76,
      -0.24, -0.41, DRAW_RAIL.startZ, 0.24, -0.41, DRAW_RAIL.startZ,
    ]),
    indices: new Uint32Array([
      0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5,
      0, 1, 6, 1, 7, 6, 1, 2, 7,
      0, 6, 3, 3, 6, 8, 2, 5, 7, 5, 9, 7,
    ]),
  };
}

export function drawRailPose() {
  const length = Math.hypot(DRAW_RAIL.endY - DRAW_RAIL.startY, DRAW_RAIL.endZ - DRAW_RAIL.startZ);
  return {
    length,
    angle: Math.atan2(DRAW_RAIL.endZ - DRAW_RAIL.startZ, DRAW_RAIL.endY - DRAW_RAIL.startY),
    y: (DRAW_RAIL.startY + DRAW_RAIL.endY) / 2,
    z: (DRAW_RAIL.startZ + DRAW_RAIL.endZ) / 2,
  };
}

export class SingleHolePhysics {
  private readonly world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  private readonly ball: RAPIER.RigidBody;
  private readonly ballCollider: RAPIER.Collider;
  private readonly collectionSensor: RAPIER.Collider;
  private collected = false;
  private crossing: { x: number; z: number } | undefined;
  private disposed = false;

  constructor(seed: number) {
    const layout = DRAW_LAYOUT;
    const random = new SeededRandom(seed);
    const launchAzimuth = random.range(-Math.PI, Math.PI);
    const launchRadius = random.range(1.75, 1.9);
    const direction = random.next() < 0.5 ? -1 : 1;
    const heading = launchAzimuth + direction * Math.PI / 2 + random.range(-0.16, 0.16);
    const speed = random.range(5.6, 10.2);
    this.world.timestep = layout.stepSeconds;
    this.world.maxCcdSubsteps = 2;

    const bowl = createBowlMeshData();
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(bowl.vertices, bowl.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
      .setFriction(0.34).setRestitution(0.05));

    const guide = createDrawGuideMeshData();
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(guide.vertices, guide.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
      .setFriction(0.25).setRestitution(0.02));
    const rail = drawRailPose();
    for (const x of [-DRAW_RAIL.halfGauge, DRAW_RAIL.halfGauge]) {
      this.world.createCollider(RAPIER.ColliderDesc.capsule(rail.length / 2, DRAW_RAIL.radius)
        .setTranslation(x, rail.y, rail.z).setRotation({ x: Math.sin(rail.angle / 2), y: 0, z: 0, w: Math.cos(rail.angle / 2) })
        .setFriction(0.27).setRestitution(0.02));
    }

    this.collectionSensor = this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.16, layout.innerRadius - 0.025)
      .setTranslation(0, passageY, 0).setSensor(true));

    const trackY = floorY(launchRadius);
    // Momentum starts the orbit. The stationary track and gravity bring the ball to the hole.
    this.ball = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(Math.cos(launchAzimuth) * launchRadius, trackY + layout.ballRadius + 0.055, Math.sin(launchAzimuth) * launchRadius)
      .setLinvel(Math.cos(heading) * speed, 0, Math.sin(heading) * speed)
      .setLinearDamping(0.064).setAngularDamping(0.275).setCcdEnabled(true));
    this.ballCollider = this.world.createCollider(RAPIER.ColliderDesc.ball(layout.ballRadius)
      .setDensity(1).setFriction(0.43).setRestitution(0.22), this.ball);
  }

  get ballPosition(): RAPIER.Vector { return this.ball.translation(); }
  get collectionPoint(): Readonly<{ x: number; z: number }> | undefined { return this.crossing; }

  /** Only the first downward passage of the whole ball into the sole chute emits a signal. */
  step(): boolean {
    if (this.disposed) return false;
    const before = this.collected ? undefined : this.ball.translation();
    this.world.step();
    if (!before || before.y <= passageY) return false;

    const after = this.ball.translation();
    if (after.y > passageY || !this.world.intersectionPair(this.collectionSensor, this.ballCollider)) return false;

    const t = (before.y - passageY) / (before.y - after.y);
    const crossingX = before.x + (after.x - before.x) * t;
    const crossingZ = before.z + (after.z - before.z) * t;
    if (Math.hypot(crossingX, crossingZ) > DRAW_LAYOUT.innerRadius - DRAW_LAYOUT.ballRadius + 0.015) return false;

    this.collected = true;
    this.crossing = { x: crossingX, z: crossingZ };
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.world.free();
  }
}
