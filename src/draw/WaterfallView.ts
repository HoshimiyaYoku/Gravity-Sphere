import * as THREE from 'three';
import { plate } from '../art/displayPlate';
import { PANEL_HEIGHT, PANEL_WIDTH } from '../art/observatory';
import { jewel } from '../art/relics';
import { FALLS, waterfallScore, type Waterfall, type WaterfallState } from './Waterfall';

type Ink = CanvasRenderingContext2D;
const scale = 60;
const xAt = (x: number) => 675 + scale * x;
const yAt = (y: number) => 458 - scale * y;
const sun = '#ffdc7c', ice = '#7fe5ff', pearl = '#fff3d6';
const tau = 2 * Math.PI;
const streams = [-3.28, -1.14, 0, 1.14, 3.28];

function label(c: Ink, text: string, x: number, y: number, size: number, color: string, width = 312) {
  c.fillStyle = color;
  c.font = 'bold ' + size + 'px system-ui, sans-serif';
  c.fillText(text, x, y, width);
}

function readout(c: Ink, state: WaterfallState, gold: boolean, paused: boolean) {
  const { base, factor, total } = waterfallScore(state);
  const accent = gold ? sun : ice;
  const x = 184;
  c.fillStyle = '#0d1c29';
  c.fillRect(22, 376, 339, 123);
  label(c, paused ? '机台暂停' : '遗 迹 引 水 轮', x, 58, 23, accent);
  c.font = 'bold 60px "Songti SC", serif';
  c.fillStyle = pearl; c.fillText(FALLS.name, x, 129);
  for (let i = 0; i < FALLS.sources.length; i++) {
    const cx = x + (i - 2) * 60;
    const slot = state.blueSlots[i];
    const filled = slot !== undefined;
    c.save();
    c.translate(cx, 191);
    c.beginPath(); c.moveTo(0, -39);
    c.bezierCurveTo(2, -30, 24, -12, 24, 2);
    c.arc(0, 2, 24, 0, Math.PI);
    c.bezierCurveTo(-24, -12, -2, -30, 0, -39);
    c.fillStyle = filled ? '#146e9d' : '#0e263c'; c.fill();
    c.strokeStyle = filled ? ice : '#44607c'; c.lineWidth = 3; c.stroke();
    label(c, filled ? String(FALLS.values[slot]) : '·', 0, 12, 30, filled ? '#fffad7' : '#83a5ba');
    c.restore();
  }
  const bonus = state.bonus === 2 ? '  ·  开局 ×2' : '';
  label(c, (total ? '合计球数' : '基础球数') + bonus, x, 271, 29, accent);
  label(c, String(total ?? base), x, 367, 100, total ? sun : pearl);
  c.fillStyle = accent; c.fillRect(72, 389, 224, 3);
  label(c, total ? '金球 ×' + factor : gold ? '金球定倍率' : '蓝球攒球数', x, 447, 40, accent);
  const line = total ? base + ' × ' + factor + (state.bonus === 2 ? ' × 2' : '') + ' = ' + total
    : gold ? '金槽可得 ' + base * Math.max(...FALLS.factors) * state.bonus + ' 球'
    : state.blueSlots.length === FALLS.sources.length ? '水轮蓄满，金球就位' : '已接 ' + state.blueSlots.length + ' / 5 颗';
  label(c, line, x, 496, 28, pearl);
}

function aqueduct(c: Ink, gold: boolean) {
  const left = xAt(-5), top = yAt(FALLS.height);
  const sky = c.createLinearGradient(0, top, 0, yAt(0));
  sky.addColorStop(0, gold ? '#50233e' : '#1c1748');
  sky.addColorStop(0.5, gold ? '#613356' : '#14376a');
  sky.addColorStop(1, '#07152d');
  c.fillStyle = sky; c.fillRect(left, top, 600, yAt(0) - top);
  for (const x of streams) {
    const cx = xAt(x);
    const width = x === 0 ? 45 : 32;
    const bright = gold && x === 0;
    const water = c.createLinearGradient(cx - width, 0, cx + width, 0);
    water.addColorStop(0, '#123a6500');
    water.addColorStop(0.5, bright ? '#ffc54c73' : '#34dffd45');
    water.addColorStop(1, '#12416900');
    c.fillStyle = water; c.fillRect(cx - width, top, width * 2, yAt(1) - top);
    c.fillStyle = bright ? '#ffe89d' : '#91cdd1';
    c.fillRect(cx - 20, top, 40, 5);
    c.fillRect(cx - 13, top + 5, 26, 4);
    for (const side of [-1, 1]) {
      c.fillStyle = bright ? '#ffc5596e' : '#80d8ff36';
      c.fillRect(cx + side * width * 0.52, top + 9, 2, yAt(1) - top - 9);
    }
  }
  for (const wheel of FALLS.wheels) {
    c.save(); c.translate(xAt(wheel.x), yAt(wheel.y));
    for (const r of [83, 88, 106]) {
      c.beginPath(); c.arc(0, 0, r, 0, tau); c.strokeStyle = '#86ced45a'; c.lineWidth = 1.5; c.stroke();
    }
    for (let i = 0; i < 48; i++) {
      c.rotate(tau / 48); c.fillStyle = i % 4 ? '#86e2ff65' : '#ffe8a8b3';
      c.fillRect(-1, 92, 2, i % 4 ? 4 : 10);
    }
    c.restore();
  }
  for (const { x, y } of FALLS.pins) {
    const px = xAt(x), py = yAt(y);
    c.beginPath(); c.arc(px, py, scale * FALLS.pinRadius, 0, tau);
    c.fillStyle = '#251c40'; c.fill();
    c.strokeStyle = '#f7c576'; c.lineWidth = 3; c.stroke();
    c.fillStyle = '#f6d48c'; c.fillRect(px - 3, py - 3, 6, 6);
  }
  c.strokeStyle = '#af7040'; c.lineWidth = 5; c.strokeRect(left - 4, top - 4, 608, 503);
  c.strokeStyle = '#ffe1a2'; c.lineWidth = 2; c.strokeRect(left - 8, top - 8, 616, 511);
}

export function paintWaterfall(c: Ink, state: WaterfallState, gold: boolean, pending: string, paused: boolean) {
  c.save();
  c.textAlign = 'center';
  readout(c, state, gold, paused);
  aqueduct(c, gold);
  const hit = gold ? state.goldSlot : state.blueSlots.at(-1);
  const base = yAt(0), top = yAt(FALLS.dividerTop);
  (gold ? FALLS.factors : FALLS.values).forEach((amount, i) => {
    const x = xAt(FALLS.boundaries[i]!);
    const width = xAt(FALLS.boundaries[i + 1]!) - x;
    const center = i === 3;
    const tint = center ? sun : gold ? '#ffd7ba' : ice;
    c.fillStyle = hit === i ? tint : center ? '#995129' : gold ? '#50223d' : '#16335a';
    c.fillRect(x, base, width, 56);
    c.fillStyle = tint + (hit === i ? '9a' : center ? '4a' : '1c');
    c.fillRect(x, top, width, base - top);
    c.fillStyle = tint; c.fillRect(x + 2, base, width - 4, 4);
    if (i > 0) {
      c.lineCap = 'round'; c.lineWidth = 2 * FALLS.dividerRadius * scale;
      c.strokeStyle = '#ffda99'; c.beginPath(); c.moveTo(x, base); c.lineTo(x, top); c.stroke();
    }
    label(c, (gold ? '×' : '+') + amount, x + width / 2, base + 42, 35, hit === i ? '#19223c' : pearl, width - 4);
  });
  label(c, '待处理　' + (pending || '暂无'), 512, 550, 23, '#c6d5ec', 920);
  c.restore();
}

function wheelPlate() {
  return plate(168, 168, c => {
    c.lineCap = 'round';
    for (let i = 0; i < 2 * FALLS.blades; i++) {
      for (const [width, color] of [[16, '#31192a'], [12, '#ce793e'], [8, '#ffe9a0'], [3, '#8c4527']] as const) {
        c.strokeStyle = color; c.lineWidth = width;
        c.beginPath(); c.moveTo(0, 0); c.lineTo(0, scale * FALLS.bladeReach); c.stroke();
      }
      jewel(c, 0, scale * FALLS.bladeReach, 5, '#f3ac43');
      c.rotate(Math.PI / FALLS.blades);
    }
    for (let i = 0; i < 12; i++) {
      c.rotate(tau / 12); c.fillStyle = '#e1984c'; c.fillRect(-4, 11, 8, 12);
    }
    jewel(c, 0, 0, 17, '#e28534');
  });
}

function dropPlate(gold: boolean) {
  return plate(70, 70, c => {
    const light = c.createRadialGradient(0, 0, 10, 0, 0, 34);
    light.addColorStop(0, gold ? '#ffb020' : '#32cdff');
    light.addColorStop(1, '#92dfff00');
    c.fillStyle = light; c.fillRect(-35, -35, 70, 70);
    jewel(c, 0, 0, scale * FALLS.radius, gold ? '#ffb900' : '#17cbff');
  });
}

export class WaterfallView {
  readonly group = new THREE.Group();
  private readonly wheels = FALLS.wheels.map(() => wheelPlate());
  private readonly blue = dropPlate(false);
  private readonly balls = [...FALLS.sources.map(() => this.blue.clone()), dropPlate(true)];
  private readonly flow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0x8cefff, transparent: true, opacity: 0.36, depthWrite: false, toneMapped: false, fog: false }), 55);
  private readonly pose = new THREE.Matrix4();

  constructor(pixel: number) {
    this.group.name = FALLS.name;
    this.group.position.set(-PANEL_WIDTH / 2 * pixel, PANEL_HEIGHT / 2 * pixel, 0.012);
    this.group.scale.setScalar(pixel);
    this.flow.frustumCulled = false;
    this.flow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.wheels.forEach((mesh, i) => {
      const pivot = FALLS.wheels[i]!;
      mesh.position.set(xAt(pivot.x), -yAt(pivot.y), 0);
      mesh.renderOrder = 1;
    });
    for (const ball of this.balls) ball.renderOrder = 2;
    this.group.add(this.flow, ...this.wheels, ...this.balls);
  }

  update(board: Waterfall, still: boolean) {
    this.wheels.forEach((mesh, i) => { mesh.rotation.z = board.angles[i]!; });
    this.balls.forEach((mesh, i) => {
      const hit = board.landings.get(i);
      const point = hit ?? board.position(i);
      const age = hit ? board.seconds - hit.at : 0;
      const last = i === FALLS.sources.length;
      mesh.visible = !!point && (last || age < 0.38);
      mesh.scale.setScalar(still || last ? 1 : Math.max(0, 1 - age / 0.38));
      if (point) mesh.position.set(xAt(point.x), -yAt(point.y), 1);
    });
    this.flow.visible = !still;
    if (still) return;
    this.flow.material.color.setHex(board.gold ? 0xffc469 : 0x91ebff);
    for (let i = 0; i < this.flow.count; i++) {
      const x = xAt(streams[i % streams.length]!) + (i * 23 % 38) - 19;
      const y = 40 + (i * 87 + board.seconds * (108 + i % 4 * 20)) % 345;
      this.flow.setMatrixAt(i, this.pose.makeScale(2, 7 + i % 9, 1).setPosition(x, -y, 0));
    }
    this.flow.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const mesh of [...this.wheels, this.blue, this.balls.at(-1)!]) mesh.material.map!.dispose();
  }
}
