import * as THREE from 'three';

export type ShowMode = 'idle' | 'draw' | 'rim' | 'locked' | 'ember' | 'star' | 'reward' | 'grand';

const palette = {
  idle: 0x54e6cb, draw: 0xb694ff, rim: 0xffb656, locked: 0xffefac,
  ember: 0xff6332, star: 0x43bdff, reward: 0xffbf54, grand: 0xffad33,
};

/** Shared presentation clock for the casing and the 16:9 glass. */
export class CabinetShow {
  readonly tint = new THREE.Color();
  time = 0;
  sweep = 0;
  pulse = 0;
  burst = 0;
  nearMouth = false;
  proximity = 0;
  private grandTime = 0;
  mode: ShowMode = 'idle';

  celebrate(grand = false) {
    this.burst = 1;
    if (grand) this.grandTime = 2.5;
  }

  reset() {
    this.nearMouth = false;
    this.proximity = 0;
    this.grandTime = this.pulse = this.burst = 0;
  }

  tick(dt: number, mode: ShowMode, still: boolean) {
    this.grandTime = Math.max(0, this.grandTime - dt);
    this.mode = this.grandTime > 0 ? 'grand' : mode;
    this.tint.setHex(palette[this.mode]);
    this.burst = Math.max(0, this.burst - dt / 1.15);
    this.pulse = Math.max(0, this.pulse - dt / 0.42);
    if (still) return;
    this.time += dt;
    let speed = 0.7;
    if (this.mode === 'idle') speed = 0.12;
    if (this.mode === 'draw') speed = 0.35;
    if (this.mode === 'rim') speed = 0.42 + 0.55 * this.proximity;
    this.sweep += dt * speed;
  }
}

// A shared soft lens with a bright central filament. All lenses use one draw.
export function cabinetLights(halfWidth: number, sill: number, crown: number, windowZ: number, front: number) {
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
  const map = new THREE.CanvasTexture(canvas);
  const material = new THREE.MeshBasicMaterial({
    map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
  });
  const lamps = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, 88);
  const positions: number[] = [];
  const pose = new THREE.Matrix4();
  function lens(x: number, y: number, z: number, w: number, h: number, phase: number) {
    lamps.setMatrixAt(positions.length, pose.makeScale(w, h, 1).setPosition(x, y, z));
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
  lamps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(positions.length * 3), 3);
  lamps.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.Color();
  const gold = new THREE.Color(0xffe29a);
  function update(show: CabinetShow, still: boolean) {
    const idle = show.mode === 'idle';
    for (let i = 0; i < positions.length; i++) {
      const phase = positions[i]!;
      const wave = still ? 0 : (0.5 + 0.5 * Math.cos(2 * Math.PI * (show.sweep - phase))) ** 5;
      const flare = still ? 0 : show.burst + (phase < 0.23 ? show.pulse : 0);
      color.copy(show.tint).lerp(gold, Math.min(1, wave * 0.45 + flare * 0.55));
      color.multiplyScalar((idle ? 0.48 : 0.78) + wave * 0.95 + flare);
      lamps.setColorAt(i, color);
    }
    lamps.instanceColor!.needsUpdate = true;
  }
  return { lamps, update, map };
}
