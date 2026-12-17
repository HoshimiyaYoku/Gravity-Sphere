import * as THREE from 'three';
import { PANEL_HEIGHT, PANEL_WIDTH } from '../art/observatory';
import { catchSpark, coffer, expeditionArt, jewel } from '../art/relics';
import { CHEST_DURATION, OPEN_AT, type Trip } from './Expedition';
import { MINI_DRAW_CHARGE, MINI_GAME_BALLS, type MiniGameBall } from './miniGameDraw';
import { loadRewardIcon, supplyIcon, type SupplyReward } from './rewardArt';

type Special = MiniGameBall | 'qualification';
const tokens = { ...MINI_GAME_BALLS, qualification: { label: '资格球', color: 0xffcd45 } };
type Reveal = { title: string; detail: string; win: string; tint: string; supply?: SupplyReward };
const gold = '#ffe698';
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const colorOf = (ball: Special) => '#' + tokens[ball].color.toString(16).padStart(6, '0');

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d')! };
}

// Only the small moving region is updated. The main 1024 x 576 readout stays cached.
function layer(name: string, width: number, height: number, pixel: number, x: number, y: number, z: number) {
  const { canvas, ctx } = surface(width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width * pixel, height * pixel),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
  mesh.name = name;
  mesh.position.set((x - PANEL_WIDTH / 2) * pixel, (PANEL_HEIGHT / 2 - y) * pixel, z);
  mesh.visible = false;
  mesh.renderOrder = Math.round(z * 1000);
  return { mesh, ctx, texture };
}

export class SupplyReceipt {
  readonly group = new THREE.Group();
  private readonly window;
  private readonly marquee;
  private readonly strip;
  private readonly flights;
  private readonly lettering = surface(580, 276);
  private readonly queue: Reveal[] = [];
  private current?: Reveal;
  private age = 0;
  private clock = 0;
  private lastWindow = -1;
  private lastMarquee = -1;
  private lastFlight = -1;
  private stripLife = 0;
  private lastView = '';
  private orbs: { age: number; cell: number }[] = [];

  constructor(private readonly pixel: number) {
    this.window = layer('遗迹星窗', 424, 350, pixel, 787, 193, 0.030);
    this.marquee = layer('秘藏揭晓', 960, 300, pixel, 512, 226, 0.033);
    this.flights = layer('炉芯星火', 258, 108, pixel, 145, 409, 0.035);
    this.strip = layer('上轨派彩', 292, 84, pixel, 841, 515, 0.035);
    this.group.add(this.window.mesh, this.marquee.mesh, this.flights.mesh, this.strip.mesh);
  }

  get visible() { return !!this.current; }
  get dispensing() { return this.stripLife > 0; }

  show(reward: SupplyReward) {
    const special = typeof reward !== 'number';
    this.enqueue({
      supply: reward,
      title: '炉芯补给',
      detail: special ? (reward === 'wheel' ? '紫色转盘球' : tokens[reward].label) : `补给球 × ${reward}`,
      win: special ? 'WIN ×1' : 'WIN ' + reward, tint: special ? colorOf(reward) : '#ffbd42',
    });
  }

  win(title: string, amount: number | Special, tower = false) {
    const special = typeof amount !== 'number';
    this.enqueue({ title, detail: special ? tokens[amount].label + ' · 星核舱发放' : tower ? '普通塔值增加' : '普通球 · 上轨发放',
      win: special ? 'WIN ×1' : tower ? '塔值 +' + amount : 'WIN ' + amount,
      tint: special ? colorOf(amount) : '#ffbe39' });
  }

  private enqueue(item: Reveal) {
    if (this.current) this.queue.push(item);
    else this.begin(item);
  }

  private begin(item: Reveal) {
    this.current = item;
    this.age = 0;
    this.lastMarquee = -1;
    const c = this.lettering.ctx;
    c.clearRect(0, 0, 580, 276);
    c.textAlign = 'center';
    c.fillStyle = item.tint;
    c.font = 'bold 35px system-ui, sans-serif';
    c.fillText(item.title, 278, 48, 452);
    c.fillStyle = '#ffdfa4';
    for (const side of [-1, 1]) {
      c.fillRect(278 + side * 192 - 31, 33, 62, 3);
      c.fillRect(278 + side * 234 - 4, 30, 8, 9);
    }
    c.font = 'italic 1000 111px "Arial Black", system-ui, sans-serif';
    c.lineJoin = 'round';
    c.lineWidth = 14; c.strokeStyle = '#311933'; c.strokeText(item.win, 273, 177, 528);
    c.lineWidth = 7; c.strokeStyle = '#ff9e33'; c.strokeText(item.win, 273, 172, 528);
    const goldInk = c.createLinearGradient(0, 84, 0, 172);
    goldInk.addColorStop(0, '#fffdea'); goldInk.addColorStop(0.45, '#ffe87d');
    goldInk.addColorStop(0.52, '#ffb223'); goldInk.addColorStop(1, '#fff0a2');
    c.fillStyle = goldInk;
    c.fillText(item.win, 273, 167, 528);
    c.fillStyle = '#fff7db';
    c.font = 'bold 39px system-ui, sans-serif';
    c.fillText(item.detail, 280, 240, 377);
    if (item.supply !== undefined && typeof Image !== 'undefined') {
      void loadRewardIcon(supplyIcon(item.supply)).then(icon => {
        if (icon && this.current === item) {
          c.fillStyle = item.tint;
          c.beginPath(); c.arc(77, 225, 24, 0, 2 * Math.PI); c.fill();
          c.drawImage(icon, 59, 207, 36, 36);
          this.lastMarquee = -1;
        }
      });
    }
  }

  // Actual rail release, including partial waves held back by the table limit.
  launch(total: number, sent: number, special?: Special) {
    const c = this.strip.ctx;
    this.stripLife = 1.45;
    const tint = special ? colorOf(special) : gold;
    c.clearRect(0, 0, 292, 84);
    c.fillStyle = '#112c3a'; c.fillRect(0, 0, 292, 84);
    c.fillStyle = tint; c.fillRect(0, 0, 5, 84);
    c.font = 'italic 900 35px system-ui'; c.fillText('WIN ' + total, 22, 35, 235);
    c.font = 'bold 23px system-ui'; c.fillStyle = '#fffae1';
    c.fillText(special ? tokens[special].label + ' · 已发出' : `上轨发放  ${sent} / ${total}`, 22, 66, 246);
    c.fillStyle = tint; c.fillRect(0, 79, Math.round(292 * sent / total), 5);
    this.strip.texture.needsUpdate = true;
    this.strip.mesh.visible = true;
  }

  catchBall(cell: number) {
    if (this.orbs.length >= 12) this.orbs.splice(Math.max(0, this.orbs.findIndex(o => !o.cell)), 1);
    this.orbs.push({ age: 0, cell });
  }

  private animateFlights(dt: number, still: boolean) {
    const { ctx: c, mesh, texture } = this.flights;
    if (!this.orbs.length) { mesh.visible = false; return; }
    for (const orb of this.orbs) orb.age += dt;
    this.orbs = this.orbs.filter(orb => orb.age < (orb.cell ? 0.78 : 0.32));
    if (this.clock - this.lastFlight < 1 / 30) return;
    this.lastFlight = this.clock;
    c.clearRect(0, 0, 258, 108);
    mesh.visible = false;
    for (const { age, cell } of this.orbs) {
      if (still && !cell) continue;
      mesh.visible = true;
      const target = cell ? 26 + (cell - 0.5) * 207 / MINI_DRAW_CHARGE : 243;
      const u = still ? 1 : clamp(age / 0.32);
      const x = target + (218 - target) * (1 - u) ** 2;
      const y = 12 + 76 * u * u;
      c.globalAlpha = cell ? clamp((0.78 - age) * 4) : 1 - u * u;
      if (u < 1) jewel(c, x, y, cell ? 9 : 6, cell ? '#5affce' : '#c4d4e4');
      else if (cell) {
        c.fillStyle = '#9fffdb'; c.fillRect(target - 10, 83, 20, 11);
        const by = 76 - (still ? 0 : 34 * (age - 0.32));
        c.font = '900 30px system-ui'; c.strokeStyle = '#0d2831'; c.lineWidth = 6;
        c.strokeText('+1', target - 13, by); c.fillText('+1', target - 13, by);
      }
    }
    c.globalAlpha = 1;
    texture.needsUpdate = mesh.visible;
  }

  private paintReward(still: boolean) {
    const item = this.current!;
    const { ctx: c, texture } = this.marquee;
    const box = item.supply !== undefined;
    const t = still ? 0 : this.clock;
    const rise = box ? clamp((this.age - OPEN_AT + 0.26) / 0.32) : 1;
    const open = box ? clamp((this.age - 0.42) / 0.36) : 1;
    const pop = still ? 1 : clamp((this.age - (box ? OPEN_AT : 0)) / 0.28);
    c.save();
    const bg = c.createLinearGradient(0, 0, 960, 300);
    bg.addColorStop(0, '#11213a'); bg.addColorStop(0.55, '#192d43'); bg.addColorStop(1, '#114856');
    c.fillStyle = bg; c.fillRect(0, 0, 960, 300);
    c.strokeStyle = '#b99454'; c.lineWidth = 3; c.strokeRect(3, 3, 954, 294);
    c.strokeStyle = '#5c876e'; c.lineWidth = 1; c.strokeRect(10, 10, 940, 280);
    c.save();
    const reveal = 1 - (1 - rise) ** 3;
    const move = still ? 1 : reveal;
    c.translate(480 + 264 * move, 164);
    c.scale(0.98, 0.98);
    if (box && !still && this.age < 0.48) c.rotate(Math.sin(this.age * 43) * 0.045);
    coffer(c, t, MINI_DRAW_CHARGE, still ? Number(this.age >= OPEN_AT) : open, still ? Number(this.age >= OPEN_AT) : reveal, rise ? item.tint : gold);
    c.restore();
    if (!box || this.age >= OPEN_AT) {
      c.translate(298, 150);
      const zoom = 1 - 0.68 * (1 - pop) ** 3 + 0.09 * Math.sin(pop * Math.PI);
      c.scale(zoom, zoom);
      c.drawImage(this.lettering.canvas, -290, -138);
    }
    c.restore();
    texture.needsUpdate = true;
  }

  tick(dt: number, still: boolean, idle: boolean, charge: number, compact: boolean,
    trip: Trip | undefined, angle: number, locked: boolean, live = false) {
    this.clock += dt;
    this.animateFlights(dt, still);
    this.stripLife = Math.max(0, this.stripLife - dt);
    this.strip.mesh.visible = this.dispensing;
    this.strip.mesh.material.opacity = still ? 1 : Math.min(1, this.stripLife * 4);
    this.strip.mesh.scale.setScalar(still ? 1 : 1 + 0.054 * Math.max(0, (this.stripLife - 1.25) * 5));
    if (this.current) {
      this.age += dt;
      const duration = this.current.supply !== undefined ? CHEST_DURATION : 2.05;
      if (this.age >= duration) {
        this.current = undefined;
        const next = this.queue.shift();
        if (next) this.begin(next);
      }
    }
    const panel = this.marquee.mesh;
    panel.visible = this.visible;
    if (this.current) {
      // Preserve the physical lens and all moving targets, including three simultaneous dials.
      panel.scale.setScalar(live ? 0.52 : compact ? 0.57 : 1);
      panel.position.x = (live ? -92 : compact ? -210 : 0) * this.pixel;
      panel.position.y = (live ? -181 : compact ? 113 : 62) * this.pixel;
      if (this.clock - this.lastMarquee >= 1 / 24 || (this.age >= OPEN_AT && this.age - dt < OPEN_AT)) {
        this.paintReward(still);
        this.lastMarquee = this.clock;
      }
    }
    const { mesh, ctx: c, texture } = this.window;
    mesh.visible = !!trip || (idle && !this.visible);
    const view = [trip?.game ?? (mesh.visible ? 'idle' : ''), trip?.round, trip?.multiplier, charge, locked, still].join('/');
    const changed = this.lastView !== view;
    this.lastView = view;
    if (!mesh.visible || (!changed && (still || locked || this.clock - this.lastWindow < 1 / (trip || this.orbs.length ? 30 : 15)))) return;
    c.clearRect(0, 0, 424, 350);
    c.save(); c.translate(212, 181);
    if (trip) expeditionArt(c, trip, angle, locked, still);
    else {
      let impact = 0;
      if (!still) for (const orb of this.orbs) {
        impact = Math.max(impact, 1 - Math.abs(orb.age - 0.28) / 0.11);
      }
      coffer(c, still ? 0 : this.clock, charge, 0, 0, gold, impact);
      if (!still) for (const orb of this.orbs) catchSpark(c, orb.age, orb.cell);
    }
    c.restore();
    this.lastWindow = this.clock;
    texture.needsUpdate = true;
  }

  clear() {
    this.current = undefined;
    this.queue.length = this.orbs.length = 0;
    this.marquee.mesh.visible = this.flights.mesh.visible = this.strip.mesh.visible = false;
    this.stripLife = 0;
  }

  dispose() {
    this.clear();
    for (const layer of [this.window, this.marquee, this.strip, this.flights]) layer.texture.dispose();
  }
}
