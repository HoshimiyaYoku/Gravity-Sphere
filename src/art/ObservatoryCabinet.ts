import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EXPERIMENT_CONFIG } from '../config/experiment';
import { backingRearZ, CATCH_FLOOR_Y, FRONT_CATCH_TRAY, TRAY_FRONT_Z, TRAY_WINGS, UPPER_RAILS, upperRailGeometry } from '../experiment/tableLayout';
import { castBrass, observatoryPlate } from './observatory';
import { atlasMap } from './StarAtlas';
import { cabinetLights } from './CabinetShow';

// World-space mount shared by the glass and the casting that supports it.
export const SCREEN_MOUNT = { y: 6.15, z: -7.66, scale: 2.86, rake: -0.085 } as const;

export const CABINET_FLOOR_Y = CATCH_FLOOR_Y - 3.4;
const halfWidth = 6.72;
const rearZ = SCREEN_MOUNT.z - 1.24;
const windowZ = TRAY_FRONT_Z - 2.0;
const crownY = 11.0;
const wingX = 4.64;
export const MECHANISM_MOUNTS = {
  forge: { x: -wingX, y: 0.53, z: 4.88, scale: 0.82 },
  ring: { x: -wingX, y: 2.68, z: -1.07, scale: 1.04 },
  ember: { x: wingX, y: 2.02, z: 1.29, scale: 0.63 },
  star: { x: wingX, y: 1.99, z: -2.52, scale: 0.68 },
} as const;
const { ring, ember, star, forge } = MECHANISM_MOUNTS;
export const STATION_SHELVES = [
  { id: 'forge', x: forge.x, back: ring.z + 3.95, end: forge.z + 1.79, top: forge.y - 0.83 * forge.scale },
  { id: 'ring', x: ring.x, back: rearZ + 0.18, end: ring.z + 3.95, top: ring.y - 2.32 * ring.scale },
  { id: 'ember', x: ember.x, back: star.z + 1.76, end: ember.z + 1.78, top: ember.y - 2.60 * ember.scale },
  { id: 'star', x: star.x, back: rearZ + 0.18, end: star.z + 1.76, top: star.y - 1.10 * star.scale },
] as const;

export function createObservatoryCabinet() {
  const group = new THREE.Group();
  const brassMap = new THREE.CanvasTexture(castBrass());
  brassMap.colorSpace = THREE.SRGBColorSpace;
  const brass = new THREE.MeshStandardMaterial({ color: 0xf0c582, map: brassMap, metalness: 0.52, roughness: 0.42 });
  const enamel = new THREE.MeshStandardMaterial({ color: 0x104e58, metalness: 0.32, roughness: 0.31 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x14233a, metalness: 0.35, roughness: 0.57 });
  const copper = new THREE.MeshStandardMaterial({ color: 0xab6036, metalness: 0.5, roughness: 0.4 });
  const emberLight = new THREE.MeshStandardMaterial({ color: 0xffbf80, emissive: 0xd06a28, emissiveIntensity: 0.68, roughness: 0.39 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9ce4cf, emissive: 0x43ad91, emissiveIntensity: 0.6, roughness: 0.32 });
  const porcelain = new THREE.MeshStandardMaterial({ color: 0xc99755, roughness: 0.39, metalness: 0.23 });
  const windowGlass = new THREE.MeshBasicMaterial({ color: 0xafe4e3, transparent: true, opacity: 0.048, depthWrite: false, side: THREE.DoubleSide });
  windowGlass.forceSinglePass = true;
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

  const { z } = SCREEN_MOUNT;
  const { upper, lower, sideOpening } = EXPERIMENT_CONFIG.table;
  const cheekRear = backingRearZ(0);
  const cheekFront = sideOpening.rearZ - 0.3;
  const cheekLength = cheekFront - cheekRear;
  for (const side of [-1, 1]) {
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
    // Cantilever the feed socket from outside the restoration wheel.
    const support = x + side * 0.95;
    box(enamel, support, y - 0.26, (zz + z) / 2, 0.2, 0.21, zz - z);
    box(brass, support, y - 0.13, (zz + z) / 2, 0.064, 0.044, zz - z);
    box(copper, x + side * 0.4, y - 0.12, zz, 1.31, 0.11, 0.32);
    box(enamel, support, (y + 2.55) / 2, z + 0.39, 0.25, y - 2.45, 0.29);
  }

  // One closed lower body runs beneath the catch tray and both side stations.
  const front = TRAY_FRONT_Z + 0.28;
  const width = 2 * halfWidth;
  const midZ = (rearZ + front) / 2;
  const depth = front - rearZ;
  const sill = CATCH_FLOOR_Y - 0.31;
  const lights = cabinetLights(halfWidth, sill, crownY, windowZ, front);
  group.add(lights.lamps);
  box(iron, 0, CABINET_FLOOR_Y + 0.14, midZ, width - 0.45, 0.28, depth - 0.35);
  const bottom = CABINET_FLOOR_Y + 0.28;
  box(enamel, 0, (bottom + sill - 0.20) / 2, midZ, width, sill - 0.20 - bottom, depth);
  box(brass, 0, bottom + 0.14, midZ, width + 0.06, 0.07, depth + 0.06);
  box(porcelain, 0, sill - 0.10, midZ, width + 0.10, 0.20, depth + 0.10);

  // Solid backbox, canopy and four corner stiles. Glazing occupies the
  // outside faces only, clear of every moving part and the return tray.
  const ceilingDepth = windowZ - rearZ + 0.42;
  const ceilingZ = (rearZ + windowZ) / 2;
  box(enamel, 0, (crownY + sill) / 2, rearZ, width, crownY - sill, 0.36);
  box(iron, 0, SCREEN_MOUNT.y, (rearZ + z - 0.38) / 2, 12.46, 6.72, z - 0.38 - rearZ);
  const doorY = (sill + bottom) / 2;
  const doorHeight = sill - bottom - 0.64;
  box(iron, 0, doorY, front + 0.03, 5.33, doorHeight, 0.07);
  box(enamel, 0, doorY, front + 0.072, 5.22, doorHeight - 0.10, 0.04);
  box(iron, 0, doorY + 0.46, front + 0.10, 1.46, 0.23, 0.04);
  box(brass, 0, doorY + 0.55, front + 0.13, 1.46, 0.08, 0.09);
  box(iron, 0, crownY - 0.22, ceilingZ, width, 0.22, ceilingDepth);
  box(enamel, 0, crownY + 0.12, ceilingZ, width + 0.24, 0.49, ceilingDepth + 0.08);
  box(porcelain, 0, crownY + 0.39, ceilingZ, width + 0.26, 0.11, ceilingDepth + 0.10);
  box(enamel, 0, crownY - 0.10, windowZ + 0.13, width, 0.92, 0.35);
  box(brass, 0, crownY - 0.54, windowZ + 0.16, width, 0.08, 0.38);
  for (const side of [-1, 1]) {
    const x = side * halfWidth;
    for (const zz of [rearZ, windowZ]) {
      box(porcelain, x, (crownY + sill) / 2, zz, 0.21, crownY - sill, 0.28);
      box(brass, x - side * 0.13, (crownY + sill) / 2, zz, 0.06, crownY - sill, 0.18);
    }
    box(iron, x, (crownY + sill) / 2, windowZ + 0.15, 0.105, crownY - sill - 0.95, 0.03);
    for (let i = 0; i < 5; i++) {
      box(iron, side * (3.94 + 0.41 * i), crownY - 0.08, windowZ + 0.315, 0.24, 0.10, 0.034);
    }
    const pane = new THREE.PlaneGeometry(windowZ - rearZ, crownY - sill - 0.5);
    pane.rotateY(Math.PI / 2);
    part(pane, windowGlass, x, (crownY + sill - 0.5) / 2, ceilingZ);
    // Opaque lower flanks conceal the cabinet internals. The glazing above
    // them keeps all three draws visible when looking across the playfield.
    box(enamel, x, sill + 1.05, ceilingZ, 0.20, 2.10, ceilingDepth);
    box(brass, x, sill + 2.12, ceilingZ, 0.22, 0.055, ceilingDepth);
    box(enamel, x, (sill + crownY) / 2, rearZ + 0.76, 0.23, crownY - sill, 1.54);
    box(porcelain, x, crownY - 0.40, ceilingZ, 0.22, 0.68, ceilingDepth);
    box(iron, side * (halfWidth - 0.29), 5.0, z + 0.05, 0.33, 4.80, 0.40);
    for (let j = 0; j < 7; j++) {
      box(copper, side * (halfWidth - 0.29), 3.32 + j * 0.48, z + 0.27, 0.24, 0.085, 0.04);
    }
    // Mirror the mounting bars and jewel lamps across both gallery windows.
    for (let i = 0; i < 6; i++) {
      const stationZ = -6.9 + 2.51 * i;
      const ribX = side * (halfWidth - 0.06);
      part(new THREE.CylinderGeometry(0.055, 0.06, 10.88, 10), brass, ribX, 5.15, stationZ);
      for (let j = 0; j < 7; j++) {
        part(new THREE.SphereGeometry(0.069, 8, 5), j % 3 ? emberLight : glass, ribX - side * 0.05, 1.43 + j * 1.365, stationZ);
      }
      for (const y of [0.35, 9.86]) part(new THREE.CylinderGeometry(0.12, 0.13, 0.34, 8), copper, ribX, y, stationZ);
    }
    // Inset service doors and louvres on the operator's side of the cabinet.
    box(iron, side * 4.65, doorY, front + 0.025, 3.12, doorHeight, 0.065);
    box(enamel, side * 4.65, doorY, front + 0.066, 3.03, doorHeight - 0.08, 0.04);
    for (let j = 0; j < 3; j++) box(iron, side * 4.65, doorY + 0.32 - 0.17 * j, front + 0.09, 1.67, 0.065, 0.032);
    box(brass, side * 5.94, doorY + 0.10, front + 0.096, 0.095, 0.16, 0.04);
    // Shoulders enclose both outer bays down to the common chassis.
    const wingWidth = 3.82;
    const deckFront = TRAY_FRONT_Z + 0.1;
    box(enamel, side * wingX, sill + 0.25, (rearZ + deckFront) / 2, wingWidth, 0.5, deckFront - rearZ);
    box(porcelain, side * wingX, sill + 0.49, (windowZ + deckFront) / 2, wingWidth + 0.04, 0.12, deckFront - windowZ);
    box(enamel, side * wingX, sill + 0.56, (windowZ + deckFront) / 2, 2.92, 0.04, 1.24);
    for (let j = 0; j < 3; j++) box(brass, side * wingX, sill + 0.59, windowZ + 0.68 + j * 0.24, 1.69, 0.025, 0.032);
  }
  part(new THREE.PlaneGeometry(width - 0.22, crownY - sill - 0.56), windowGlass,
    0, (crownY + sill - 0.56) / 2, windowZ);
  // Each mechanism sits on an inset shelf with room around its visible rails.
  function shelf(x: number, back: number, end: number, top: number, light: THREE.Material) {
    const lowerDeck = sill + 0.5;
    const capBottom = top - 0.17;
    box(enamel, x, (lowerDeck + capBottom) / 2, (back + end) / 2, 3.82, capBottom - lowerDeck, end - back);
    box(iron, x, top - 0.085, (back + end) / 2, 3.86, 0.17, end - back + 0.04);
    box(brass, x, capBottom, end + 0.035, 3.82, 0.055, 0.065);
    box(light, x, top - 0.082, end + 0.035, 2.78, 0.054, 0.04);
    for (const side of [-1, 1]) {
      box(porcelain, x + side * 1.69, top - 0.082, end + 0.035, 0.18, 0.068, 0.04);
    }
  }
  for (const { id, x, back, end, top } of STATION_SHELVES) shelf(x, back, end, top, id === 'ember' ? emberLight : glass);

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
  for (const s of [-1,1]) {
    box(enamel,ember.x+s*0.81,ember.y-1.18,ember.z-0.52,0.22,0.94,0.46);
    box(brass,ember.x+s*0.81,ember.y-1.56,ember.z-0.06,0.40,0.15,0.65);
  }
  for (const mount of [star]) {
    const {x,y,z} = mount;
    // Stationary bearing collar ends below the tilted table and the physical sockets.
    for (const [r,dy,h,material] of [[1.46, -0.44, 0.59, enamel], [1.49,-0.54,0.065,brass], [1.50,-0.68,0.077,copper]] as const) {
      part(new THREE.CylinderGeometry(r,r,h,64),material,x,y+dy,z);
    }
  }
  // Illuminated, printed backing beyond the side glass. All panes share one atlas.
  const atlas = atlasMap();
  const backing = new THREE.MeshBasicMaterial({ map: atlas, side: THREE.DoubleSide, toneMapped: false });
  for (const side of [-1,1]) {
    const wall = new THREE.PlaneGeometry(ceilingDepth,10.6).rotateY(-side * Math.PI / 2);
    part(wall, backing, side * (halfWidth + 0.03), 5.25, ceilingZ);
  }
  // The underside of the canopy fills the upper field in a portrait screen close-up.
  part(new THREE.PlaneGeometry(width - 0.3, ceilingDepth - 0.2), backing, 0, crownY - 0.35, ceilingZ, 0, Math.PI / 2);
  for (const zz of [-7.4,-5.9,-2.8,0.6,4]) {
    box(brass, 0, crownY - 0.40, zz, width - 0.24, 0.05, 0.085);
    for (const x of [-3.85, 3.85]) box(glass, x, crownY - 0.44, zz, 1.24, 0.04, 0.053);
  }
  const horizon = new THREE.MeshBasicMaterial({ map: atlas, color: 0x69778c, toneMapped: false });
  part(new THREE.PlaneGeometry(14.6,20), horizon, 0, 7.4, rearZ - 1.6);
  // A miniature armillary sphere in the unused forward bay, outside the ball paths.
  const pedestalZ = 5.39;
  const baseY = sill + 0.50;
  const dialY = -0.12;
  part(new THREE.CylinderGeometry(1.39,1.54,dialY-baseY,56), iron, wingX,(baseY+dialY)/2,pedestalZ);
  for (const r of [0.49,0.57,0.92,1.30,1.38]) {
    part(new THREE.TorusGeometry(r,0.022,6,64),brass,wingX,dialY+0.014,pedestalZ,0,Math.PI/2);
  }
  for (const y of [dialY-0.1,baseY+0.09]) {
    part(new THREE.CylinderGeometry(1.54,1.54,0.078,48),brass,wingX,y,pedestalZ);
  }
  for (let j=0;j<40;j++) {
    const angle = j*Math.PI/20;
    const marking = new THREE.BoxGeometry(0.033,0.036,j%5?0.10:0.25).rotateY(angle);
    part(marking,j%5?brass:glass,wingX+1.12*Math.sin(angle),dialY+0.019,pedestalZ+1.12*Math.cos(angle));
  }
  const sphere = new THREE.Group();
  sphere.position.set(wingX,dialY+0.77,pedestalZ);
  part(new THREE.CylinderGeometry(0.12,0.29,0.77,16),brass,wingX,dialY+0.385,pedestalZ);
  part(new THREE.SphereGeometry(0.23,20,14),glass,wingX,dialY+0.77,pedestalZ);
  const hoops = [0.48,0.60,0.72].map((r,i) =>
    new THREE.TorusGeometry(r,0.032,6,52).rotateX(i*0.8).rotateZ(-0.6+i*0.63));
  sphere.add(new THREE.Mesh(mergeGeometries(hoops)!,brass));
  hoops.forEach(g => g.dispose());
  group.add(sphere);
  for (const [material, pieces] of castings) {
    const mesh = new THREE.Mesh(mergeGeometries(pieces)!, material);
    group.add(mesh);
    for (const piece of pieces) piece.dispose();
  }
  const plaqueMap = new THREE.CanvasTexture(observatoryPlate());
  plaqueMap.colorSpace = THREE.SRGBColorSpace;
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(7.72, 0.76),
    new THREE.MeshBasicMaterial({ map: plaqueMap, toneMapped: false }));
  plaque.position.set(0, crownY - 0.075, windowZ + 0.33);
  group.add(plaque);
  return { group, lensMap: lights.map, updateLights(show: Parameters<typeof lights.update>[0]) {
    lights.update(show);
    if (!show.steady) sphere.rotation.y = show.time * 0.38;
  }, disposeTextures() { atlas.dispose(); brassMap.dispose(); plaqueMap.dispose(); lights.map.dispose(); } };
}
