import * as THREE from 'three';

import { SeededRandom } from '../core/SeededRandom';
import type { ExperimentEvent } from './TableSimulation';
import { ballTowerLayout } from './tableLayout';

type TowerSettlement = Extract<ExperimentEvent, { type: 'tower-settled' }>;
const maxParticles = 132;
const programDuration = 2.8;

export class TowerCollapseView {
  readonly group = new THREE.Group();
  private readonly gold = new THREE.MeshStandardMaterial({
    color: 0xffca4a, emissive: 0xa96106, emissiveIntensity: 0.75, roughness: 0.28, metalness: 0.35,
  });
  private readonly particles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.072, 8, 6), this.gold, maxParticles);
  private readonly random = new SeededRandom(713);
  private readonly matrix = new THREE.Matrix4();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly shots = Array.from({ length: maxParticles }, () => ({
    x: this.random.range(-1, 1), y: this.random.next(), z: this.random.range(-1, 1),
    vx: this.random.range(-2.0, 2.0), vy: this.random.range(0.3, 2.2), vz: this.random.range(0.8, 3.2),
  }));
  private elapsed = 0;
  private height = 0;
  private width = 0;

  constructor() {
    this.group.visible = false;
    this.particles.frustumCulled = false;
    this.particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.particles);
  }

  play(event: TowerSettlement): void {
    if (this.reducedMotion.matches) return;
    const jackpot = event.reward.kind === 'jackpot';
    const { size } = ballTowerLayout(jackpot);
    this.width = size[0];
    this.height = size[1];
    this.elapsed = 0;
    this.particles.count = jackpot ? maxParticles : 36;
    this.group.position.set(event.position.x, Math.max(0.01, event.position.y - size[1] / 2), event.position.z);
    this.group.visible = true;
    this.tick(0);
  }

  tick(seconds: number): void {
    if (!this.group.visible) return;
    this.elapsed += Math.min(seconds, 0.05);
    if (this.elapsed >= programDuration) {
      this.group.visible = false;
      return;
    }
    const tipTime = 0.62;
    const tip = 1.24 * Math.min(1, (this.elapsed / tipTime) ** 2);
    const sin = Math.sin(tip);
    const cos = Math.cos(tip);
    const flight = Math.max(0, this.elapsed - tipTime);
    const scale = Math.min(1, (programDuration - this.elapsed) / 0.36);
    for (let index = 0; index < this.particles.count; index += 1) {
      const shot = this.shots[index]!;
      const level = shot.y ** 1.4;
      const halfWidth = 0.45 * this.width * (1 - level);
      const height = 0.08 + this.height * level;
      const depth = shot.z * halfWidth;
      const fall = height * cos - depth * sin + shot.vy * flight - 4.4 * flight ** 2;
      const y = fall >= -0.78 ? fall : -0.78 + 0.6 * Math.abs(Math.sin(flight * 10 + index)) * Math.exp(-flight * 2.1);
      this.matrix.makeScale(scale, scale, scale).setPosition(
        shot.x * halfWidth + shot.vx * flight,
        y,
        height * sin + depth * cos + shot.vz * (1 - Math.exp(-1.1 * flight)) * 0.64,
      );
      this.particles.setMatrixAt(index, this.matrix);
    }
    this.particles.instanceMatrix.needsUpdate = true;
  }

  reset(): void {
    this.group.visible = false;
  }
}
