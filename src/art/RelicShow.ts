import * as THREE from 'three';
import { REPAIR_PARTS } from '../core/BallAccount';
import type { Destination } from '../draw/JpTypeDraw';
import { loadRewardIcon, type RewardIcon } from '../draw/rewardArt';
import { gear, jewel } from './relics';

type Chapter = {
  title: string; detail: string; accent: string; part?: number; jp?: Destination['id'];
};
const turn = Math.PI*2;
const ease = (t: number) => THREE.MathUtils.smootherstep(t,0,1);
const gold = '#ffdc83';
const water = '#6ff1fe';
const crests = { star: 'starTrack', ember: 'ember', forge: 'forge' } as const;
const stories = [
  '水流涌入地宫，沉睡的水轮开始转动',
  '铜轴带动齿轮，观测站的穹顶缓缓开启',
  '星环归位，失落的星座重现夜空',
  '晨光照进核心，四件遗迹全部复原',
];

export function opening(id: Destination['id']) {
  return {
    ember: { title: '余烬 JP', detail: '重燃三枚炉印', accent: '#ff8257' },
    star: { title: '星海天梯 JP', detail: '叠起黄金高塔', accent: '#6fbaff' },
    forge: { title: '星炉 JP', detail: '瞄准中央炉心', accent: gold },
  }[id];
}

/** A second clock for illustrated chapters. It cannot hold up a physical launch. */
export class RelicShow {
  private readonly canvas = document.createElement('canvas');
  private readonly texture = new THREE.CanvasTexture(this.canvas);
  readonly panel: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly c: CanvasRenderingContext2D;
  private readonly emblems = new Map<RewardIcon,HTMLImageElement>();
  private readonly queue: Chapter[] = [];
  private chapter?: Chapter;
  private age = 0;
  private previous = -1;

  constructor(private readonly pixel: number) {
    this.canvas.width = 912;
    this.canvas.height = 298;
    this.c = this.canvas.getContext('2d')!;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(912*pixel,298*pixel),
      new THREE.MeshBasicMaterial({ map: this.texture, fog: false, transparent: true,
        depthWrite: false, toneMapped: false }));
    this.panel.name = '修复与启程';
    this.panel.visible = false;
    this.panel.renderOrder = 42;
    for (const icon of Object.values(crests)) {
      void loadRewardIcon(icon).then(image => {
        if (image) { this.emblems.set(icon,image); this.previous = -1; }
      });
    }
  }

  restore(part: number) {
    this.queue.push({ title: REPAIR_PARTS[part] + '复原', detail: stories[part]!, part,
      accent: [water, '#ffaf5e', '#a5b4ff', gold][part]! });
  }

  launch() {
    this.queue.push({ title: '金色资格球', detail: '已从星核舱发出，推出正面开启航向抽选', accent: gold });
  }

  leaveRails() {
    const isLaunch = (entry: Chapter) => !entry.jp && entry.part === undefined;
    if (this.chapter && isLaunch(this.chapter)) this.chapter = undefined;
    for (let i=this.queue.length-1;i>=0;i--) if (isLaunch(this.queue[i]!)) this.queue.splice(i,1);
  }

  enter(id: Destination['id']) {
    if (this.chapter && !this.chapter.jp) this.queue.unshift(this.chapter);
    this.begin({ ...opening(id), jp: id });
  }

  private begin(chapter: Chapter) {
    this.chapter = chapter;
    this.age = 0;
    this.previous = -1;
  }

  tick(dt: number, still: boolean, page: string, receipt: boolean, dispensing: boolean) {
    const p = this.panel;
    p.visible = false;
    let jp = this.chapter?.jp;
    if (jp && page !== (jp === 'forge' ? 'forge' : 'challenge')) {
      this.chapter = undefined;
      jp = undefined;
    }
    if (!this.chapter?.jp && (receipt || page !== 'idle')) return;
    if (!this.chapter && this.queue.length) this.begin(this.queue.shift()!);
    if (!this.chapter) return;
    const duration = jp ? 1.95 : 2.75;
    this.age += dt;
    if (this.age >= duration) { this.chapter = undefined; return; }
    const forge = jp === 'forge';
    const size = forge ? 0.42 : jp ? 0.55 : 1;
    p.visible = true;
    p.position.set((forge ? -298 : jp && dispensing ? -97 : 0)*this.pixel,
      (forge ? 204 : jp ? -184 : 61)*this.pixel, 0.043);
    p.scale.setScalar(size);
    p.material.opacity = still ? 1 : ease(this.age/0.2) * ease((duration-this.age)/0.29);
    if (this.previous >= 0 && (still || this.age-this.previous < 1/25)) return;
    this.previous = this.age;
    this.paint(this.chapter,still ? 1.82 : this.age);
    this.texture.needsUpdate = true;
  }

  private paint(chapter: Chapter, t: number) {
    const { accent, part, jp } = chapter;
    const c = this.c;
    const progress = ease(t/0.85);
    c.clearRect(0,0,912,298);
    c.save();
    c.beginPath();
    for (const [x,y] of [[3,44],[45,3],[867,3],[909,44],[909,254],[867,295],[45,295],[3,254]]) c.lineTo(x!,y!);
    c.closePath();
    const sky = c.createLinearGradient(0,0,810,298);
    sky.addColorStop(0,'#124765'); sky.addColorStop(0.55,'#07182e'); sky.addColorStop(1,'#102e42');
    c.fillStyle = sky; c.fill(); c.lineWidth = 5; c.strokeStyle = '#e4b86e'; c.stroke();
    c.clip();
    c.strokeStyle = '#83e7ff36'; c.lineWidth = 1.5;
    for (let i=0;i<8;i++) {
      c.beginPath(); c.ellipse(163,149,220,107,i*0.4+t*0.06,0,turn); c.stroke();
    }
    for (let i=0;i<65;i++) {
      const x = (i*179+90*t)%931;
      const y = (i*389)%294;
      c.fillStyle = '#afffff5a';
      c.fillRect(x,y,2.6,2.6);
    }
    c.save();
    c.translate(163,149);
    c.lineWidth = 3;
    const aura = c.createRadialGradient(0,0,0,0,0,153);
    aura.addColorStop(0,accent); aura.addColorStop(1,accent+'00');
    c.fillStyle = aura;
    c.globalAlpha = 0.55*progress;
    c.fillRect(-153,-153,306,306);
    c.globalAlpha = 1;
    gear(c,118,t*0.26 + 1.2*progress,36);
    const emblem = jp && this.emblems.get(crests[jp]);
    if (emblem) {
      const r = 63 + 40*progress;
      c.drawImage(emblem,-r,-r,r*2,r*2);
    } else if (part === 0) {
      // Buckets lift the blue drops from the subterranean stream.
      c.rotate(t*1.23);
      for (let i=0;i<10;i++) {
        c.rotate(turn/10); c.fillStyle = gold; c.fillRect(-4,0,8,88);
        c.fillStyle = '#14bdd3'; c.fillRect(-23,72,46,22);
        c.strokeStyle = '#acfff8'; c.strokeRect(-23,72,46,22);
      }
      jewel(c,0,0,28,water);
    } else if (part === 1) {
      for (const sign of [-1,1]) {
        c.save(); c.translate(sign*(88-37*progress),0);
        gear(c,45,sign*t*1.55 + (sign>0 ? Math.PI/12 : 0),12);
        jewel(c,0,0,20,gold); c.restore();
      }
    } else {
      for (let i=0;i<3;i++) {
        const a = i*turn/3 + (part === 2 ? 1.6*(1-progress) : t*0.66);
        c.strokeStyle = i===1 ? gold : accent;
        c.beginPath(); c.ellipse(0,0,103,43,a,0,turn); c.stroke();
        jewel(c,Math.cos(a+t*2)*90,Math.sin(a+t*2)*90,8,accent);
      }
      if (part === 3) {
        c.save(); c.rotate(t*0.45);
        for (let i=0;i<12;i++) {
          c.rotate(turn/12); c.fillStyle = '#fff397'; c.fillRect(-3,50,6,48*progress);
        }
        c.restore();
      }
      jewel(c,0,part === undefined ? 82*(1-progress) : 0,18+progress*(part===undefined ? 44 : 27),accent);
    }
    c.restore();
    c.textAlign = 'center';
    c.font = 'bold 30px system-ui'; c.fillStyle = accent;
    c.fillText(jp ? '星 仪 启 动' : part === undefined ? '星 核 舱 启 动' : '遗 迹 修 复   ' + (part+1) + ' / 4', 589,69);
    c.fillStyle = '#fff0bd'; c.font = 'bold 79px "Songti SC",serif';
    c.fillText(chapter.title,589,167 + 12*(1-progress),525);
    c.fillStyle = accent;
    for (const sign of [-1,1]) c.fillRect(589+sign*13,201,sign*238*progress,2);
    c.fillStyle = '#ecfbff'; c.font = 'bold 36px system-ui'; c.fillText(chapter.detail,589,253,535);
    c.restore();
  }

  clear() {
    this.chapter = undefined;
    this.queue.length = 0;
    this.panel.visible = false;
  }
  dispose() { this.texture.dispose(); }
}
