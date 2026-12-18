import RAPIER from '@dimforge/rapier3d-compat';

import { SeededRandom } from '../core/SeededRandom';

export const DRAW_LAYOUT = {
  stepSeconds: 1 / 120,
  segments: 96,
  ballRadius: 0.20,
  innerRadius: 0.221,
  innerTrackRadius: 0.78,
  lipRadius: 0.115,
  outerRadius: 0.99,
  innerY: 0.28,
  outerY: 0.95,
  wallTopY: 1.10,
  chuteBottomY: 0.18,
} as const;

export const DRAW_RAIL = {
  halfGauge: 0.13,
  radius: 0.055,
  startY: -0.94,
  startZ: 0.86,
  endY: -1.88,
  endZ: 3.45,
} as const;

export const DRAW_FEED_RAIL = {
  startX: 0.58,
  startY: 1.22,
  endX: 0.20,
  endY: 0.98,
  z: 0.25,
  halfGauge: 0.13,
  radius: 0.055,
  launchSpeed: [2.9, 3.9],
} as const;

export function drawFeedRailPose() {
  const { startX, startY, endX, endY } = DRAW_FEED_RAIL;
  return {
    length: Math.hypot(endX - startX, endY - startY),
    angle: Math.atan2(startX - endX, endY - startY),
    x: (startX + endX) / 2,
    y: (startY + endY) / 2,
  };
}

const passageY = DRAW_LAYOUT.innerY - DRAW_LAYOUT.ballRadius - 0.04;

// At the detection plane the short outlet contains only the upper cap of the ball.
const outletOffset = Math.min(DRAW_LAYOUT.ballRadius, Math.max(0, DRAW_LAYOUT.chuteBottomY - passageY));
const passageBallRadius = Math.sqrt(DRAW_LAYOUT.ballRadius ** 2 - outletOffset ** 2);

// A circular fillet joins the vertical chute and the sloping bowl at matching tangents.
const innerSlope = 0.34;
const lipJoinAngle = Math.PI / 2 + Math.atan(innerSlope);
export const DRAW_LIP_JOIN = {
  radius: DRAW_LAYOUT.innerRadius + DRAW_LAYOUT.lipRadius * (1 + Math.cos(lipJoinAngle)),
  y: DRAW_LAYOUT.innerY + DRAW_LAYOUT.lipRadius * Math.sin(lipJoinAngle),
};

export function isNearDrawMouth(radius: number, y: number): boolean {
  return radius <= DRAW_LAYOUT.innerRadius + DRAW_LAYOUT.ballRadius
    && y >= DRAW_LAYOUT.innerY && y <= DRAW_LIP_JOIN.y + 2 * DRAW_LAYOUT.ballRadius;
}

// Circular section tangent to the lip and passing through the outer rim.
function bowlArc() {
  const start = Math.atan(innerSlope);
  const width = DRAW_LAYOUT.outerRadius - DRAW_LIP_JOIN.radius;
  const rise = DRAW_LAYOUT.outerY - DRAW_LIP_JOIN.y;
  const radius = (width ** 2 + rise ** 2) / (2 * (rise * Math.cos(start) - width * Math.sin(start)));
  const sweep = 2 * (Math.atan2(rise, width) - start);
  return Array.from({ length: 24 }, (_, index) => {
    const angle = start + sweep * (index + 1) / 24;
    return [DRAW_LIP_JOIN.radius + radius * (Math.sin(angle) - Math.sin(start)),
      DRAW_LIP_JOIN.y + radius * (Math.cos(start) - Math.cos(angle))] as const;
  });
}

/** The collider and the view share the annulus, outer wall and open collection chute. */
export function createBowlMeshData(): { vertices: Float32Array; indices: Uint32Array } {
  const layout = DRAW_LAYOUT;
  const roundedLip = Array.from({ length: 13 }, (_, i) => {
    const angle = Math.PI + (lipJoinAngle - Math.PI) * i / 12;
    return [layout.innerRadius + layout.lipRadius * (1 + Math.cos(angle)),
      layout.innerY + layout.lipRadius * Math.sin(angle)] as const;
  });
  const rings: ReadonlyArray<readonly [number, number]> = [
    [layout.innerRadius, layout.chuteBottomY],
    ...roundedLip,
    ...bowlArc(),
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
  readonly feedYaw: number;
  private collected = false;
  private crossing: { x: number; z: number } | undefined;
  private disposed = false;

  constructor(seed: number, profile: 'classic' | 'rapid' | 'expedition' = 'classic') {
    // Constant rolling resistance for the whole flight, with no timer or forced capture.
    const damping = profile === 'rapid' ? 0.17 : profile === 'expedition' ? 0.065 : 0.005;
    const layout = DRAW_LAYOUT;
    const random = new SeededRandom(seed);
    const feed = DRAW_FEED_RAIL;
    const speed = random.range(...feed.launchSpeed);
    this.feedYaw = random.range(-Math.PI, Math.PI);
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
    const entry = drawFeedRailPose();
    const mount = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()
      .setRotation({ x: 0, y: Math.sin(this.feedYaw / 2), z: 0, w: Math.cos(this.feedYaw / 2) }));
    for (const z of [feed.z - feed.halfGauge, feed.z + feed.halfGauge]) {
      this.world.createCollider(RAPIER.ColliderDesc.capsule(entry.length / 2, feed.radius)
        .setTranslation(entry.x, entry.y, z).setRotation({ x: 0, y: 0, z: Math.sin(entry.angle / 2), w: Math.cos(entry.angle / 2) })
        .setFriction(0.12).setRestitution(0.02), mount);
    }

    this.collectionSensor = this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.16, layout.innerRadius - 0.025)
      .setTranslation(0, passageY, 0).setSensor(true));

    const along = random.range(0.08, 0.20);
    const trackY = feed.startY + (feed.endY - feed.startY) * along;
    const trackX = feed.startX + (feed.endX - feed.startX) * along;
    const offset = Math.sqrt((layout.ballRadius + feed.radius) ** 2 - feed.halfGauge ** 2);
    const sinYaw = Math.sin(this.feedYaw);
    const cosYaw = Math.cos(this.feedYaw);
    // The rails set the entry direction. Only gravity and collisions act after release.
    this.ball = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(trackX * cosYaw + feed.z * sinYaw, trackY + offset * entry.length / (feed.startX - feed.endX) + 0.01,
        feed.z * cosYaw - trackX * sinYaw)
      .setLinvel(-speed * cosYaw, -speed * (feed.startY - feed.endY) / (feed.startX - feed.endX), speed * sinYaw)
      .setLinearDamping(damping).setAngularDamping(profile === 'classic' ? 0.012 : damping * 2).setCcdEnabled(true));
    this.ballCollider = this.world.createCollider(RAPIER.ColliderDesc.ball(layout.ballRadius)
      .setDensity(1.5).setFriction(0.43).setRestitution(0.05), this.ball);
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
    if (Math.hypot(crossingX, crossingZ) > DRAW_LAYOUT.innerRadius - passageBallRadius + 0.015) return false;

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
