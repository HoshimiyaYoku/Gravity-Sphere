import * as THREE from 'three';
import { loadRewardIcon, supplyIcon, type SupplyReward } from './rewardArt';

const duration = 2.4;

/** A small panel that can reveal a supply delivery while the main dial is running. */
export class SupplyReceipt {
  private readonly canvas = document.createElement('canvas');
  private readonly texture = new THREE.CanvasTexture(this.canvas);
  readonly panel: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly queue: SupplyReward[] = [];
  private age = 0;
  private generation = 0;

  constructor(private readonly pixel: number) {
    this.canvas.width = 392;
    this.canvas.height = 66;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(392 * pixel, 66 * pixel),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    this.panel.visible = false;
  }

  show(reward: SupplyReward) {
    if (this.panel.visible) this.queue.push(reward);
    else this.begin(reward);
  }

  private begin(reward: SupplyReward) {
    const generation = ++this.generation;
    const wheel = reward === 'wheel';
    const relief = reward === 50;
    const accent = wheel ? '#d4b5ff' : relief ? '#ffcf78' : '#9cdecb';
    const ctx = this.canvas.getContext('2d')!;
    ctx.fillStyle = '#142b32';
    ctx.fillRect(0, 0, 392, 66);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 4, 66);
    ctx.beginPath();
    ctx.arc(39, 33, 23, 0, 2 * Math.PI);
    ctx.fill();
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillText(relief ? '救援补给' : '炉芯补给', 77, 24);
    ctx.fillStyle = '#fff4dc';
    ctx.font = 'bold 31px system-ui, sans-serif';
    ctx.fillText(wheel ? '紫色转盘球' : `补给球 × ${reward}`, 76, 56);
    this.texture.needsUpdate = true;
    this.panel.visible = true;
    this.age = 0;
    void loadRewardIcon(supplyIcon(reward)).then(image => {
      if (!image || generation !== this.generation) return;
      ctx.drawImage(image, 22, 16, 34, 34);
      this.texture.needsUpdate = true;
    });
  }

  tick(dt: number, reduced: boolean) {
    if (!this.panel.visible) return;
    this.age += dt;
    if (this.age >= duration) {
      const next = this.queue.shift();
      if (next === undefined) { this.clear(); return; }
      this.begin(next);
    }
    const enter = reduced ? 1 : Math.min(1, this.age / 0.18);
    this.panel.position.x = (288 + 30 * (1 - enter) ** 2) * this.pixel;
    this.panel.material.opacity = reduced ? 1 : Math.min(enter, (duration - this.age) / 0.22, 1);
  }

  clear() {
    this.generation++;
    this.queue.length = 0;
    this.panel.visible = false;
  }

  dispose() { this.clear(); this.texture.dispose(); }
}
