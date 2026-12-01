import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { PUSHER_BOX, STAGES, TABLE_BOXES, pusherStroke, pusherTopY } from './tableLayout';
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
          expect(translation.y).toBeCloseTo(startYs[index]!, 6);
        });
      }
      expect(pushers).toHaveLength(STAGES.length);
      STAGES.forEach((stage, index) => {
        const midpoint = (stage.frontZ + stage.rearZ) / 2;
        expect(furthestFaces[index]).toBeCloseTo(midpoint, 4);
      });
    } finally {
      world.free();
    }
  });

  it('keeps the rear pockets covered and vertically clear throughout the stroke', () => {
    const upperCover = TABLE_BOXES.find(({ box, material }) => material === 'rail' && box.size[0] === table.width)!.box;
    const roofs = [upperCover, TABLE_BOXES[0]!.box, TABLE_BOXES[1]!.box];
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
      const parkedFront = pusherStroke(0).restZ + PUSHER_BOX.size[2] / 2;
      const z = (table.upper.rearZ + parkedFront) / 2;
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
    const run = (count: number): boolean => {
      const world = new RAPIER.World(physics.gravity);
      const events = new RAPIER.EventQueue(true);
      world.timestep = physics.fixedStepSeconds;
      try {
        const { pushers, outletByHandle } = createTableBodies(world, DEFAULT_TUNING.friction);
        let lead = -1;
        for (let index = 0; index < count; index += 1) {
          const { collider } = createPieceBody(world, { x: 0, y: ball.radius + 0.001, z: 1.7 + index * 0.298 }, 'sphere');
          lead = collider.handle;
        }
        let exited = false;
        for (let step = 0; step < 3 * table.cycleSeconds / world.timestep && !exited; step += 1) {
          positionPusher(pushers[2]!, 2, step * world.timestep);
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
    expect(run(7)).toBe(true);
  });
});
