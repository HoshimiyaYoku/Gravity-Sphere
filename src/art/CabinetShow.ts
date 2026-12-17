import * as THREE from 'three';
import type { Lighting } from '../config/renderQuality';
import { STAGES, TABLE_BOXES } from '../experiment/tableLayout';

export type ShowMode = 'idle' | 'draw' | 'rim' | 'locked' | 'ember' | 'star' | 'forge' | 'reward' | 'grand' | 'lift';

const palette = {
  lift: 0xffcc54, idle: 0x54e6cb, draw: 0xb694ff, rim: 0xffb656, locked: 0xffefac,
  forge: 0xffd84c, ember: 0xff6332, star: 0x43bdff, reward: 0xffbf54, grand: 0xffad33,
};

/** Shared presentation clock for the casing and the 16:9 glass. */
export class CabinetShow {
  readonly tint = new THREE.Color();
  time = 0;
  sweep = 0;
  pulse = 0;
  burst = 0;
  nearMouth = false;
  lifting = false;
  jackpot?: 'ember' | 'forge' | 'star';
  proximity = 0;
  private grandTime = 0;
  mode: ShowMode = 'idle';
  lighting: Lighting = 'vivid';
  steady = false;
  lightPower = 0;
  chase = 0;
  private beat = 0;
  musicPhase?: number;

  celebrate(grand = false) {
    this.burst = 1;
    if (grand) this.grandTime = 2.5;
  }

  reset() {
    this.jackpot = undefined;
    this.nearMouth = false;
    this.proximity = 0;
    this.beat = 0;
    this.grandTime = this.pulse = this.burst = 0;
  }

  tick(dt: number, mode: ShowMode, still: boolean) {
    this.grandTime = Math.max(0, this.grandTime - dt);
    this.mode = this.jackpot ? 'grand' : this.lifting ? 'lift' : this.grandTime > 0 ? 'grand' : mode;
    this.tint.setHex(palette[this.jackpot ?? this.mode]);
    this.burst = Math.max(0, this.burst - dt / 1.15);
    this.pulse = Math.max(0, this.pulse - dt / 0.42);
    this.steady = still || this.lighting === 'steady';
    if (this.steady) {
      this.lightPower = 0.44;
      this.chase = 0;
    } else {
      const idle = this.mode === 'idle';
      const grand = this.mode === 'grand' || this.lifting;
      const rim = this.mode === 'rim' ? this.proximity : 0;
      const soft = this.lighting === 'soft';
      // Continuous phase across mode changes. A local pulse never blacks out the cabinet.
      const rate = grand ? 2 : idle ? 0.32 : 0.85 + rim * 0.85;
      this.beat = (this.beat + dt * rate * (soft ? 0.5 : 1)) % 1;
      const peak = (0.5 - 0.5 * Math.cos(this.beat * 2 * Math.PI)) ** 3;
      const hit = Math.max(this.pulse * 0.68, this.burst * 1.25);
      const accent = this.musicPhase === undefined || soft ? 0 :
        (0.5 + 0.5*Math.cos(2*Math.PI*this.musicPhase))**3 * (idle ? 0.055 : 0.28);
      const lift = accent + peak * (grand ? 1.55 : idle ? 0.18 : 0.66 + rim * 0.55) + hit;
      this.lightPower = soft ? 0.36 + lift * 0.18 : Math.min(2.8, (idle ? 0.56 : 0.76) + lift);
      this.chase = soft ? 0.18 : grand ? 1.38 : idle ? 0.58 : 1;
    }
    if (still) return;
    this.time += dt;
    let speed = 0.7;
    if (this.mode === 'idle') speed = 0.12;
    if (this.mode === 'draw') speed = 0.35;
    if (this.mode === 'rim') speed = 0.42 + 0.55 * this.proximity;
    if (this.jackpot && !this.steady) {
      const strong = this.lighting === 'vivid';
      this.lightPower += strong ? 0.67 : 0.14;
      this.chase = strong ? 2 : 0.32;
      speed = strong ? 1.05 : 0.42;
    }
    this.sweep += dt * speed;
  }
}

// A shared soft lens with a bright central filament.
function lensMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d')!;
  const glow = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, '#ffffff');
  glow.addColorStop(0.18, '#fffffff0');
  glow.addColorStop(0.33, '#ffffff75');
  glow.addColorStop(0.63, '#ffffff24');
  glow.addColorStop(1, '#ffffff00');
  c.fillStyle = glow;
  c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function lensMaterial(map: THREE.Texture) {
  return new THREE.MeshBasicMaterial({
    map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide,
  });
}

/** A brighter group of adjacent lamps follows the actual ball around the rim. */
export class OrbitLights {
  readonly lamps: THREE.InstancedMesh;
  private readonly color = new THREE.Color();
  private readonly white = new THREE.Color(0xfff5ce);
  private readonly base: THREE.Color;

  constructor(map: THREE.Texture, radius: number, height: number, tint: number) {
    this.base = new THREE.Color(tint);
    const count = 48;
    const size = radius * 0.33;
    this.lamps = new THREE.InstancedMesh(new THREE.PlaneGeometry(size, size * 0.78), lensMaterial(map), count);
    const pose = new THREE.Matrix4().makeRotationX(-0.48);
    for (let i = 0; i < count; i++) {
      const angle = i * Math.PI * 2 / count;
      this.lamps.setMatrixAt(i, pose.setPosition(radius * Math.cos(angle), height, radius * Math.sin(angle)));
      this.lamps.setColorAt(i, this.base);
    }
    this.lamps.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  }

  update(show: CabinetShow, active: boolean, target: THREE.Vector3) {
    const bearing = active ? Math.atan2(target.z, target.x) : show.time * 0.65;
    for (let i = 0; i < this.lamps.count; i++) {
      const a = i * Math.PI * 2 / this.lamps.count;
      const peak = show.steady ? 0 : (0.5 + 0.5 * Math.cos(a - bearing)) ** 14 * show.chase;
      const intensity = active ? 0.42 + show.lightPower * 0.88 + peak * 1.8 : 0.19 + show.lightPower * 0.34 + peak * 0.56;
      this.color.copy(this.base).lerp(this.white, active ? peak : 0);
      this.lamps.setColorAt(i, this.color.multiplyScalar(intensity));
    }
    this.lamps.instanceColor!.needsUpdate = true;
  }
}

export function cabinetLights(halfWidth: number, sill: number, crown: number, windowZ: number, front: number) {
  const map = lensMap();
  const positions: number[] = [];
  const matrices: THREE.Matrix4[] = [];
  function lens(x: number, y: number, z: number, w: number, h: number, phase: number, horizontal = false) {
    const pose = new THREE.Matrix4();
    if (horizontal) pose.makeRotationX(-Math.PI / 2);
    matrices.push(pose.scale(new THREE.Vector3(w, h, 1)).setPosition(x, y, z));
    positions.push(phase);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 26; i++) {
      const f = (i + 0.5) / 26;
      lens(side * halfWidth, sill + 0.36 + f * (crown - sill - 1.0), windowZ + 0.19, 0.57, 0.92, 0.23 + f * 0.59);
    }
    for (let i = 0; i < 5; i++) {
      lens(side * (5.58 - 0.41 * i), crown - 0.08, windowZ + 0.36, 0.82, 0.46, 0.83 + i * 0.034);
    }
    for (let i = 0; i < 13; i++) {
      lens(side * (0.25 + i * 0.49), sill - 0.27, front + 0.16, 0.98, 0.38, i * 0.017);
    }
  }
  const casingCount = positions.length;
  for (const { box, material } of TABLE_BOXES) {
    if (material !== 'rail' || box.size[0] > 0.2) continue;
    const [x, y, z] = box.center;
    const length = box.size[2];
    const count = Math.ceil(length / 0.34);
    for (let i = 0; i < count; i++) {
      const along = z + length * ((i + 0.5) / count - 0.5);
      const phase = (along - STAGES[0].rearZ) / (STAGES[1].frontZ - STAGES[0].rearZ);
      lens(x, y + box.size[1] / 2 + 0.024, along, 0.32, 0.68, phase, true);
    }
  }
  for (const stage of STAGES) {
    for (let i = -7; i <= 7; i++) {
      lens(i * 0.30, stage.topY - 0.105, stage.frontZ + 0.022, 0.56, 0.22, Math.abs(i) / 14);
    }
  }
  const lamps = new THREE.InstancedMesh(new THREE.PlaneGeometry(), lensMaterial(map), positions.length);
  matrices.forEach((matrix, i) => lamps.setMatrixAt(i, matrix));
  lamps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(positions.length * 3), 3);
  lamps.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.Color();
  const gold = new THREE.Color(0xffe29a);
  function update(show: CabinetShow) {
    for (let i = 0; i < positions.length; i++) {
      const phase = positions[i]!;
      const wave = show.chase * (0.5 + 0.5 * Math.cos(2 * Math.PI * (show.sweep - phase))) ** 5;
      const inside = i >= casingCount;
      if (show.jackpot && !show.steady) {
        const trail = (show.sweep * 0.62 - phase + 1) % 1;
        color.setHSL(trail, 0.94, 0.68).lerp(show.tint, 0.35).lerp(gold, Math.min(1, wave * 0.6));
      } else color.copy(show.tint).lerp(gold, Math.min(0.65, wave * 0.38));
      color.multiplyScalar(show.lightPower * (inside ? 1.18 : 0.98) + wave * 1.05);
      lamps.setColorAt(i, color);
    }
    lamps.instanceColor!.needsUpdate = true;
  }
  return { lamps, update, map };
}
