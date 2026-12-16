import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bumpers, FORGE, forgeAward, forgeMesh, wells, type Forge } from './Forge';

const tau = Math.PI * 2;
type Ink = CanvasRenderingContext2D;
const brass = '#ffd97c', mint = '#76ffe2', ivory = '#fff3d2';

function texture(size: number, paint: (c: Ink) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(size / 2, size / 2);
  paint(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function ring(c: Ink, x: number, y: number, r: number, color: string, width: number) {
  c.beginPath(); c.arc(x, y, r, 0, tau);
  c.lineWidth = width; c.strokeStyle = color; c.stroke();
}

function face(c: Ink) {
  const gold = c.createRadialGradient(0, 0, 65, 0, 0, 384);
  for (const [t, color] of [[0, '#bc4827'], [0.4, '#762e2d'], [0.82, '#3a1825'], [0.88, '#d59a4f'], [1, '#432531']] as const) {
    gold.addColorStop(t, color);
  }
  c.fillStyle = gold; c.fillRect(-384, -384, 768, 768);
  for (const r of [91, 99, 143, 152, 321, 330, 360, 374]) ring(c, 0, 0, r, brass, 2);
  for (let i = 0; i < 64; i++) {
    c.rotate(tau / 64);
    c.fillStyle = i % 4 ? '#efb95c' : '#fff4c7';
    c.fillRect(-3, 335, 6, 18);
    if (i % 8 === 4) {
      c.fillRect(-2, 104, 4, 198);
      c.save(); c.translate(0, 210); c.rotate(Math.PI / 4);
      c.fillRect(-10, -10, 20, 20); c.restore();
    }
  }
  for (const [i, w] of wells.entries()) {
    const x = w.x * 384 / FORGE.rim, z = w.z * 384 / FORGE.rim;
    const color = !w.award ? mint : i ? '#ffbf64' : '#fff587';
    ring(c, x, z, 81, '#241523', 16);
    ring(c, x, z, 80, color, 7);
    ring(c, x, z, 89, color, 2);
  }
}

function labelMap(label: string) {
  return texture(128, c => {
    const bonus = label === '+1', jp = label === 'JP';
    const color = jp ? '#fff695' : bonus ? mint : ivory;
    c.fillStyle = jp ? '#ca3909' : bonus ? '#005751' : '#161629';
    c.fillRect(-64, -64, 128, 128);
    ring(c, 0, 0, 59, color, 5);
    c.textAlign = 'center'; c.fillStyle = color;
    c.font = '1000 70px system-ui'; c.fillText(label, 0, 25, 105);
  });
}

const standard = (color: number, metalness = 0.46, roughness = 0.3) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });

function hoop(radius: number, y: number, thickness = 0.035) {
  return new THREE.TorusGeometry(radius, thickness, 6, 64).rotateX(-Math.PI / 2).translate(0, y, 0);
}

// Local x/z is the Rapier deck. The screen uses a second view of these meshes,
// with the same geometry, materials and ball poses. It never runs a second draw.
export class ForgeView {
  readonly machine = new THREE.Group();
  readonly monitor = new THREE.Group();
  private readonly rotor = new THREE.Group();
  private readonly labels: THREE.Mesh[] = [];
  private readonly seated: THREE.Mesh[] = [];
  private readonly moving: THREE.Mesh[] = [];
  private readonly shadows: THREE.Mesh[] = [];
  private readonly mirrors: [THREE.Object3D, THREE.Object3D][] = [];
  private readonly flare = new THREE.Mesh(new THREE.RingGeometry(0.39, 0.425, 40),
    new THREE.MeshBasicMaterial({ color: 0xfff399, transparent: true, toneMapped: false, depthWrite: false }));
  private lastHit = -10;
  private count = 0;

  constructor(pixel: number) {
    const assembly = new THREE.Group();
    const gold = standard(0xf2b84c, 0.63);
    const enamel = standard(0x173348);
    const lamp = new THREE.MeshBasicMaterial({ color: 0xffdc70, toneMapped: false });
    const { vertices, indices, glassStart, glassEnd } = forgeMesh();
    const deck = new THREE.BufferGeometry();
    deck.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    deck.setIndex(new THREE.BufferAttribute(indices, 1));
    const uv = [];
    for (let i = 0; i < vertices.length; i += 3) {
      uv.push(0.5 + vertices[i]! / (2 * FORGE.rim), 0.5 - vertices[i+2]! / (2 * FORGE.rim));
    }
    deck.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    deck.computeVertexNormals();
    deck.addGroup(0, glassStart, 0);
    deck.addGroup(glassStart, glassEnd - glassStart, 1);
    deck.addGroup(glassEnd, indices.length - glassEnd, 2);
    const plate = new THREE.MeshStandardMaterial({ map: texture(768, face), metalness: 0.25, roughness: 0.47 });
    const glass = new THREE.MeshBasicMaterial({ color: 0x99eaff, transparent: true, opacity: 0.055,
      depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    const casting = new THREE.Mesh(deck, [plate, glass, standard(0x683324)]);
    this.rotor.add(casting);
    assembly.add(this.rotor);
    const shell = new THREE.CylinderGeometry(1.90, 1.82, 1.08, 64, 1, true).translate(0, -0.03, 0);
    assembly.add(new THREE.Mesh(shell, enamel));
    assembly.add(new THREE.Mesh(new THREE.RingGeometry(1.77, 1.92, 64)
      .rotateX(-Math.PI/2).translate(0, 0.578, 0), gold));
    assembly.add(new THREE.Mesh(mergeGeometries([hoop(1.91, 0.54, 0.07), hoop(1.89, -0.42, 0.065),
      hoop(1.85, -0.56), ...bumpers.map(b => new THREE.SphereGeometry(b.radius, 14, 10).translate(b.x,b.y,b.z))]), gold));
    assembly.add(new THREE.Mesh(mergeGeometries([hoop(1.80, 0.58, 0.037), hoop(1.907, 0.37, 0.028),
      hoop(1.91, -0.29), ...bumpers.map(b => hoop(0.109, 0.128, 0.022).translate(b.x, b.y, b.z))]), lamp));
    const marble = new THREE.SphereGeometry(FORGE.radius, 24, 16);
    const active = standard(0xfff9da, 0.12, 0.17);
    active.emissive.setHex(0x85603c);
    const occupied = standard(0x38cbea, 0.33, 0.2);
    occupied.emissive.setHex(0x064558);
    const sun = standard(0xffbe31, 0.38, 0.19);
    sun.emissive.setHex(0xc35404);
    const disc = new THREE.CircleGeometry(0.291, 32).rotateX(-Math.PI / 2);
    const inks = new Map<string, THREE.Material>();
    for (const [i, w] of wells.entries()) {
      if (!inks.has(w.label)) inks.set(w.label, new THREE.MeshBasicMaterial({ map: labelMap(w.label), toneMapped: false }));
      const label = new THREE.Mesh(disc, inks.get(w.label));
      label.position.set(w.x, -0.022, w.z);
      this.labels.push(label);
      const seated = new THREE.Mesh(marble, i === 0 ? sun : occupied);
      seated.position.set(w.x, FORGE.seat, w.z);
      seated.visible = false;
      this.seated.push(seated);
      this.rotor.add(label, seated);
    }
    this.flare.rotation.x = -Math.PI / 2;
    this.flare.visible = false;
    this.rotor.add(this.flare);
    const shade = new THREE.MeshBasicMaterial({ map: texture(64, c => {
      const gradient = c.createRadialGradient(0, 0, 0, 0, 0, 32);
      gradient.addColorStop(0, '#06001be6'); gradient.addColorStop(1, '#06001b00');
      c.fillStyle = gradient; c.fillRect(-32,-32,64,64);
    }), transparent: true, depthWrite: false });
    for (let i = 0; i < FORGE.initial + wells.filter(w => !w.award).length; i++) {
      const ball = new THREE.Mesh(marble, active);
      const shadow = new THREE.Mesh(disc, shade);
      ball.visible = shadow.visible = false;
      this.moving.push(ball); this.shadows.push(shadow);
      assembly.add(shadow, ball);
    }
    this.machine.add(assembly);
    this.machine.rotation.x = FORGE.tilt;
    const projection = assembly.clone(true);
    projection.rotation.x = 1.16;
    this.monitor.add(projection);
    this.monitor.position.set(169 * pixel, 12 * pixel, 0.36);
    this.monitor.scale.set(113 * pixel, 113 * pixel, 0.14);
    this.monitor.visible = false;
    const originals: THREE.Object3D[] = [];
    assembly.traverse(o => originals.push(o));
    let i = 0;
    // The raised glass belongs on the cabinet. Omit it from the close-up so
    // the lip stays inside the physical display frame, even in profile.
    const invisible = new THREE.MeshBasicMaterial({ visible: false });
    projection.traverse(copy => {
      const original = originals[i++]!;
      if (original === casting && copy instanceof THREE.Mesh) {
        copy.material = [plate, invisible, casting.material[2]];
      }
      if (original !== assembly) this.mirrors.push([original, copy]);
    });

    // Chute and brass suspension are on the cabinet only, clear of the monitor.
    const { x, y, z } = FORGE.release;
    this.machine.add(new THREE.Mesh(mergeGeometries([
      new THREE.CylinderGeometry(0.35, 0.35, 0.64, 24, 1, true).translate(x,y+0.55,z),
      new THREE.CylinderGeometry(0.065, 0.065, 2.9, 10).translate(x,1.52,-1.94),
      new THREE.BoxGeometry(0.14,0.12,0.91).translate(x,2.93,-1.52),
      hoop(0.36, y+0.26, 0.05).translate(x,0,z), hoop(1.79,3.1,0.024),
      ...[-1,1].map(side => new THREE.CylinderGeometry(0.025, 0.025, 2.56, 8).translate(side*1.78,1.82,0)),
    ]), gold));
    this.machine.add(new THREE.Mesh(hoop(0.36, y+0.36, 0.03).translate(x,0,z), lamp));
  }

  update(board?: Forge, steady = false) {
    const angle = board?.angle ?? 0;
    this.rotor.rotation.y = -angle;
    const hits = board?.landings ?? [];
    for (const [i, label] of this.labels.entries()) {
      label.rotation.y = angle;
      this.seated[i]!.visible = hits.includes(i);
      label.visible = !this.seated[i]!.visible;
    }
    for (const [i, ball] of this.moving.entries()) {
      const p = board?.position(i), shadow = this.shadows[i]!;
      ball.visible = shadow.visible = !!p;
      if (!p) continue;
      ball.position.set(p.x, p.y, p.z);
      shadow.position.set(p.x, 0.014, p.z);
      shadow.scale.setScalar(1 + 0.24 * p.y);
    }
    if (this.count !== hits.length) {
      this.count = hits.length;
      this.lastHit = board?.seconds ?? -10;
    }
    const age = board ? board.seconds - this.lastHit : 10;
    this.flare.visible = !steady && hits.length > 0 && age < 0.8;
    if (this.flare.visible) {
      const well = wells[hits.at(-1)!]!;
      this.flare.position.set(well.x, 0.035, well.z);
      this.flare.material.opacity = 1 - age / 0.8;
      this.flare.scale.setScalar(1 + age * 0.45);
    }
    this.monitor.visible = !!board;
    if (!board) return;
    for (const [original, copy] of this.mirrors) {
      copy.visible = original.visible;
      if (copy.visible) {
        copy.position.copy(original.position);
        copy.quaternion.copy(original.quaternion);
        copy.scale.copy(original.scale);
      }
    }
  }

  dispose() {
    const maps = new Set<THREE.Texture>();
    this.machine.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const mat of [o.material].flat()) if (mat.map) maps.add(mat.map);
    });
    maps.forEach(map => map.dispose());
  }
}

export function paintForge(c: Ink, board: Forge, pending: string, paused: boolean) {
  const { total, jackpot, shots } = board.score;
  const hits = board.landings, last = hits.at(-1);
  c.save();
  const bg = c.createRadialGradient(686, 269, 60, 686, 269, 560);
  bg.addColorStop(0, '#8c4624'); bg.addColorStop(0.55, '#341a22'); bg.addColorStop(1, '#0a1c28');
  c.fillStyle = bg; c.fillRect(0, 0, 1024, 576);
  for (let i = 0; i < 48; i++) {
    c.save(); c.translate(689, 282); c.rotate(i * tau / 48);
    c.fillStyle = '#fcc6563a'; c.fillRect(-1, 216, 3, i % 3 ? 28 : 48); c.restore();
  }
  ring(c, 689, 282, 245, '#ae7139', 2);
  for (const sign of [-1, 1]) {
    c.fillStyle = '#dfaf66';
    c.fillRect(214 + sign * 100, 48, sign * 72, 2);
    c.save(); c.translate(214 + sign * 172, 49); c.rotate(Math.PI / 4);
    c.fillRect(-4, -4, 8, 8); c.restore();
  }
  c.textAlign = 'center';
  function text(value: string, x: number, y: number, size: number, color = ivory, width = 380) {
    c.fillStyle = color; c.font = 'bold ' + size + 'px system-ui,sans-serif';
    c.fillText(value, x, y, width);
  }
  text(paused ? '机台暂停' : '遗 迹 铸 造 所', 214, 58, 24, brass);
  text('星 炉  JP', 214, 128, 66);
  text((jackpot ? '中央命中  +' : '中央  JP  +') + board.central, 214, 179, 34, brass);
  c.fillStyle = '#153342'; c.fillRect(36,207,356,108);
  text('已落槽  ' + hits.length + ' / ' + shots, 214, 247, 30);
  for (let i = 0; i < shots; i++) {
    const x = 214 + (i - (shots - 1) / 2) * 52;
    ring(c, x, 281, 19, i < hits.length ? brass : i < board.released ? mint : '#7597a6', 3);
    if (i < hits.length) text(wells[hits[i]!]!.label, x, 289, 20, brass, 33);
    else if (i < board.released) text('●', x, 288, 20, mint);
  }
  text(board.finished ? '全数入槽' : last === undefined ? '绿色 +1  追加一球'
    : !wells[last]!.award ? '追加一球' : '入槽  +' + forgeAward(last, board.central) + ' 球', 214, 366, 34, mint);
  text(total ? 'WIN  ' + total : '等 待 入 槽', 214, 447, total ? 62 : 43, brass);
  text(board.finished ? '即将从上轨发奖' : '待投 ' + (shots - board.released) + '  ·  盘中 ' + board.airborne, 214, 489, 26);
  c.fillStyle = '#0b1925';
  c.fillRect(20, 524, 984, 43);
  text(pending || '弹力球入槽后占位    ·    奖球推出正面才入账', 512, 555, 25, '#daeddf', 938);
  c.restore();
}
