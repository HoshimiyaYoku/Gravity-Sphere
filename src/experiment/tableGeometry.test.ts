import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { PIECES } from './pieces';
import { LOWER_STAGE, PUSHER_BOX, STAGES, TABLE_BOXES, TRAY_FRONT_Z, pusherStroke, pusherTopY, upperRailGeometry } from './tableLayout';
import { createPieceBody, createTableBodies, positionPusher } from './tablePhysics';

const { ball, physics, table } = EXPERIMENT_CONFIG;

beforeAll(async () => { await RAPIER.init(); });

describe('half-deck cuboid pushers', () => {
  it('collides as a 40:20:4 slab on each deck and keeps its leading face in the rear half', () => {
    const world = new RAPIER.World(physics.gravity);
    world.timestep = physics.fixedStepSeconds;
    try {
      const { pushers } = createTableBodies(world, DEFAULT_TUNING.friction);
      const halfDepth = PUSHER_BOX.size[2] / 2;
      const startYs = pushers.map((pusher) => pusher.translation().y);
      const furthestFaces = pushers.map(() => -Infinity);
      const retractedFaces = pushers.map(() => Infinity);
      for (const pusher of pushers) {
        expect(pusher.numColliders()).toBe(1);
        const collider = pusher.collider(0);
        expect(collider.shapeType()).toBe(RAPIER.ShapeType.Cuboid);
        const extents = collider.halfExtents()!;
        expect(extents.x / extents.z).toBeCloseTo(40 / 20);
        expect(extents.x / extents.y).toBeCloseTo(40 / 4);
        expect(extents.z).toBeCloseTo(halfDepth);
      }

      for (let step = 0; step < 2 * table.cycleSeconds / world.timestep; step += 1) {
        pushers.forEach((pusher, index) => positionPusher(pusher, index, step * world.timestep));
        world.step();
        pushers.forEach((pusher, index) => {
          const translation = pusher.translation();
          furthestFaces[index] = Math.max(furthestFaces[index]!, translation.z + halfDepth);
          retractedFaces[index] = Math.min(retractedFaces[index]!, translation.z + halfDepth);
          expect(translation.y).toBeCloseTo(startYs[index]!, 6);
        });
      }
      expect(pushers).toHaveLength(2);
      STAGES.forEach((stage, index) => {
        const midpoint = (stage.frontZ + stage.rearZ) / 2;
        expect(furthestFaces[index]!).toBeLessThanOrEqual(midpoint + 0.0001);
        const parkedFace = pusherStroke(index).parkedZ + halfDepth;
        expect(parkedFace).toBeLessThan(stage.rearZ);
        expect(retractedFaces[index]).toBeCloseTo((parkedFace + furthestFaces[index]!) / 2, 4);
      });
    } finally {
      world.free();
    }
  });

  it('keeps the rear pockets covered and vertically clear throughout the stroke', () => {
    const upperCover = TABLE_BOXES.find(({ box, material }) => material === 'rail' && box.size[0] === table.width)!.box;
    const roofs = [upperCover, TABLE_BOXES.find(({ material }) => material === 'upper')!.box];
    for (const [index, roof] of roofs.entries()) {
      const halfDepth = PUSHER_BOX.size[2] / 2;
      const rearAtRest = pusherStroke(index).restZ - halfDepth;
      const rearAtReach = pusherStroke(index).reachZ - halfDepth;
      expect(roof.center[2] - roof.size[2] / 2).toBeLessThan(rearAtRest);
      expect(roof.center[2] + roof.size[2] / 2).toBeGreaterThan(rearAtReach);

      const gap = roof.center[1] - roof.size[1] / 2 - pusherTopY(index);
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThan(ball.radius);
    }
  });

  it('lets a dropped sphere settle on top of the moving upper slab', () => {
    const world = new RAPIER.World(physics.gravity);
    world.timestep = physics.fixedStepSeconds;
    try {
      const { pushers } = createTableBodies(world, DEFAULT_TUNING.friction);
      const pusher = pushers[0]!;
      const top = pusherTopY(0);
      const rail = upperRailGeometry('playerLeft');
      const z = rail.start[2] + rail.run * Math.cos(rail.yaw);
      const { body } = createPieceBody(world, { x: 0, y: top + ball.radius + 0.3, z }, 'sphere');
      for (let step = 0; step < table.cycleSeconds / (2 * world.timestep); step += 1) {
        positionPusher(pusher, 0, step * world.timestep);
        world.step();
      }
      expect(body.translation().y).toBeCloseTo(top + ball.radius, 2);
      expect(body.translation().z).toBeGreaterThan(z + 0.1);
    } finally {
      world.free();
    }
  });

  it('has a physical V opening above the collection bay and a full-height wing next to the tower', () => {
    const world = new RAPIER.World(physics.gravity);
    try {
      createTableBodies(world, DEFAULT_TUNING.friction);
      world.step();
      const front = (x: number, y: number) => world.castRay(
        new RAPIER.Ray({ x, y, z: TRAY_FRONT_Z - 0.3 }, { x: 0, y: 0, z: 1 }), 0.5, true);
      expect(front(0, 2.4)).toBeNull();
      expect(front(0, 0.6)).not.toBeNull();
      const guard = world.castRay(new RAPIER.Ray(
        { x: 0, y: 4.8, z: TRAY_FRONT_Z - 0.3 }, { x: 0, y: 0, z: 1 }), 0.8, true);
      expect(guard?.timeOfImpact).toBeCloseTo(0.56);
      for (const side of [-1, 1]) {
        expect(front(side * 2.1, 2.4)).not.toBeNull();
        const wing = (z: number) => world.castRay(
          new RAPIER.Ray({ x: side * 2.15, y: 6.8, z }, { x: side, y: 0, z: 0 }), 0.5, true);
        expect(wing(3.5)).not.toBeNull();
        expect(wing(table.upper.rearZ)).toBeNull();
      }
    } finally { world.free(); }
  });

  it('leaves the last deck open across the center and both ends of the front edge', () => {
    const world = new RAPIER.World(physics.gravity);
    try {
      createTableBodies(world, DEFAULT_TUNING.friction);
      world.step();
      for (const x of [-table.width / 2 + ball.radius, 0, table.width / 2 - ball.radius]) {
        const ray = new RAPIER.Ray(
          { x, y: table.lower.topY + ball.radius, z: table.lower.frontZ - ball.radius },
          { x: 0, y: 0, z: 1 },
        );
        expect(world.castRay(ray, 0.5, true)).toBeNull();
      }
    } finally {
      world.free();
    }
  });

  it('keeps a lone sphere on the last deck while a packed row presses the lead sphere through the front sensor', () => {
    const spacing = 0.298;
    const rowStart = pusherStroke(LOWER_STAGE).reachZ + PUSHER_BOX.size[2] / 2 - 0.12;
    const run = (count: number): boolean => {
      const world = new RAPIER.World(physics.gravity);
      const events = new RAPIER.EventQueue(true);
      world.timestep = physics.fixedStepSeconds;
      try {
        const { pushers, outletByHandle } = createTableBodies(world, DEFAULT_TUNING.friction);
        let lead = -1;
        for (let index = 0; index < count; index += 1) {
          const z = rowStart + index * spacing;
          const { collider } = createPieceBody(world, { x: 0, y: ball.radius + 0.001, z }, 'sphere');
          lead = collider.handle;
        }
        let exited = false;
        for (let step = 0; step < 3 * table.cycleSeconds / world.timestep && !exited; step += 1) {
          positionPusher(pushers[LOWER_STAGE]!, LOWER_STAGE, step * world.timestep);
          world.step(events);
          events.drainCollisionEvents((a, b, started) => {
            if (started && ((a === lead && outletByHandle.get(b) === 'front') || (b === lead && outletByHandle.get(a) === 'front'))) exited = true;
          });
        }
        return exited;
      } finally {
        events.free();
        world.free();
      }
    };

    expect(run(1)).toBe(false);
    const row = Math.floor((table.lower.frontZ - rowStart) / spacing) + 1;
    expect(run(row)).toBe(true);
  });

  it.each([-1, 1])('has a continuous side shelf and leaks small balls and retains larger rewards through the side wall at %d', (side) => {
    const escaped = (shape: 'sphere' | 'reward' | 'qualification', lift = 0): boolean => {
      const world = new RAPIER.World(physics.gravity);
      world.timestep = physics.fixedStepSeconds;
      const events = new RAPIER.EventQueue(true);
      try {
        const { outletByHandle } = createTableBodies(world, DEFAULT_TUNING.friction);
        const height = PIECES[shape].clearance;
        const z = (table.sideOpening.rearZ + table.sideOpening.frontZ) / 2;
        const { body, collider } = createPieceBody(world, { x: side * 1.94, y: height + 0.003 + lift, z }, shape, 0, DEFAULT_TUNING.friction, DEFAULT_TUNING.rollingDrag);
        world.step();
        const shelf = new RAPIER.Ray({ x: side * 2.36, y: 0.24, z }, { x: 0, y: -1, z: 0 });
        expect(world.castRay(shelf, 0.38, true)).not.toBeNull();
        body.setLinvel({ x: side * 4, y: 0, z: 0 }, true);
        for (let step = 0; step < 2 / world.timestep; step += 1) {
          world.step(events);
          if (shape !== 'sphere' && Math.abs(body.translation().x) >= table.width / 2) return true;
          let settled = false;
          events.drainCollisionEvents((first, second, started) => {
            const outlet = outletByHandle.get(first) ?? outletByHandle.get(second);
            if (started && (first === collider.handle || second === collider.handle) && outlet === (side < 0 ? 'left' : 'right')) settled = true;
          });
          if (settled) return true;
        }
        return false;
      } finally {
        events.free();
        world.free();
      }
    };
    expect(escaped('sphere')).toBe(true);
    expect(escaped('reward')).toBe(false);
    expect(escaped('qualification')).toBe(false);
    expect(escaped('qualification', 0.7)).toBe(false);
  });
});
