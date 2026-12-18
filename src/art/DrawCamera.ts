import * as THREE from 'three';
import type { Quality } from '../config/renderQuality';
import { MECHANISM_MOUNTS } from './ObservatoryCabinet';

export type DrawSource = keyof typeof MECHANISM_MOUNTS;
export type Feed = DrawSource | 'rail';
const layers: Record<DrawSource, number> = { ring: 1, ember: 2, star: 3, forge: 4 };
const profiles = {
  low: { size: 192, fps: 20 },
  medium: { size: 320, fps: 30 },
  high: { size: 448, fps: 60 },
};

export function cameraWindow(feed: Feed, lanes: number) {
  if (feed === 'forge') return { x: 689, y: 282, r: 228 };
  if (lanes === 3) return { x: 152, y: 215, r: 119 };
  return { x: 190, y: 214, r: 151 };
}

/** Render the original meshes from a second lens. Layer zero (including
 * the monitor sampling the target) is deliberately never part of the pass. */
export class DrawCamera {
  private readonly lens = new THREE.OrthographicCamera(-1,1,1,-1,0.1,18);
  private readonly target = new THREE.WebGLRenderTarget(1,1, {
    colorSpace: THREE.SRGBColorSpace, generateMipmaps: false, minFilter: THREE.LinearFilter,
  });
  readonly picture = new THREE.Mesh(new THREE.CircleGeometry(1,80),
    new THREE.MeshBasicMaterial({ map: this.target.texture, toneMapped: false, fog: false }));
  private lastFeed?: Feed;
  private lastFrame = 0;
  private readonly aimOffset = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();

  constructor() {
    this.picture.name = '星仪实况';
    this.picture.visible = false;
  }

  connect(sources: Record<DrawSource, THREE.Group>, lights: THREE.Light[]) {
    for (const key of Object.keys(layers) as DrawSource[]) {
      sources[key].traverse(object => object.layers.enable(layers[key]));
      for (const light of lights) light.layers.enable(layers[key]);
    }
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, time: number, feed: Feed | undefined,
    quality: Quality, paused: boolean, inView: boolean, ball: THREE.Vector3) {
    this.picture.visible = !!feed;
    if (!feed || !inView) {
      this.picture.visible = false;
      this.lastFeed = undefined;
      return;
    }
    const { size, fps } = profiles[quality];
    const change = this.lastFeed !== feed || size !== this.target.width;
    const interval = 1000 / fps;
    if (!change && (paused || time - this.lastFrame < interval - 0.5)) return;
    this.lastFrame = change ? time : time - Math.max(0, time - this.lastFrame - interval) % interval;
    this.lastFeed = feed;
    this.target.setSize(size, size);
    const key = feed === 'rail' ? 'ring' : feed;
    const { x,y,z,scale } = MECHANISM_MOUNTS[key];
    const lens = this.lens;
    lens.layers.set(layers[key]);
    this.aim.set(x,y,z);
    lens.position.set(x,y+6,z+0.95);
    let radius = 2.72;
    if (feed === 'rail') {
      // Keep the ball and the underside of the outlet in view as it clears the throat.
      const along = THREE.MathUtils.clamp(ball.z, 0.44, 2.84);
      this.aim.addScaledVector(this.aimOffset.set(0, ball.y, along), scale);
      lens.position.copy(this.aim).add(this.aimOffset.set(2.6, 3.8, 5.2));
      radius = 1.06;
    } else if (feed === 'ring') {
      this.aim.y += 0.58 * scale;
      lens.position.z = z + 1.85;
      radius = 1.11;
    } else if (feed === 'ember') {
      lens.position.set(x,y,z+6);
      radius=2.56;
    } else if (feed === 'forge') {
      lens.position.z = z + 2.2;
      radius = 1.88;
    }
    lens.zoom = 1 / (radius * scale);
    lens.lookAt(this.aim);
    lens.updateProjectionMatrix();
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.target);
      renderer.render(scene, lens);
    } finally {
      renderer.setRenderTarget(previous);
    }
  }

  onMonitor(point: THREE.Vector3) {
    const position = point.project(this.lens);
    return this.picture.localToWorld(position.setZ(0));
  }

  dispose() { this.target.dispose(); }
}

/** Painted only on changes to the readout, never on a video frame. */
export function cameraBezel(c: CanvasRenderingContext2D, feed: Feed, lanes: number, paused: boolean) {
  const { x, y, r } = cameraWindow(feed, lanes);
  c.save();
  c.translate(x,y);
  const color = feed === 'ember' ? '#ff9765' : feed === 'star' ? '#7cdaff' : '#76f0db';
  for (const i of [1,6,12]) {
    c.strokeStyle = i === 6 ? color : '#e7c07f';
    c.lineWidth = i === 6 ? 4 : 1.6;
    c.beginPath();
    c.arc(0,0,r+i,0,Math.PI*2);
    c.stroke();
    if (i === 1) c.setLineDash([1,5]);
    else c.setLineDash([]);
  }
  for (let i=0;i<4;i++) {
    c.rotate(Math.PI/2);
    c.fillStyle = '#ffda8b';
    c.beginPath(); c.moveTo(0,r+3); c.lineTo(-7,r+17); c.lineTo(7,r+17); c.fill();
  }
  if (feed === 'forge') {
    c.textAlign = 'center';
    c.fillStyle = color;
    c.font = 'bold 21px system-ui';
    c.fillText(paused ? '暂停' : '●  旋盘实况', 0,-r-25);
  }
  c.restore();
}
