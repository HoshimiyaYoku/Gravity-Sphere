import { opening } from './RelicShow';
import type { Lighting, Quality } from '../config/renderQuality';
import { rewardIcons, type RewardIcon } from '../draw/rewardArt';

export type Origin = { x: number; y: number };
type Notice = { title: string; value: string; note: string; icon: RewardIcon; grand: boolean };
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => { const t = clamp(x); return t*t*(3-2*t); };
const center = { x: 0.5, y: 0.47 };

/** Player glass, independent of cabinet zoom. Ages only while the table is running. */
export class PlayerShow {
  private readonly banner = document.getElementById('prize-banner')!;
  private readonly seal = document.querySelector<HTMLImageElement>('#prize-seal')!;
  private readonly canvas = document.querySelector<HTMLCanvasElement>('#win-scatter')!;
  private readonly c = this.canvas.getContext('2d')!;
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private guarantees = 0;
  private readonly labels: string[] = [];
  private current?: Notice;
  private age = 0;
  private origin = center;
  private flare = 3;
  private nextPaint = 0;

  clear() {
    this.guarantees = 0;
    this.labels.length = 0;
    this.current = undefined;
    this.banner.hidden = this.canvas.hidden = true;
    this.flare = 3;
  }

  impact(point: Origin) {
    this.origin = point;
    this.flare = this.nextPaint = 0;
  }

  jackpot(id: 'ember' | 'star' | 'forge', amount: number, point: Origin) {
    this.impact(point);
    this.present({
      title: { ember: '余烬 JP', star: '星海天梯 JP', forge: '星炉 JP' }[id],
      icon: id === 'star' ? 'starTrack' : id,
      value: amount.toLocaleString('zh-CN'),
      note: id === 'star' ? '天梯聚合 · 球塔待升' : id === 'forge' ? '中央炉心 · 铸造舰抵达' : '三印复燃 · 熔核降临',
      grand: true,
    });
  }

  enter(id: 'ember' | 'star' | 'forge') {
    const { title,detail } = opening(id);
    this.report(title, detail, id === 'star' ? 'starTrack' : id);
    if (!this.current?.grand) this.banner.dataset.size = 'entry';
  }

  moment(id: 'ember' | 'star' | 'forge' | 'maze' | 'waterfall', title: string, detail: string) {
    if (this.current?.grand) return;
    this.report(title, detail, id === 'star' ? 'starTrack' : id);
    this.banner.dataset.size = 'moment';
  }

  sector(label: string, pity = false) {
    this.labels.push(label);
    if (pity) this.guarantees++;
  }

  report(title: string, value: number | string, icon: RewardIcon = 'sphere') {
    if (this.current?.grand) return; // The monitor retains every smaller receipt.
    this.present({ title, value: typeof value === 'number' ? 'WIN ' + value : value, icon, note: '', grand: false });
  }

  private present(receipt: Notice) {
    this.current = receipt;
    this.age = 0;
    this.seal.src = rewardIcons[receipt.icon];
    this.banner.dataset.size = receipt.grand ? 'grand' : 'small';
    this.banner.dataset.icon = receipt.icon;
    document.getElementById('prize-name')!.textContent = receipt.title;
    document.getElementById('prize-value')!.textContent = receipt.value;
    document.getElementById('prize-delivery')!.textContent = receipt.note;
    this.banner.hidden = false;
  }

  tick(seconds: number, quality: Quality, lighting: Lighting, drawing: boolean) {
    if (this.labels.length) {
      const title = this.guarantees ? '星火保底 · 金球 ×' + this.guarantees : this.labels.length > 1 ? '星仪共振' : '星盘揭晓';
      this.report(title, this.labels.join(' · '), this.guarantees ? 'star' : 'ring');
      this.guarantees = 0;
      this.labels.length = 0;
    }
    const dt = Math.min(0.1, seconds);
    const still = this.reduced.matches || lighting === 'steady';
    if (this.current) {
      const t = this.age += dt;
      const grand = this.current.grand;
      const duration = grand ? 1.35 : 1.78;
      if (t >= duration) {
        this.current = undefined;
        this.banner.hidden = true;
      } else {
        const rise = ease((t - (grand ? 0.32 : 0)) / (grand ? 0.37 : 0.18));
        const pop = still ? 1 : rise * ease((duration-t)/0.36);
        // A full star tower can pay out mid-challenge. Leave the next live ball clear.
        const compact = !grand || (drawing && t > 0.72);
        if (this.banner.classList.contains('ribbon') !== compact) this.banner.classList.toggle('ribbon', compact);
        if (this.banner.dataset.size === 'moment' || this.banner.dataset.size === 'entry') {
          const unfold = still ? 1 : ease(t / 0.44);
          this.banner.style.setProperty('--unfold', String(unfold));
          this.seal.style.transform = 'rotate(' + (-36*(1-unfold)) + 'deg) scale(' + (1+0.3*(1-unfold)) + ')';
        } else this.seal.style.transform = '';
        this.banner.style.opacity = String(pop);
        this.banner.style.transform = 'translate(-50%, -50%) scale(' +
          (still ? 1 : 0.82 + 0.18*pop + 0.047*Math.sin(t*10)*Math.exp(-t*1.5)) + ')';
      }
    }
    this.flare += dt;
    if (still || this.flare >= 2.65) {
      if (!this.canvas.hidden) this.canvas.hidden = true;
      return;
    }
    if (this.flare < this.nextPaint) return;
    this.nextPaint = this.flare + (quality === 'low' ? 0.045 : 0.023);
    this.paint(this.flare, lighting === 'soft' ? 0.5 : 1, quality);
  }

  private paint(age: number, intensity: number, quality: Quality) {
    const canvas = this.canvas;
    canvas.hidden = false;
    const ratio = Math.min(devicePixelRatio, quality === 'low' ? 0.8 : 1.5, 1400/Math.max(1,canvas.clientWidth));
    const w = Math.round(canvas.clientWidth*ratio), h = Math.round(canvas.clientHeight*ratio);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const c = this.c;
    c.clearRect(0,0,w,h);
    c.save();
    if (this.current?.grand && !this.banner.classList.contains('ribbon')) {
      c.globalAlpha = 0.42 * ease((age-0.25)/0.42) * ease((2.65-age)/0.42);
      c.fillStyle = '#030b1e';
      c.fillRect(0,0,w,h);
    }
    const unit = Math.min(w,h)/545;
    c.translate(w*this.origin.x, h*this.origin.y);
    c.scale(unit,unit);
    c.globalCompositeOperation = 'lighter';
    const open = 1 - (1-ease(age/1.24))**3;
    if (age < 1.24) {
      c.globalAlpha = (1-open) * intensity;
      for (let i=0; i<3; i++) {
        c.strokeStyle = ['#fff9bd','#ffb956','#ffcb6b'][i]!;
        c.lineWidth = i ? 1.5 : 3;
        c.beginPath(); c.arc(0,0,(32+360*open)*(1-0.13*i),0,Math.PI*2); c.stroke();
      }
      const r = 118 + 220 * open;
      const glow = c.createRadialGradient(0,0,0,0,0,r);
      glow.addColorStop(0,'#ffeda6cb'); glow.addColorStop(0.3,'#ff97216e'); glow.addColorStop(1,'#fb5b0600');
      c.fillStyle = glow; c.fillRect(-r,-r,2*r,2*r);
    }
    const n = quality === 'low' ? 42 : 108;
    for (let i=0; i<n; i++) {
      const t = age - (i*13%25)/84;
      if (t <= 0) continue;
      const radius = (84 + i*91%295)*(1-Math.exp(-t*2.9));
      const angle = 2.39996*i;
      const x = radius*Math.cos(angle), y = radius*Math.sin(angle)-90*t+26*t*t;
      const size = (i%7 ? 3.6 : 12) * (0.86+0.45*Math.sin(i+9*t));
      c.globalAlpha = intensity * (1-ease(t/2.38));
      c.fillStyle = i%4 ? '#ffcd5b' : '#fffbd5';
      c.beginPath();
      for (let j=0;j<8;j++) {
        const a = Math.PI*j/4, r = size * (j%2 ? 0.23 : 1);
        c.lineTo(x+Math.sin(a)*r, y+Math.cos(a)*r);
      }
      c.closePath(); c.fill();
      if (!(i%7)) {
        c.fillStyle = '#ffc33134';
        c.beginPath(); c.arc(x,y,size*1.6,0,2*Math.PI); c.fill();
      }
    }
    c.restore();
  }
}
