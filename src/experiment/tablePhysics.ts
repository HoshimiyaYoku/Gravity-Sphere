import RAPIER from '@dimforge/rapier3d-compat';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { smoothPingPong } from '../core/motion';
import { PIECES, type PieceShape } from './pieces';
import { OUTLETS, PUSHER_BOX, STAGES, TABLE_BOXES, createLowerDeckMeshData, pusherStroke, pusherTopY, type Outlet, type TableBox } from './tableLayout';

const { table, ball } = EXPERIMENT_CONFIG;
const pusherFriction = 0.12;

function yawRotation(yaw: number): RAPIER.Rotation {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

function boxCollider(box: TableBox): RAPIER.ColliderDesc {
  return RAPIER.ColliderDesc.cuboid(box.size[0] / 2, box.size[1] / 2, box.size[2] / 2)
    .setTranslation(...box.center);
}

export function createTableBodies(world: RAPIER.World, friction: number) {
  const surfaces = TABLE_BOXES.map(({ box }) => world.createCollider(boxCollider(box).setFriction(friction)));
  const { vertices, indices } = createLowerDeckMeshData();
  surfaces.push(world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
    .setFriction(friction)));
  const pushers = STAGES.map((_, index) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(0, pusherTopY(index) - PUSHER_BOX.size[1] / 2, pusherStroke(index).restZ));
    world.createCollider(boxCollider(PUSHER_BOX)
      .setFriction(pusherFriction)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), body);
    return body;
  });

  const outletByHandle = new Map<number, Outlet>();
  for (const { outlet, box } of OUTLETS) {
    const sensor = world.createCollider(boxCollider(box)
      .setSensor(true)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS));
    outletByHandle.set(sensor.handle, outlet);
  }

  return { surfaces, pushers, outletByHandle };
}

export function positionPusher(pusher: RAPIER.RigidBody, stageIndex: number, seconds: number): void {
  const offset = stageIndex * table.cycleSeconds * 0.31;
  const progress = smoothPingPong(Math.max(0, seconds - offset), table.cycleSeconds);
  const { restZ, reachZ } = pusherStroke(stageIndex);
  pusher.setNextKinematicTranslation({ x: 0, y: pusherTopY(stageIndex) - PUSHER_BOX.size[1] / 2, z: restZ + progress * (reachZ - restZ) });
}

export function applyRollingDrag(body: RAPIER.RigidBody, drag: number): void {
  body.setLinearDamping(0.18 + drag * 0.17);
  body.setAngularDamping(drag);
}

export function createPieceBody(
  world: RAPIER.World, position: RAPIER.Vector, shape: PieceShape, yaw = 0,
  friction = DEFAULT_TUNING.friction, drag = DEFAULT_TUNING.rollingDrag,
) {
  const vertices = PIECES[shape].vertices;
  const desc = vertices ? RAPIER.ColliderDesc.convexHull(vertices) : RAPIER.ColliderDesc.ball(ball.radius);
  if (!desc) throw new Error(`Invalid convex collider: ${shape}`);

  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(position.x, position.y, position.z)
    .setRotation(yawRotation(yaw))
    .setCcdEnabled(shape === 'sphere')
    .setSoftCcdPrediction(shape === 'sphere' ? 0 : 0.06)
    .setAdditionalSolverIterations(shape === 'reuleaux' ? 6 : 0));
  applyRollingDrag(body, drag);
  const collider = world.createCollider(desc.setMass(0.015).setFriction(friction).setRestitution(0.035), body);
  return { body, collider };
}
