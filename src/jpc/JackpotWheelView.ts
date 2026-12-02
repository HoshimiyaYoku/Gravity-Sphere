import { MAX_TOWER_LEVELS } from '../config/ballTower';
import * as THREE from 'three';

import { STAR_POCKET_AWARDS, type JpId } from '../draw/JpTypeDraw';
import { JACKPOT_WHEEL, STAR_TILT, pocketPitch, wheelPlateMesh, wheelWallsMesh, type JackpotWheelPhysics } from './JackpotWheelPhysics';

function geometry(data: ReturnType<typeof wheelPlateMesh>): THREE.BufferGeometry {
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(data.vertices, 3));
  shape.setIndex(new THREE.BufferAttribute(data.indices, 1));
  shape.computeVertexNormals();
  return shape;
}

export class JackpotWheelView {
  readonly group = new THREE.Group();
  private readonly rotor = new THREE.Group();
  private readonly ball: THREE.Mesh;
  private readonly labels: THREE.CanvasTexture;
  private readonly ink: CanvasRenderingContext2D;
  private readonly highlight: THREE.Mesh;
  private towerPreview?: THREE.InstancedMesh;
  private pocketAwards: readonly number[] = [];
  private previewLevels = -1;
  private revealSeconds = 0;

  constructor(variant: JpId) {
    const { innerRadius, outerRadius, ballRadius, wallTop, floorY } = JACKPOT_WHEEL;
    if (variant === 'star') this.group.rotation.x = STAR_TILT;
    const accent = variant === 'ember' ? 0xbb744f : 0x4a9aa6;
    const frame = new THREE.MeshStandardMaterial({ color: accent, metalness: 0.32, roughness: 0.39, side: THREE.DoubleSide });
    const rim = new THREE.MeshStandardMaterial({ color: 0xad8852, roughness: 0.34, metalness: 0.59, side: THREE.DoubleSide });
    // Turned bearing housing with a raised lip and recessed waist in a single mesh.
    const profile = [[2.05, -0.70], [2.22, -0.66], [2.22, -0.60], [2.13, -0.55],
      [2.13, -0.22], [2.29, -0.15], [2.30, -0.055], [2.20, -0.02], [0, -0.02]];
    const base = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 48), rim);
    base.position.y = floorY;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(innerRadius - 0.032, innerRadius - 0.032, 0.22, 36),
      new THREE.MeshStandardMaterial({ color: 0x173a37, metalness: 0.32, roughness: 0.35 }));
    hub.position.y = -0.16;
    if (variant === 'star') {
      const preview = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.48, 0.48, 0.082, 20), rim, MAX_TOWER_LEVELS);
      const matrix = new THREE.Matrix4();
      for (let i = 0; i < MAX_TOWER_LEVELS; i++) preview.setMatrixAt(i, matrix.makeTranslation(0, 0.08 + i * 0.105, 0));
      preview.computeBoundingSphere();
      preview.count = 0;
      this.group.add(preview);
      this.towerPreview = preview;
    }
    const track = geometry(wheelPlateMesh());
    this.rotor.add(new THREE.Mesh(track, frame));
    const guides = new THREE.Mesh(geometry(wheelWallsMesh()), new THREE.MeshStandardMaterial({
      color: 0x619a87, transparent: true, opacity: 0.20, depthWrite: false, side: THREE.DoubleSide,
    }));
    const rimTop = new THREE.Mesh(new THREE.TorusGeometry(outerRadius + 0.02, 0.046, 7, 64), rim);
    rimTop.rotation.x = Math.PI / 2;
    rimTop.position.y = wallTop * 0.8;
    this.group.add(base, hub, guides, rimTop, this.rotor);

    const dial = document.createElement('canvas');
    dial.width = dial.height = 512;
    const ink = this.ink = dial.getContext('2d')!;
    ink.translate(256, 256);
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    ink.font = 'bold 27px system-ui, sans-serif';
    ink.strokeStyle = '#d8bc83';
    ink.lineWidth = 2;
    for (const radius of [52, 58, 188]) {
      ink.beginPath();
      ink.arc(0, 0, radius, 0, 2 * Math.PI);
      ink.stroke();
    }
    // Engraved compass and vernier share the existing label texture.
    ink.fillStyle = '#e4c993';
    ink.beginPath();
    for (let tip = 0; tip < 16; tip++) {
      const angle = tip * Math.PI / 8;
      const radius = tip % 2 ? 10 : tip % 4 ? 27 : 43;
      ink.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    ink.closePath();
    ink.fill();
    ink.save();
    for (let tick = 0; tick < 64; tick++) {
      ink.fillRect(189, -1, tick % 8 === 0 ? 12 : 5, 2);
      ink.rotate(Math.PI / 32);
    }
    ink.restore();
    this.labels = new THREE.CanvasTexture(dial);
    this.labels.colorSpace = THREE.SRGBColorSpace;
    if (variant === 'star') this.setPocketAwards(STAR_POCKET_AWARDS);
    else this.paintPockets();
    const labelPlate = new THREE.Mesh(new THREE.PlaneGeometry(4.90, 4.90),
      new THREE.MeshBasicMaterial({ map: this.labels, transparent: true, depthWrite: false }));
    labelPlate.rotation.x = -Math.PI / 2;
    labelPlate.position.y = 0.065;
    this.rotor.add(labelPlate);

    this.highlight = new THREE.Mesh(new THREE.TorusGeometry(ballRadius * 1.75, 0.027, 5, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd570 }));
    this.highlight.rotation.x = -Math.PI / 2;
    this.highlight.visible = false;
    this.group.add(this.highlight);

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(ballRadius, 14, 9), new THREE.MeshStandardMaterial({
      color: 0xffddb0, emissive: 0xc25618, emissiveIntensity: 0.32, roughness: 0.27, metalness: 0.20,
    }));
    this.ball.visible = false;
    this.group.add(this.ball);
  }

  private paintPockets(awards?: readonly number[]): void {
    const ink = this.ink;
    for (let i = 0; i < JACKPOT_WHEEL.slots; i++) {
      const amount = awards?.[i];
      const label = amount === undefined ? String(i + 1) : amount > 0 ? '+' + amount : '收';
      ink.save();
      ink.rotate(pocketPitch * i + Math.PI / 2);
      ink.fillStyle = amount === undefined ? '#92472e' : amount > 0 ? '#296879' : '#77513d';
      ink.beginPath();
      ink.ellipse(0, -223, awards ? 42 : 24, 24, 0, 0, Math.PI * 2);
      ink.fill();
      ink.stroke();
      ink.fillStyle = '#fff3d8';
      ink.fillText(label, 0, -223, awards ? 71 : 42);
      ink.restore();
    }
    this.labels.needsUpdate = true;
  }

  setPocketAwards(amounts: readonly number[]): void {
    if (!this.towerPreview || amounts.length !== JACKPOT_WHEEL.slots) return;
    if (amounts.every((amount, i) => amount === this.pocketAwards[i])) return;
    this.pocketAwards = [...amounts];
    this.paintPockets(amounts);
  }

  setLayers(layers: number): void {
    const preview = this.towerPreview;
    const height = THREE.MathUtils.clamp(layers, 0, MAX_TOWER_LEVELS);
    if (!preview || height === this.previewLevels) return;
    this.previewLevels = height;
    preview.count = Math.ceil(height);
    const matrix = new THREE.Matrix4();
    for (let level = 0; level < preview.count; level++) {
      const fill = Math.min(1, height - level);
      const y = 0.08 + level * 0.105 - 0.041 * (1 - fill);
      preview.setMatrixAt(level, matrix.makeScale(1, fill, 1).setPosition(0, y, 0));
    }
    preview.instanceMatrix.needsUpdate = true;
  }

  update(physics?: JackpotWheelPhysics): void {
    this.ball.visible = physics !== undefined;
    this.highlight.visible = false;
    this.revealSeconds = 0;
    if (!physics) { this.setLayers(0); return; }
    this.rotor.rotation.y = -physics.angle;
    const { x, y, z } = physics.ballPosition;
    this.ball.position.set(x, y, z);
  }

  settle(slot: number, wheelAngle: number): void {
    const angle = wheelAngle + slot * pocketPitch;
    const radius = (JACKPOT_WHEEL.innerRadius + JACKPOT_WHEEL.outerRadius) / 2;
    this.highlight.position.set(radius * Math.cos(angle), 0.12, radius * Math.sin(angle));
    this.highlight.visible = true;
    this.highlight.scale.setScalar(1);
    this.revealSeconds = 0.72;
  }

  tickPresentation(seconds: number, reducedMotion: boolean): void {
    if (this.revealSeconds <= 0) return;
    this.revealSeconds = reducedMotion ? 0 : Math.max(0, this.revealSeconds - Math.min(seconds, 0.1));
    const remaining = this.revealSeconds / 0.72;
    this.highlight.scale.setScalar(1 + 0.6 * remaining ** 2);
  }

  dispose(): void { this.labels.dispose(); }
}
