import * as THREE from 'three';

import { MINI_GAME_BALLS } from './miniGameDraw';
import { createBowlMeshData, DRAW_LAYOUT, type SingleHolePhysics } from './SingleHolePhysics';

function bowlGeometry(): THREE.BufferGeometry {
  const { vertices, indices } = createBowlMeshData();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();

  const { innerRadius, outerRadius, innerY, outerY } = DRAW_LAYOUT;
  const colors = new Float32Array(vertices.length);
  const wellBottom = new THREE.Color(0x111d1d);
  const wellMouth = new THREE.Color(0x39504d);
  const trackInner = new THREE.Color(0x437b72);
  const trackOuter = new THREE.Color(0x294641);
  const railTop = new THREE.Color(0x4f6d66);
  const color = new THREE.Color();

  for (let offset = 0; offset < vertices.length; offset += 3) {
    const y = vertices[offset + 1]!;
    const radius = Math.hypot(vertices[offset]!, vertices[offset + 2]!);
    const acrossTrack = THREE.MathUtils.clamp((radius - innerRadius) / (outerRadius - innerRadius), 0, 1);
    if (y < innerY - 0.01) {
      const upWell = THREE.MathUtils.clamp((y - DRAW_LAYOUT.chuteBottomY) / (innerY - DRAW_LAYOUT.chuteBottomY), 0, 1);
      color.lerpColors(wellBottom, wellMouth, upWell);
    } else if (y > outerY + 0.02) {
      color.copy(railTop);
    } else {
      color.lerpColors(trackInner, trackOuter, acrossTrack);
    }
    color.toArray(colors, offset);
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

export class SingleHoleView {
  readonly group = new THREE.Group();
  readonly displayGroup = new THREE.Group();
  private readonly ball: THREE.Mesh;
  private readonly wheel = new THREE.Group();
  private readonly sectors = new THREE.Group();
  private readonly display = document.createElement('canvas');
  private readonly displayTexture: THREE.CanvasTexture;
  private readonly text: CanvasRenderingContext2D;

  constructor() {
    const { innerRadius, outerRadius, innerY, wallTopY, ballRadius } = DRAW_LAYOUT;
    const bowl = new THREE.Mesh(bowlGeometry(), new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, metalness: 0.22, roughness: 0.67,
    }));
    this.group.add(bowl);

    const brass = new THREE.MeshStandardMaterial({ color: 0xb5834b, roughness: 0.48, metalness: 0.35 });
    const openingTrim = new THREE.Mesh(new THREE.TorusGeometry(innerRadius + 0.025, 0.012, 4, 40), brass);
    openingTrim.rotation.x = Math.PI / 2;
    openingTrim.position.y = innerY + 0.003;
    const outerTrim = new THREE.Mesh(new THREE.TorusGeometry(outerRadius + 0.025, 0.023, 4, 48), brass);
    outerTrim.rotation.x = Math.PI / 2;
    outerTrim.position.y = wallTopY - 0.018;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(4.85, 3.28, 5.1), brass);
    housing.position.set(0, -1.65, -0.06);
    const backing = new THREE.Mesh(new THREE.BoxGeometry(4.85, 2.25, 0.24), brass);
    backing.position.set(0, 1.82, -2.37);
    this.group.add(openingTrim, outerTrim, housing);
    this.displayGroup.add(backing);
    for (const [color, angle] of [[MINI_GAME_BALLS.gate.color, -Math.PI / 2], [MINI_GAME_BALLS.balance.color, Math.PI / 2]] as const) {
      const mark = new THREE.Mesh(new THREE.TorusGeometry(innerRadius + 0.055, 0.022, 4, 24, Math.PI),
        new THREE.MeshBasicMaterial({ color }));
      mark.rotation.set(Math.PI / 2, 0, angle);
      mark.position.y = innerY + 0.02;
      this.sectors.add(mark);
    }
    this.sectors.visible = false;
    this.group.add(this.sectors);

    this.display.width = 768;
    this.display.height = 264;
    this.text = this.display.getContext('2d')!;
    this.displayTexture = new THREE.CanvasTexture(this.display);
    this.displayTexture.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(4.18, 1.43), new THREE.MeshBasicMaterial({ map: this.displayTexture }));
    screen.position.set(0, 2.08, -2.23);
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.49, 32, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0xd69351 }));
    const other = new THREE.Mesh(new THREE.CircleGeometry(0.49, 32, Math.PI, Math.PI), new THREE.MeshBasicMaterial({ color: 0x439eb1 }));
    this.wheel.add(dial, other);
    this.wheel.position.set(1.35, 2.08, -2.21);
    const pointer = new THREE.Mesh(new THREE.CircleGeometry(0.075, 3, -Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff0c0 }));
    pointer.position.set(1.35, 2.61, -2.20);
    this.displayGroup.add(screen, this.wheel, pointer);
    this.setDisplay('单孔抽选', '等待蓄能或 JPC');

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(ballRadius, 12, 8), new THREE.MeshStandardMaterial({
      color: 0xffd467, emissive: 0x81560d, emissiveIntensity: 0.48, metalness: 0.25, roughness: 0.3,
    }));
    this.ball.visible = false;
    this.group.add(this.ball);
  }

  updateBall(physics?: SingleHolePhysics): void {
    this.ball.visible = physics !== undefined;
    if (!physics) return;
    const position = physics.ballPosition;
    this.ball.position.set(position.x, position.y, position.z);
  }

  setWheel(degrees: number): void {
    this.wheel.rotation.z = -THREE.MathUtils.degToRad(degrees);
  }

  showMiniSectors(visible: boolean): void {
    this.sectors.visible = visible;
  }

  setDisplay(title: string, status: string): void {
    const ctx = this.text;
    ctx.fillStyle = '#091b17';
    ctx.fillRect(0, 0, this.display.width, this.display.height);
    ctx.fillStyle = '#a8dccc';
    ctx.font = '40px system-ui, sans-serif';
    ctx.fillText(title, 38, 83, 465);
    ctx.fillStyle = '#ffe2a2';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillText(status, 38, 174, 465);
    this.displayTexture.needsUpdate = true;
  }

  dispose(): void {
    this.displayTexture.dispose();
  }
}
