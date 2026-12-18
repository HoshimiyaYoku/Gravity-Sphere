import RAPIER from '@dimforge/rapier3d-compat';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { smoothPingPong } from '../core/motion';
import { PIECES, type PieceShape } from './pieces';
import { OUTLETS, PUSHER_BOX, FEED_BACKSTOP, SIDE_WINGS, STAGES, TABLE_BOXES, TRAY_GUARD, TRAY_WINGS, UPPER_FEED, createLowerDeckMeshData, pusherStroke, pusherTopY, upperRailGeometry, type Outlet, type TableBox, type UpperFeed } from './tableLayout';

const { table } = EXPERIMENT_CONFIG;
const regularPieces = 0x0001;
const largeSpheres = 0x0002;
const rewardGuide = 0x0004;

function collisionGroups(member: number, filter = 0xffff): number {
  return (member << 16) | filter;
}
const pusherFriction = 0.12;

function yawRotation(yaw: number): RAPIER.Rotation {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

function boxCollider(box: TableBox): RAPIER.ColliderDesc {
  return RAPIER.ColliderDesc.cuboid(box.size[0] / 2, box.size[1] / 2, box.size[2] / 2)
    .setTranslation(...box.center)
    .setRotation(yawRotation(box.yaw ?? 0));
}

export function createUpperFeedRails(world: RAPIER.World, channel: UpperFeed): void {
  const { start: [startX, startY, startZ], yaw, length, run, drop, tilt } = upperRailGeometry(channel);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(startX, startY, startZ).setRotation(yawRotation(yaw)));
  for (const x of [-UPPER_FEED.halfGauge, UPPER_FEED.halfGauge]) {
    world.createCollider(RAPIER.ColliderDesc.capsule(length / 2, UPPER_FEED.radius)
      .setTranslation(x, -drop / 2, run / 2)
      .setRotation({ x: Math.sin(tilt / 2), y: 0, z: 0, w: Math.cos(tilt / 2) })
      .setFriction(0.02).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), body);
  }
}

export function createBallTower(world: RAPIER.World, layout: TableBox): RAPIER.RigidBody {
  const [x, y, z] = layout.center;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y - layout.size[1], z));
  body.setEnabledRotations(false, true, false, true);
  body.enableCcd(true);
  const [width, height] = layout.size;
  const collider = RAPIER.ColliderDesc.cylinder(height / 2, width / 2)
      .setMassProperties(0.40+height*0.078, { x: 0, y: -Math.min(0.44, height * 0.22), z: 0 }, { x: 0.19+height*0.08, y: 0.095, z: 0.19+height*0.08 }, { x: 0, y: 0, z: 0, w: 1 });
  body.setAngularDamping(0.95);
  world.createCollider(collider.setFriction(0.35).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(0)
    .setCollisionGroups(collisionGroups(regularPieces)), body);
  return body;
}

export function createTableBodies(world: RAPIER.World, friction: number) {
  const surfaces = TABLE_BOXES.map(({ box, material }) => {
    const desc = boxCollider(box).setFriction(friction);
    if (material === 'rewardGuide') {
      // Polished guide faces release the upper hemisphere before the lip.
      desc.setCollisionGroups(collisionGroups(rewardGuide, largeSpheres))
        .setFriction(0.055).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    }
    return world.createCollider(desc);
  });
  const { vertices, indices } = createLowerDeckMeshData();
  surfaces.push(world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(friction)));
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
    const desc = boxCollider(box).setSensor(true).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    const sensor = world.createCollider(desc);
    outletByHandle.set(sensor.handle, outlet);
  }

  for (const { face, outward: [dx, dy, dz] } of [...SIDE_WINGS.flat(), ...TRAY_WINGS, ...TRAY_GUARD, FEED_BACKSTOP]) {
    const vertices = new Float32Array([...face.flat(), ...face.flatMap(([x, y, z]) => [x + dx, y + dy, z + dz])]);
    surfaces.push(world.createCollider(RAPIER.ColliderDesc.convexHull(vertices)!.setFriction(friction)));
  }
  // The general deck tuning must not overwrite the polished guide finish.
  return { surfaces: surfaces.filter(collider => collider.collisionGroups() >>> 16 !== rewardGuide), pushers, outletByHandle };
}

export function positionPusher(pusher: RAPIER.RigidBody, stageIndex: number, seconds: number): void {
  const offset = stageIndex * table.cycleSeconds * 0.31;
  const progress = smoothPingPong(Math.max(0, seconds - offset), table.cycleSeconds);
  const { restZ, reachZ } = pusherStroke(stageIndex);
  pusher.setNextKinematicTranslation({ x: 0, y: pusherTopY(stageIndex) - PUSHER_BOX.size[1] / 2, z: restZ + progress * (reachZ - restZ) });
}

export function applyRollingDrag(body: RAPIER.RigidBody, drag: number, shape?: PieceShape): void {
  if (shape === 'qualification') drag *= 0.90;
  body.setLinearDamping(0.18 + drag * 0.17);
  body.setAngularDamping(drag);
}

export function createPieceBody(
  world: RAPIER.World, position: RAPIER.Vector, shape: PieceShape, yaw = 0,
  friction = DEFAULT_TUNING.friction, drag = DEFAULT_TUNING.rollingDrag,
) {
  const vertices = PIECES[shape].vertices;
  const desc = vertices ? RAPIER.ColliderDesc.convexHull(vertices) : RAPIER.ColliderDesc.ball(PIECES[shape].clearance);
  if (!desc) throw new Error(`Invalid convex collider: ${shape}`);

  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(position.x, position.y, position.z)
    .setRotation(yawRotation(yaw))
    .setCcdEnabled(!vertices)
    .setSoftCcdPrediction(!vertices ? 0 : 0.06)
    .setAdditionalSolverIterations(shape === 'reuleaux' ? 6 : 0));
  applyRollingDrag(body, drag, shape);
  const member = shape === 'reward' || shape === 'qualification' ? largeSpheres : regularPieces;
  const collider = world.createCollider(desc.setMass(0.015).setFriction(friction).setRestitution(0.035)
    .setCollisionGroups(collisionGroups(member)), body);
  return { body, collider };
}
