import { JP_BASE } from '../config/jackpot';
import RAPIER from '@dimforge/rapier3d-compat';
import { ShapeUtils, Vector2 } from 'three';
import { SeededRandom } from '../core/SeededRandom';

export const FORGE = {
  name: '星炉 JP', step: 1 / 120, capacity: 8, interval: 4.2, retryAfter: 35,
  radius: 0.242, tilt: 0.16, orbit: 1.166, bank: 1.497, rim: 1.78,
  release: { x: -0.42, y: 2.26, z: -1.10 }, seat: -0.106,
} as const;

const tau = Math.PI * 2;
const outer = [40, 60, 0, 80, 40, 60, 40, 80, 0, 60, 40, 80];
// First physical drop selects the launch budget, never blocks an award well.
export const meteorCounts = [6, 3, 4, 5, 3, 4, 4, 3, 5, 4, 3, 4, 5] as const;
export const wells = [JP_BASE.forge, ...outer].map((award, i) => {
  const angle = tau * (i - 1) / outer.length;
  const r = i ? FORGE.orbit : 0;
  return { x: r * Math.cos(angle), z: r * Math.sin(angle), radius: i ? 0.286 : 0.268,
    award, label: i ? (award ? String(award) : '+1') : 'JP' };
});

export const bumpers = Array.from({ length: 7 }, (_, i) => {
  const a = (i + 0.5) * tau / 7;
  return { x: 1.605 * Math.cos(a), y: 0.28, z: 1.605 * Math.sin(a), radius: 0.17 };
});

export function forgeAward(slot: number, central: number): number {
  return slot === 0 ? central : wells[slot]!.award;
}

export function forgeScore(landings: readonly number[], central: number, initial:number) {
  let total = 0, shots = initial;
  for (const slot of landings) {
    const award = forgeAward(slot, central);
    total += award;
    if (!award) shots++;
  }
  return { total, shots, jackpot: landings.includes(0) };
}

// A single open mesh for both Rapier and the brass casting. The cup walls taper
// into physical seats. No hidden plane spans the mouths.
export function forgeMesh() {
  const circle = (x: number, z: number, radius: number, n: number) =>
    Array.from({ length: n }, (_, i) => new Vector2(x + radius * Math.cos(tau * i / n), z + radius * Math.sin(tau * i / n)));
  const edge = circle(0, 0, FORGE.bank, 64);
  const holes = wells.map(w => circle(w.x, w.z, w.radius, 24));
  const indices = ShapeUtils.triangulateShape(edge, holes).flatMap(([a, b, c]) => [a!, c!, b!]);
  const vertices = [edge, ...holes].flat().flatMap(v => [v.x, 0, v.y]);
  function strip(offset: number, loop: Vector2[], y: number) {
    const base = vertices.length / 3;
    for (const [i, point] of loop.entries()) {
      vertices.push(point.x, y, point.y);
      const j = (i + 1) % loop.length;
      if (y > 0) indices.push(offset + i, offset + j, base + i, base + i, offset + j, base + j);
      else indices.push(offset + j, offset + i, base + i, offset + j, base + i, base + j);
    }
    return base;
  }
  const lip = strip(0, circle(0, 0, FORGE.rim, 64), 0.59);
  const glassStart = indices.length;
  strip(lip, circle(0, 0, FORGE.rim, 64), 3.1);
  const glassEnd = indices.length;
  let offset = edge.length;
  for (const w of wells) {
    const neck = strip(offset, circle(w.x, w.z, 0.26, 24), -0.104);
    strip(neck, circle(w.x, w.z, 0.26, 24), -0.40);
    offset += 24;
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices), glassStart, glassEnd };
}

const pose = (a: number) => ({ x: 0, y: -Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
export class Forge {
  private readonly world = new RAPIER.World({ x: 0, y: -9.81 * Math.cos(FORGE.tilt), z: 9.81 * Math.sin(FORGE.tilt) });
  private readonly rotor: RAPIER.RigidBody;
  private readonly random: SeededRandom;
  private readonly speed: number;
  private readonly live: RAPIER.RigidBody[] = [];
  private steps = 0;
  private next = 1.1;
  private lastProgress = 0;
  readonly landings: number[];
  private tally: ReturnType<typeof forgeScore>;
  private readonly eventQueue = new RAPIER.EventQueue(true);
  private readonly ballHandles = new Set<number>();
  collisions = 0;
  bounces = 0;
  angle: number;

  constructor(seed: number, occupied: readonly number[] = [], readonly central: number = JP_BASE.forge, public scout?:number) {
    if (scout!==undefined && meteorCounts[scout]===undefined || occupied.length && scout===undefined) {
      throw new RangeError('Occupied wells require a valid scout result');
    }
    this.random = new SeededRandom(seed);
    this.angle = this.random.range(0, tau);
    this.speed = this.random.range(0.78, 1.09) * (this.random.next() < 0.5 ? 1 : -1);
    this.world.timestep = FORGE.step;
    this.world.maxCcdSubsteps = 2;
    this.rotor = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setRotation(pose(this.angle)));
    const mesh = forgeMesh();
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.vertices, mesh.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
      .setRestitution(0.60).setFriction(0.37), this.rotor);
    this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.035, FORGE.rim)
      .setTranslation(0, -0.415, 0).setRestitution(0), this.rotor);
    // Fixed scalloped collar above the outer bank breaks the circular path.
    for (const b of bumpers) {
      this.world.createCollider(RAPIER.ColliderDesc.ball(b.radius).setTranslation(b.x, b.y, b.z).setRestitution(0.78));
    }
    this.landings = [...occupied];
    this.tally = forgeScore(occupied, this.central, this.budget);
    for (const slot of occupied) this.retain(slot);
  }

  get seconds() { return this.steps * FORGE.step; }
  get released() { return this.landings.length + this.live.length; }
  get scouting(){return this.scout===undefined;}
  get budget(){return this.scout===undefined?0:meteorCounts[this.scout]!;}
  get burst(){return this.scout===0?3:this.budget>=5?2:1;}
  get finished() { return !this.scouting && this.landings.length === this.score.shots; }
  get score() { return this.tally; }
  get stalled() { return !this.finished && this.seconds - this.lastProgress >= FORGE.retryAfter; }
  get airborne() { return this.live.length; }
  handle(i:number){ return this.live[i]?.handle; }
  position(i: number) { return this.live[i]?.translation(); }

  private retain(slot: number) {
    const w = wells[slot]!;
    const held = this.world.createCollider(RAPIER.ColliderDesc.ball(FORGE.radius).setTranslation(w.x, FORGE.seat, w.z)
      .setFriction(0.35).setRestitution(0.68), this.rotor);
    this.ballHandles.add(held.handle);
  }

  private launch(dx=0) {
    const { x, y, z } = FORGE.release;
    const ball = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x+dx, y, z)
      .setLinvel(this.random.range(-0.96, 1.32), -0.48, this.random.range(0.62, 1.94))
      .setLinearDamping(0.11).setAngularDamping(0.32).setCcdEnabled(true).setCanSleep(false));
    const moving = this.world.createCollider(RAPIER.ColliderDesc.ball(FORGE.radius).setRestitution(0.823)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS).setFriction(0.34), ball);
    this.ballHandles.add(moving.handle);
    this.live.push(ball);
    this.next = this.seconds + FORGE.interval;
  }

  step() {
    if (this.finished) return;
    this.steps++;
    if (this.seconds >= this.next) {
      if(this.scouting && !this.airborne) this.launch();
      else if(!this.scouting && this.released<this.score.shots) {
        const count=this.released===0?this.burst:1;
        for(let k=0;k<count;k++) this.launch((k-(count-1)/2)*0.60);
      }
    }
    this.angle += this.speed * FORGE.step;
    this.rotor.setNextKinematicRotation(pose(this.angle));
    this.world.step(this.eventQueue);
    this.eventQueue.drainCollisionEvents((a, b, started) => {
      if (!started) return;
      if (this.ballHandles.has(a) && this.ballHandles.has(b)) this.collisions++;
      this.bounces++;
    });
    for (let i = this.live.length - 1; i >= 0; i--) {
      const ball = this.live[i]!;
      const p = ball.translation();
      if (p.y > FORGE.seat || ball.linvel().y >= 0) continue;
      const cos = Math.cos(this.angle), sin = Math.sin(this.angle);
      const x = p.x * cos + p.z * sin, z = p.z * cos - p.x * sin;
      const slot = wells.findIndex(w => Math.hypot(w.x - x, w.z - z) < 0.075);
      if (slot < 0 || this.landings.includes(slot)) continue;
      this.ballHandles.delete(ball.collider(0).handle);
      this.world.removeRigidBody(ball);
      this.live.splice(i, 1);
      if(this.scouting) {
        this.scout=slot;
        this.next=this.seconds+2.25;
        this.lastProgress=this.seconds;
        this.tally=forgeScore([],this.central,this.budget);
        continue;
      }
      this.retain(slot);
      this.landings.push(slot);
      this.tally = forgeScore(this.landings, this.central, this.budget);
      this.lastProgress = this.seconds;
    }
  }

  dispose() { this.eventQueue.free(); this.world.free(); }
}
