import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EXPERIMENT_CONFIG } from '../config/experiment';
import { backingRearZ, CATCH_FLOOR_Y, FRONT_CATCH_TRAY, TRAY_WINGS, UPPER_RAILS, upperRailGeometry } from '../experiment/tableLayout';
import { castBrass, observatoryPlate } from './observatory';

// World-space mount shared by the glass and the casting that supports it.
export const SCREEN_MOUNT = { y: 6.15, z: -7.66, scale: 2.86, rake: -0.085 } as const;

export function createObservatoryCabinet() {
  const group = new THREE.Group();
  const brassMap = new THREE.CanvasTexture(castBrass());
  brassMap.colorSpace = THREE.SRGBColorSpace;
  const brass = new THREE.MeshStandardMaterial({ color: 0xf0c582, map: brassMap, metalness: 0.52, roughness: 0.42 });
  const enamel = new THREE.MeshStandardMaterial({ color: 0x254451, metalness: 0.46, roughness: 0.31 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x25323f, metalness: 0.35, roughness: 0.57 });
  const copper = new THREE.MeshStandardMaterial({ color: 0xaa6746, metalness: 0.5, roughness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9ce4cf, emissive: 0x43ad91, emissiveIntensity: 0.6, roughness: 0.32 });
  const castings = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const pose = new THREE.Object3D();

  // Bake rigid parts by finish, including the small rivets and collars.
  function part(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rz = 0, rx = 0) {
    pose.position.set(x, y, z);
    pose.rotation.set(rx, 0, rz);
    pose.updateMatrix();
    geo.applyMatrix4(pose.matrix);
    if (!castings.has(mat)) castings.set(mat, []);
    castings.get(mat)!.push(geo);
  }
  function box(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, rz = 0) {
    part(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rz);
  }
  function drum(mat: THREE.Material, x: number, y: number, z: number, top: number, foot: number, h: number, sides = 10) {
    part(new THREE.CylinderGeometry(top, foot, h, sides), mat, x, y, z);
  }

  // Twin stepped pylons carry the screen. The illuminated sight glasses sit
  // in the outer columns, well behind all four feed/return rails.
  const { z } = SCREEN_MOUNT;
  const { upper, lower, sideOpening } = EXPERIMENT_CONFIG.table;
  const cheekRear = backingRearZ(0);
  const cheekFront = sideOpening.rearZ - 0.3;
  const cheekLength = cheekFront - cheekRear;
  for (const side of [-1, 1]) {
    const x = side * 6.45;
    box(iron, x, -1.83, z, 1.27, 0.55, 1.45);
    drum(brass, x, -1.26, z, 0.54, 0.68, 0.59);
    drum(enamel, x, 1.77, z, 0.36, 0.54, 5.5);
    drum(copper, x, 5.66, z, 0.34, 0.43, 2.4);
    drum(glass, x, 7.44, z, 0.23, 0.25, 1.12);
    for (const y of [6.89, 7.45, 7.99]) drum(brass, x, y, z, 0.32, 0.34, 0.12);
    for (const dx of [-0.225, 0.225]) box(iron, x + dx, 7.45, z + 0.11, 0.045, 1.08, 0.06);
    drum(enamel, x, 8.26, z, 0.13, 0.41, 0.5);
    drum(brass, x, 8.6, z, 0.04, 0.16, 0.24);
    for (const y of [-0.64, 2.24, 4.53, 6.67]) drum(brass, x, y, z, 0.45, 0.5, 0.15);
    box(enamel, side * 3.42, 0.39, z, 0.38, 5.36, 0.53, -side * 0.66);
    box(brass, side * 3.42, 0.39, z + 0.29, 0.055, 5.36, 0.04, -side * 0.66);
    // Stepped cheek casting under the playfield, ending before the side chute.
    const cheek = new THREE.Shape();
    cheek.moveTo(cheekRear, CATCH_FLOOR_Y);
    cheek.lineTo(cheekRear, upper.topY - upper.thickness);
    cheek.lineTo(upper.frontZ - 0.72, upper.topY - upper.thickness);
    cheek.lineTo(lower.rearZ, lower.topY - lower.thickness);
    cheek.lineTo(cheekFront, lower.topY - lower.thickness);
    cheek.lineTo(cheekFront, CATCH_FLOOR_Y);
    cheek.closePath();
    const casting = new THREE.ExtrudeGeometry(cheek, { depth: 0.19, bevelEnabled: false });
    // Extrusion local X follows table Z. Convert the flat faces to indexed
    // geometry so the casting joins the rest of the enamel in one draw.
    casting.rotateY(-Math.PI / 2);
    casting.setIndex(Array.from({ length: casting.getAttribute('position').count }, (_, i) => i));
    part(casting, enamel, side * 2.55 + 0.095, 0, 0);
    box(copper, side * 2.63, -0.55, (cheekRear + cheekFront) / 2, 0.16, 0.18, cheekLength);
    for (const fraction of [0.09, 0.43, 0.75, 0.97]) {
      const zz = cheekRear + fraction * cheekLength;
      box(iron, side * 2.62, -0.91, zz, 0.31, 1.93, 0.36);
      box(brass, side * 2.62, -0.53, zz, 0.35, 0.09, 0.42);
    }
  }
  box(enamel, 0, 2.58, z, 12.93, 0.4, 0.72);
  box(brass, 0, 2.42, z + 0.39, 12.93, 0.065, 0.045);

  // Bearing arms run forward from the transverse beam to the underside of
  // each feed rail. Its entry and the path of the launched ball stay clear.
  for (const rail of UPPER_RAILS) {
    const { start: [x, y, zz] } = upperRailGeometry(rail);
    const side = Math.sign(x);
    box(enamel, x + side * 0.15, y - 0.26, (zz + z) / 2, 0.2, 0.21, zz - z);
    box(brass, x + side * 0.15, y - 0.13, (zz + z) / 2, 0.064, 0.044, zz - z);
    box(copper, x, y - 0.12, zz, 0.51, 0.11, 0.32);
    box(enamel, x, (y + 2.55) / 2, z + 0.39, 0.25, y - 2.45, 0.29);
  }

  // An open meridian arch rises out of the cornice. Its pierced silhouette is
  // visible above the display, without running any bars across the glass.
  const cornice = 9.50;
  for (const side of [-1, 1]) {
    // Stepped, feather-shaped counterweights frame the central meridian.
    for (let i = 0; i < 3; i++) {
      const span = 4.83 - i * 1.02;
      const x = side * (0.82 + span / 2);
      const y = cornice + 0.28 + i * 0.17;
      box(enamel, x, y, z - 0.68, span, 0.26, 0.48, -side * 0.06);
      box(brass, x, y + 0.1, z - 0.42, span, 0.042, 0.045, -side * 0.06);
    }
  }
  part(new THREE.TorusGeometry(1.07, 0.105, 5, 32, Math.PI), brass, 0, cornice, z - 0.58);
  part(new THREE.TorusGeometry(0.83, 0.055, 5, 28, Math.PI), copper, 0, cornice, z - 0.58);
  for (let i = 0; i <= 12; i++) {
    const a = i * Math.PI / 12;
    box(brass, 1.18 * Math.cos(a), cornice + 1.18 * Math.sin(a), z - 0.58,
      i % 3 ? 0.21 : 0.38, i % 3 ? 0.055 : 0.10, 0.13, a);
  }
  drum(brass, 0, cornice + 0.24, z - 0.57, 0.09, 0.2, 0.52);
  drum(glass, 0, cornice + 0.44, z - 0.57, 0.28, 0, 0.32, 6);
  drum(glass, 0, cornice + 0.74, z - 0.57, 0, 0.28, 0.28, 6);

  // Bearing pedestals under the side machines keep the mouth of each bowl open.
  for (const [x, zz, top] of [[-4.08, -4.55, 0.29], [3.94, 0.08, 0.04], [4.06, -3.51, 0.9]] as const) {
    const h = top + 1.91;
    drum(iron, x, -1.97, zz, 1.08, 1.26, 0.24, 12);
    drum(enamel, x, top - h / 2, zz, 0.72, 0.9, h, 12);
    drum(copper, x, top - 0.44, zz, 0.77, 0.81, 0.12, 12);
    drum(brass, x, top - 0.14, zz, 1.02, 0.75, 0.26, 12);
  }
  // Flush inlay in the receiving basin, visible between actual falling balls.
  // A hairline brass bevel picks out the low V at the collection bay.
  for (const { face } of TRAY_WINGS) {
    const [x0, y0, z] = face[1];
    const [x1, y1] = face[2];
    box(brass, (x0 + x1) / 2, (y0 + y1) / 2 - 0.023, z + 0.02,
      Math.hypot(x1 - x0, y1 - y0), 0.042, 0.038, Math.atan2(y1 - y0, x1 - x0));
  }
  const trayCenter = FRONT_CATCH_TRAY.center[2];
  const trayDepth = FRONT_CATCH_TRAY.size[2];
  const trayFront = trayCenter + trayDepth / 2;
  for (const r of [0.46, 0.53, 0.83]) {
    part(new THREE.TorusGeometry(r, 0.012, 3, 36), brass, 0, CATCH_FLOOR_Y + 0.005, trayCenter, 0, Math.PI / 2);
  }
  for (const side of [-1, 1]) {
    box(enamel, side * 2.67, CATCH_FLOOR_Y - 0.18, trayCenter, 0.25, 0.44, trayDepth);
    box(brass, side * 2.68, CATCH_FLOOR_Y + 0.053, trayCenter, 0.16, 0.032, trayDepth);
    box(copper, side * 1.55, CATCH_FLOOR_Y + 0.003, trayCenter, 1.14, 0.012, 0.032);
  }
  // Front fascia is below the lip of the receiving tray.
  const fasciaY = CATCH_FLOOR_Y - 0.12;
  box(enamel, 0, fasciaY, trayFront - 0.02, 5.31, 0.61, 0.24);
  for (const dy of [0.27, -0.26]) box(brass, 0, fasciaY + dy, trayFront + 0.11, 5.32, 0.045, 0.055);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) box(copper, side * (1.15 + i * 0.22), fasciaY, trayFront + 0.12, 0.085, 0.31, 0.05, side * -0.35);
    box(brass, side * 2.55, fasciaY, trayFront + 0.13, 0.11, 0.53, 0.09);
  }
  for (const [material, pieces] of castings) {
    const mesh = new THREE.Mesh(mergeGeometries(pieces)!, material);
    group.add(mesh);
    for (const piece of pieces) piece.dispose();
  }
  const plaqueMap = new THREE.CanvasTexture(observatoryPlate());
  plaqueMap.colorSpace = THREE.SRGBColorSpace;
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 0.49),
    new THREE.MeshStandardMaterial({ map: plaqueMap, metalness: 0.22, roughness: 0.55 }));
  plaque.position.set(0, fasciaY, trayFront + 0.14);
  group.add(plaque);
  return { group, disposeTextures() { brassMap.dispose(); plaqueMap.dispose(); } };
}
