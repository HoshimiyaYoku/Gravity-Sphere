import * as THREE from 'three';
import { MINI_GAME_BALLS, type MiniGameBall } from './miniGameDraw';
import { PANEL_HEIGHT, PANEL_WIDTH } from '../art/observatory';

type SpecialBall = MiniGameBall | 'qualification';
const tokens = {
  ...MINI_GAME_BALLS,
  qualification: { label: '资格球', color: 0xffcd45 },
};
const width = 546;
const height = 70;
const lifetime = 2.2;

/** The left caption strip stays separate from the dial, payout and supply panel. */
export class FrontDropBanner {
  private readonly canvas = document.createElement('canvas');
  private readonly texture = new THREE.CanvasTexture(this.canvas);
  private readonly queue: Array<{ ball: SpecialBall; detail: string }> = [];
  private age = 0;
  private compact=false;
  private reveal=1;
  layout(compact:boolean) {
    this.compact=compact;
    const size=(compact?0.68:1)*this.reveal;
    this.panel.scale.set(size,size,1);
    this.panel.position.x=(26 + width*size/2 - PANEL_WIDTH/2)*this.pixel;
    this.panel.position.y=(PANEL_HEIGHT/2-(compact?34:51))*this.pixel;
  }
  readonly panel: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  constructor(private readonly pixel: number) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(width * pixel, height * pixel),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    this.panel.name = '特殊球正面回收';
    this.panel.visible = false;
    this.panel.position.set(0, (PANEL_HEIGHT / 2 - 51) * pixel, 0.038);
  }

  show(ball: SpecialBall, detail: string) {
    if (this.panel.visible) this.queue.push({ ball, detail });
    else this.begin(ball, detail);
  }

  private begin(ball: SpecialBall, detail: string) {
    const { label, color } = tokens[ball];
    const accent = '#' + color.toString(16).padStart(6, '0');
    const ctx = this.canvas.getContext('2d')!;
    ctx.clearRect(0, 0, width, height);
    const band = ctx.createLinearGradient(0, 0, width, 0);
    band.addColorStop(0, accent);
    band.addColorStop(0.20, '#223251');
    band.addColorStop(1, '#102132');
    ctx.fillStyle = band;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(2, 2);
    ctx.lineTo(width - 22, 2);
    ctx.lineTo(width - 3, height / 2);
    ctx.lineTo(width - 22, height - 2);
    ctx.lineTo(2, height - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    const sphere = ctx.createRadialGradient(36, 24, 2, 43, 35, 26);
    sphere.addColorStop(0, '#ffffff');
    sphere.addColorStop(0.55, accent);
    sphere.addColorStop(1, '#182244');
    ctx.fillStyle = sphere;
    ctx.beginPath();
    ctx.arc(43, 35, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffe6a7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(43, 35, 36, 10, -0.38, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fff7e6';
    ctx.font = 'bold 35px system-ui, sans-serif';
    ctx.fillText(label + '推出', 88, 47, 192);
    ctx.fillStyle = '#ffe5a3';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(detail, 292, 46, 218);
    this.texture.needsUpdate = true;
    this.panel.visible = true;
    this.panel.material.opacity = 0;
    this.age = 0;
  }

  tick(seconds: number, still: boolean) {
    if (!this.panel.visible) return;
    this.age += seconds;
    if (this.age >= lifetime) {
      const next = this.queue.shift();
      if (!next) return this.clear();
      this.begin(next.ball, next.detail);
    }
    const enter = still ? 1 : Math.min(1, this.age / 0.24);
    const scale = 1 - 0.55 * (1 - enter) ** 3;
    this.reveal=scale;
    this.layout(this.compact);
    this.panel.material.opacity = still ? 1 : Math.min(enter, (lifetime - this.age) / 0.22);
  }

  clear() {
    this.queue.length = 0;
    this.panel.visible = false;
  }

  dispose() { this.texture.dispose(); }
}
