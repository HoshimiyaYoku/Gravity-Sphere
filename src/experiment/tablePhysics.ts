import RAPIER from '@dimforge/rapier3d-compat';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { smoothPingPong } from '../core/motion';
import { PIECES, type PieceShape } from './pieces';
import { ballTowerVertices, OUTLETS, PUSHER_BOX, SIDE_GUIDES, STAGES, TABLE_BOXES, UPPER_FEED, createLowerDeckMeshData, pusherStroke, pusherTopY, upperRailGeometry, type Outlet, type TableBox, type UpperFeed } from './tableLayout';

const { table } = EXPERIMENT_CONFIG;
const ordinaryPieces = 0x0001;
const qualificationPieces = 0x0002;
const qualificationGuard = 0x0004;

function collisionGroups(member: number, filter = 0xffff): number {
  return (member << 16) | filter;
}
const pusherFriction = 0.12;

function yawRotation(yaw: number): RAPIER.Rotation {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

function boxCollider(box: TableBox): RAPIER.ColliderDesc {
  return RAPIER.ColliderDesc.cuboid(box.size[0] / 2, box.size[1] / 2, box.size[2] / 2)
    .setTranslation(...box.center);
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

export function createBallTower(world: RAPIER.World, layout: TableBox, cylinder: boolean): RAPIER.RigidBody {
  const [x, y, z] = layout.center;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y - layout.size[1], z));
  body.setEnabledRotations(false, true, false, true);
  body.enableCcd(true);
  const [width, height] = layout.size;
  const collider = cylinder
    ? RAPIER.ColliderDesc.cylinder(height / 2, width / 2)
      .setMassProperties(0.28, { x: 0, y: -0.58, z: 0 }, { x: 0.14, y: 0.057, z: 0.14 }, { x: 0, y: 0, z: 0, w: 1 })
    : RAPIER.ColliderDesc.convexHull(ballTowerVertices(layout.size))!.setMass(0.09);
  body.setAngularDamping(cylinder ? 1.25 : 0);
  world.createCollider(collider.setFriction(0.27).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(0)
    .setCollisionGroups(collisionGroups(qualificationPieces)), body);
  return body;
}

export function createTableBodies(world: RAPIER.World, friction: number) {
  const surfaces = TABLE_BOXES.map(({ box }) => world.createCollider(boxCollider(box).setFriction(friction)));
  for (const { box, yaw } of SIDE_GUIDES) {
    world.createCollider(boxCollider(box).setRotation(yawRotation(yaw)).setFriction(0.08)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min));
  }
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
    const desc = boxCollider(box).setSensor(true).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    if (outlet !== 'front') desc.setCollisionGroups(collisionGroups(ordinaryPieces, ordinaryPieces));
    const sensor = world.createCollider(desc);
    outletByHandle.set(sensor.handle, outlet);
  }

  const sideEdge = table.width / 2 - table.sideOpening.inset;
  for (const side of [-1, 1]) {
    // Keep a piled-up protected ball inside the side lip even if it bounces above the limiter.
    const z = (table.sideOpening.rearZ + table.lower.frontZ) / 2;
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.025, 3.1, (table.lower.frontZ - table.sideOpening.rearZ) / 2)
      .setTranslation(side * (sideEdge + 0.025), 2.9, z)
      .setCollisionGroups(collisionGroups(qualificationGuard, qualificationPieces)));
  }

  return { surfaces, pushers, outletByHandle };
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
  friction = DEFAULT_TUNING.friction, drag = DEFAULT_TUNING.rollingDrag, retainAtSides = false,
) {
  const vertices = PIECES[shape].vertices;
  const desc = vertices ? RAPIER.ColliderDesc.convexHull(vertices) : RAPIER.ColliderDesc.ball(PIECES[shape].clearance);
  if (!desc) throw new Error(`Invalid convex collider: ${shape}`);

  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(position.x, position.y, position.z)
    .setRotation(yawRotation(yaw))
    .setCcdEnabled(shape === 'sphere' || shape === 'qualification')
    .setSoftCcdPrediction(shape === 'sphere' || shape === 'qualification' ? 0 : 0.06)
    .setAdditionalSolverIterations(shape === 'reuleaux' ? 6 : 0));
  applyRollingDrag(body, drag, shape);
  const collider = world.createCollider(desc.setMass(0.015).setFriction(friction).setRestitution(0.035)
    .setCollisionGroups(collisionGroups(retainAtSides || shape === 'qualification' ? qualificationPieces : ordinaryPieces)), body);
  return { body, collider };
}
