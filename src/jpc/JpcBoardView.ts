import * as THREE from 'three';

import type { JpId } from '../draw/JpTypeDraw';
import {
  BALL_RADIUS, DIVIDER_TOP, FLOOR_TOP, HEIGHT, JP_BOARD_LAYOUT, PIN_RADIUS, PLAY_HALF_WIDTH,
  POCKET_COUNT, POCKET_WIDTH, WIDTH, WINNING_POCKET, jackpotInfeed, pocketCenter, type JpcPhysics,
} from './JpcBoard';

export class JpcBoardView {
  readonly group = new THREE.Group();
  private readonly ball: THREE.Mesh;
  private readonly rockers: THREE.Mesh[] = [];
  private readonly frame: THREE.MeshBasicMaterial;
  private readonly accent: THREE.Color;
  private active = false;

  constructor(variant: JpId) {
    const { pins, rockers } = JP_BOARD_LAYOUT[variant];
    this.accent = new THREE.Color(variant === 'ember' ? 0xd69351 : 0x62baca);
    this.frame = new THREE.MeshBasicMaterial({ color: this.accent });
    this.frame.color.multiplyScalar(0.53);
    const trim = new THREE.MeshBasicMaterial({ color: 0x8b7252 });
    const plate = new THREE.MeshBasicMaterial({ color: variant === 'ember' ? 0x342c24 : 0x1c3132 });
    const winning = new THREE.MeshBasicMaterial({ color: 0x7acdb1 });
    const box = (width: number, height: number, depth: number, x: number, y: number, z: number, material: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
      mesh.position.set(x, y, z);
      this.group.add(mesh);
      return mesh;
    };
    box(WIDTH, HEIGHT + 0.2, 0.25, 0, HEIGHT / 2, -0.23, plate);
    box(WIDTH, 0.17, 0.63, 0, HEIGHT + 0.05, 0.02, this.frame);
    for (const side of [-1, 1]) box(0.12, HEIGHT, 0.60, side * (PLAY_HALF_WIDTH + 0.06), HEIGHT / 2, 0, trim);
    box(WIDTH, FLOOR_TOP, 0.62, 0, FLOOR_TOP / 2, 0, trim);
    for (const { x, y, halfWidth, angle } of jackpotInfeed(variant)) {
      box(halfWidth * 2, 0.11, 0.54, x, y, 0, trim).rotation.z = angle;
    }
    for (let pocket = 1; pocket <= POCKET_COUNT; pocket += 1) {
      if (pocket === WINNING_POCKET) box(POCKET_WIDTH - 0.14, 0.36, 0.05, pocketCenter(pocket), 0.39, -0.08, winning);
      if (pocket < POCKET_COUNT) box(0.086, DIVIDER_TOP, 0.6, pocketCenter(pocket) + POCKET_WIDTH / 2, DIVIDER_TOP / 2, 0, trim);
    }

    const pinMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(PIN_RADIUS, 6, 4), trim,
      pins.reduce((count, { xs }) => count + xs.length, 0) + POCKET_COUNT - 1);
    const matrix = new THREE.Matrix4();
    let index = 0;
    for (const { y, xs } of pins) {
      for (const x of xs) pinMesh.setMatrixAt(index++, matrix.makeTranslation(x, y, 0));
    }
    for (let pocket = 1; pocket < POCKET_COUNT; pocket += 1) {
      matrix.makeScale(0.64, 0.64, 0.64).setPosition(pocketCenter(pocket) + POCKET_WIDTH / 2, DIVIDER_TOP, 0);
      pinMesh.setMatrixAt(index++, matrix);
    }
    this.group.add(pinMesh);
    for (const { x, y, halfWidth } of rockers) {
      this.rockers.push(box(halfWidth * 2, 0.106, 0.46, x, y, 0, this.frame));
    }

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe59b }));
    this.ball.visible = false;
    this.group.add(this.ball);
  }

  update(physics?: JpcPhysics): void {
    const position = physics?.ballPosition();
    this.ball.visible = position != null;
    if (position) this.ball.position.set(position.x, position.y, 0);
    this.rockers.forEach((rocker, index) => { rocker.rotation.z = physics?.rockerRotation(index) ?? 0; });
    const active = physics !== undefined;
    if (this.active !== active) {
      this.active = active;
      this.frame.color.copy(this.accent).multiplyScalar(active ? 1 : 0.53);
    }
  }
}
