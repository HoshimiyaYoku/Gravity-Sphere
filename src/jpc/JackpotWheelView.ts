import * as THREE from 'three';

import { WHEEL_POCKETS, type JpId } from '../draw/JpTypeDraw';
import { JACKPOT_WHEEL, pocketPitch, wheelPlateMesh, wheelWallsMesh, type JackpotWheelPhysics } from './JackpotWheelPhysics';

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
  private readonly shutter = new THREE.Group();
  private readonly ball: THREE.Mesh;
  private readonly labels: THREE.CanvasTexture;
  private readonly highlight: THREE.Mesh;

  constructor(variant: JpId) {
    const { innerRadius, outerRadius, ballRadius, wallTop, shutterY, floorY } = JACKPOT_WHEEL;
    const accent = variant === 'ember' ? 0xdd995f : 0x53bccc;
    const frame = new THREE.MeshStandardMaterial({ color: accent, metalness: 0.32, roughness: 0.39, side: THREE.DoubleSide });
    const rim = new THREE.MeshStandardMaterial({ color: 0x4e4632, roughness: 0.44, side: THREE.DoubleSide });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.30, 2.20, 0.68, 32), rim);
    base.position.y = floorY - 0.36;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(innerRadius - 0.032, innerRadius - 0.032, 0.22, 36),
      new THREE.MeshStandardMaterial({ color: 0x173a37, metalness: 0.32, roughness: 0.35 }));
    hub.position.y = -0.16;
    const track = geometry(wheelPlateMesh());
    this.rotor.add(new THREE.Mesh(track, frame));
    this.shutter.add(new THREE.Mesh(track, new THREE.MeshStandardMaterial({ color: 0x86512f, metalness: 0.25, roughness: 0.47, side: THREE.DoubleSide })));
    this.shutter.position.y = shutterY;
    const guides = new THREE.Mesh(geometry(wheelWallsMesh()), new THREE.MeshStandardMaterial({
      color: 0x619a87, transparent: true, opacity: 0.20, depthWrite: false, side: THREE.DoubleSide,
    }));
    const rimTop = new THREE.Mesh(new THREE.TorusGeometry(outerRadius + 0.02, 0.046, 7, 64), rim);
    rimTop.rotation.x = Math.PI / 2;
    rimTop.position.y = wallTop * 0.8;
    this.group.add(base, hub, guides, rimTop, this.rotor, this.shutter);

    const dial = document.createElement('canvas');
    dial.width = dial.height = 512;
    const ink = dial.getContext('2d')!;
    ink.translate(256, 256);
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    ink.font = 'bold 27px system-ui, sans-serif';
    for (const [index, prize] of WHEEL_POCKETS.entries()) {
      ink.save();
      ink.rotate(pocketPitch * index);
      ink.fillStyle = prize === 'JP' ? '#f6c64e' : prize === 300 ? '#296879' : prize === 200 ? '#36665c' : '#77513d';
      ink.beginPath();
      ink.arc(223, 0, 26, 0, 2 * Math.PI);
      ink.fill();
      ink.rotate(Math.PI / 2);
      ink.fillStyle = prize === 'JP' ? '#281b0b' : '#fff3d8';
      ink.fillText(String(prize), 0, -223);
      ink.restore();
    }
    this.labels = new THREE.CanvasTexture(dial);
    this.labels.colorSpace = THREE.SRGBColorSpace;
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

  update(physics?: JackpotWheelPhysics): void {
    this.ball.visible = physics !== undefined;
    this.highlight.visible = false;
    if (!physics) return;
    this.rotor.rotation.y = -physics.angle;
    this.shutter.rotation.y = -physics.shutterAngle;
    const { x, y, z } = physics.ballPosition;
    this.ball.position.set(x, y, z);
  }

  settle(slot: number, wheelAngle: number): void {
    const angle = wheelAngle + slot * pocketPitch;
    const radius = (JACKPOT_WHEEL.innerRadius + JACKPOT_WHEEL.outerRadius) / 2;
    this.highlight.position.set(radius * Math.cos(angle), 0.12, radius * Math.sin(angle));
    this.highlight.visible = true;
  }

  dispose(): void { this.labels.dispose(); }
}
