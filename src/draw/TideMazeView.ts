import * as THREE from 'three';
import { PANEL_HEIGHT, PANEL_WIDTH } from '../art/observatory';
import { jewel } from '../art/relics';
import { TIDE, tideLanding, type TideMaze, type TideRound } from './TideMaze';

type Ink = CanvasRenderingContext2D;
const center = 675, base = 450, scale = 60;
const u = (x: number) => center + scale * x;
const v = (y: number) => base - scale * y;
const gold = '#ffdb89', mint = '#89ffe3';
const tau = Math.PI * 2;

// The backdrop is part of the cached cabinet readout. Only the five pivots and ball move.
export function paintTide(c: Ink, state: TideRound, slot: number | undefined, pending: string, paused: boolean) {
  c.save();
  c.textAlign = 'center';
  const label = (text: string, x: number, y: number, size: number, color: string, width = 304) => {
    c.fillStyle = color;
    c.font = 'bold ' + size + 'px system-ui, sans-serif';
    c.fillText(text, x, y, width);
  };
  const landed = slot === undefined ? undefined : tideLanding(state, slot);
  const total = landed?.total ?? state.bank * state.multiplier;
  const end = landed && !landed.next;
  c.fillStyle = '#0d1c29';
  c.fillRect(22, 454, 330, 30);
  label(paused ? '机台暂停' : '遗 迹 水 道', 182, 65, 24, mint);
  c.fillStyle = '#fff0c0';
  c.font = 'bold 59px "Songti SC", serif';
  c.fillText(TIDE.name, 182, 140);
  for (let i = 1; i <= 3; i++) {
    const x = 182 + 79 * (i - 2);
    const lit = i <= state.round;
    c.fillStyle = lit ? gold : '#406475';
    if (i > 1) c.fillRect(x - 55, 193, 30, 4);
    c.beginPath(); c.arc(x, 195, 24, 0, tau); c.fill();
    label(String(i), x, 205, 28, lit ? '#222037' : '#a3c4d7');
  }
  label((end ? '本局合计' : '已收集') + (state.multiplier === 2 ? '  ×2' : ''), 182, 281, 30, mint);
  label(String(total), 182, 368, 94, gold);
  label(landed ? (landed.next ? '水门开启' : '上轨发奖') : (state.round === 3 ? '金槽大奖' : '金槽续轮'), 182, 429, 39, '#fff1ca');
  const hint = landed ? '本轮 +' + landed.value * state.multiplier + ' 球' : state.round === 3 ? '末轮落槽后结算' : '其他槽直接结算';
  label(hint, 182, 477, 28, '#bddfef');
  label('待处理　' + (pending || '暂无'), 512, 548, 24, '#c3dedc', 918);

  const left = u(-5), top = v(TIDE.height);
  const lagoon = c.createLinearGradient(0, top, 0, base);
  lagoon.addColorStop(0, '#112840'); lagoon.addColorStop(0.6, '#085065'); lagoon.addColorStop(1, '#112037');
  c.fillStyle = lagoon;
  c.fillRect(left, top, 600, base - top);
  c.save();
  c.beginPath(); c.rect(left, top, 600, base - top); c.clip();
  // Engraved tide gauge, radial ticks and contour lines behind the moving metalwork.
  c.translate(center, v(TIDE.peg.y));
  c.strokeStyle = '#89ebd52b'; c.lineWidth = 2;
  for (const radius of [37, 68, 74, 128, 184, 191, 240, 287]) {
    c.beginPath(); c.arc(0, 0, radius, 0, tau); c.stroke();
  }
  for (let i = 0; i < 72; i++) {
    c.rotate(tau / 72);
    c.fillStyle = i % 6 ? '#68e0dd40' : '#ffdb8966';
    c.fillRect(-1, 169, 2, i % 6 ? 8 : 16);
    if (!(i % 6)) c.fillRect(-1, 80, 2, 41);
  }
  c.restore();
  for (let i = 0; i < 5; i++) {
    c.beginPath();
    for (let x = 0; x <= 600; x += 5) c.lineTo(left + x, 337 + i * 10 + 6 * Math.sin(x / 38 + i / 3));
    c.strokeStyle = '#91ece730'; c.lineWidth = 2; c.stroke();
  }
  c.strokeStyle = '#b18249'; c.lineWidth = 5; c.strokeRect(left - 4, top - 4, 608, 487);
  c.strokeStyle = '#ffe298'; c.lineWidth = 2; c.strokeRect(left - 8, top - 8, 616, 495);
  for (const x of [left - 5, left + 605]) for (const y of [top - 5, 512]) jewel(c, x, y, 6, '#e28e2e');
  // Bolted compass at the centre distinguishes the fixed deflector from the live ball.
  c.save();
  c.translate(u(TIDE.peg.x), v(TIDE.peg.y));
  c.fillStyle = '#142338'; c.strokeStyle = mint; c.lineWidth = 3;
  c.beginPath(); c.arc(0, 0, scale * TIDE.peg.radius, 0, tau); c.fill(); c.stroke();
  c.fillStyle = gold; c.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 4 : 11;
    c.lineTo(r * Math.cos(i * tau / 8), r * Math.sin(i * tau / 8));
  }
  c.closePath(); c.fill(); c.restore();
  TIDE.payouts[state.round].forEach((amount, i) => {
    const x = u(TIDE.boundaries[i]!), right = u(TIDE.boundaries[i + 1]!);
    const mid = (x + right) / 2, hit = slot === i;
    const tint = i === 3 ? gold : i % 2 ? '#8bdafa' : mint;
    c.fillStyle = hit ? '#ffb53a' : i === 3 ? '#986037' : i % 2 ? '#16354d' : '#145057';
    c.fillRect(x, base, right - x, 59);
    c.fillStyle = hit ? '#ffc45370' : tint + '24';
    c.fillRect(x, v(TIDE.dividerTop), right - x, TIDE.dividerTop * scale);
    c.fillStyle = hit ? '#fff3a4' : tint;
    c.fillRect(x + 2, base, right - x - 4, 4);
    label(String(amount), mid, 494, 37, hit ? '#351a12' : i === 3 ? '#fff9b7' : tint, right - x - 5);
    if (i > 0) {
      c.lineCap = 'round'; c.lineWidth = 2 * TIDE.dividerRadius * scale; c.strokeStyle = '#fcd291';
      c.beginPath(); c.moveTo(x, base); c.lineTo(x, v(TIDE.dividerTop)); c.stroke();
    }
  });
  c.restore();
}

function plate(width: number, height: number, paint: (c: Ink) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2); ctx.translate(width / 2, height / 2);
  paint(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
}

export class TideMazeView {
  readonly group = new THREE.Group();
  private readonly wake = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 10),
    new THREE.MeshBasicMaterial({ color: 0xffca78, transparent: true, opacity: 0.46, depthWrite: false, fog: false, toneMapped: false }), 10);
  private readonly track = Array.from({ length: 10 }, () => new THREE.Vector2());
  private readonly pose = new THREE.Matrix4();
  private lastPoint = 0;
  private readonly arms = TIDE.rails.map(({ x, y, span }) => {
    const reach = span * scale / 2;
    const mesh = plate(Math.ceil(span * scale) + 28, 40, c => {
      c.lineCap = 'round';
      for (const [w, color] of [[15, '#142235'], [11, '#cd7d36'], [7, '#ffe599'], [3, '#fffcda']] as const) {
        c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(-reach, 0); c.lineTo(reach, 0); c.stroke();
      }
      for (const sign of [-1, 1]) jewel(c, sign * reach, 0, 5, '#ff9937');
      c.fillStyle = '#bd843e';
      for (let i = 0; i < 10; i++) { c.rotate(tau / 10); c.fillRect(-3, -16, 6, 9); }
      jewel(c, 0, 0, 12, '#ca7526');
    });
    mesh.position.set(u(x), -v(y), 0);
    return mesh;
  });
  private readonly ball = plate(88, 88, c => {
    const glow = c.createRadialGradient(0, 0, 10, 0, 0, 43);
    glow.addColorStop(0, '#ffab49'); glow.addColorStop(1, '#f65e1800');
    c.fillStyle = glow; c.fillRect(-44, -44, 88, 88);
    jewel(c, 0, 0, TIDE.radius * scale, '#ff662d');
  });

  constructor(pixel: number) {
    this.group.name = '潮汐迷宫';
    this.group.position.set(-PANEL_WIDTH / 2 * pixel, PANEL_HEIGHT / 2 * pixel, 0.012);
    this.group.scale.setScalar(pixel);
    this.ball.name = '潮汐抽选球';
    this.ball.renderOrder = 1;
    this.wake.frustumCulled = false;
    this.wake.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(...this.arms, this.wake, this.ball);
  }

  update(maze: TideMaze, still: boolean) {
    const { x, y } = maze.position;
    this.ball.position.set(u(x), -v(y), 1);
    this.arms.forEach((mesh, i) => { mesh.rotation.z = maze.angles[i]!; });
    this.wake.visible = !still && maze.slot === undefined;
    if (maze.seconds === 0) {
      this.lastPoint = 0;
      this.wake.count = 0;
    }
    if (!this.wake.visible || maze.seconds - this.lastPoint < 1 / 35) return;
    this.lastPoint = maze.seconds;
    this.wake.count = Math.min(this.track.length, this.wake.count + 1);
    for (let i = this.wake.count - 1; i >= 0; i--) {
      const point = this.track[i]!;
      if (i) point.copy(this.track[i - 1]!);
      else point.set(u(x), -v(y));
      const r = 9 - 0.85 * i;
      this.wake.setMatrixAt(i, this.pose.makeScale(r, r, 1).setPosition(point.x, point.y, 0.5));
    }
    this.wake.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const mesh of [...this.arms, this.ball]) mesh.material.map!.dispose();
  }
}
