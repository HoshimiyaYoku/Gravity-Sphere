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
  private readonly pointer: THREE.Mesh;
  private readonly sectors = new THREE.Group();
  private readonly display = document.createElement('canvas');
  private readonly displayTexture: THREE.CanvasTexture;
  private readonly text: CanvasRenderingContext2D;
  private readonly light = new THREE.MeshBasicMaterial({ color: 0x69bcb1, toneMapped: false });
  private readonly lightBars: THREE.InstancedMesh;
  private readonly lightMatrix = new THREE.Matrix4();
  private presentation: 'idle' | 'drawing' | 'prize' = 'idle';
  private animationTime = 0;
  private animated = false;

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
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(4.18, 1.43), new THREE.MeshBasicMaterial({ map: this.displayTexture, toneMapped: false }));
    screen.position.set(0, 2.08, -2.23);
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.49, 32, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0xd69351 }));
    const other = new THREE.Mesh(new THREE.CircleGeometry(0.49, 32, Math.PI, Math.PI), new THREE.MeshBasicMaterial({ color: 0x439eb1 }));
    this.wheel.add(dial, other);
    this.wheel.position.set(1.35, 2.08, -2.21);
    this.pointer = new THREE.Mesh(new THREE.CircleGeometry(0.075, 3, -Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff0c0 }));
    this.pointer.position.set(1.35, 2.61, -2.20);
    this.displayGroup.add(screen, this.wheel, this.pointer);
    this.lightBars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.023, 0.025), this.light, 20);
    this.lightBars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.lightBars.frustumCulled = false;
    this.displayGroup.add(this.lightBars);
    this.setPresentation('idle');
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

  setPresentation(mode: typeof this.presentation, animated = false): void {
    this.presentation = mode;
    this.animated = animated;
    this.animationTime = 0;
    this.wheel.visible = this.pointer.visible = mode !== 'prize';
    this.light.color.setHex(mode === 'prize' ? 0xffcc57 : 0x73dfcb);
    this.updateLights(mode === 'idle' ? 0.32 : 1);
  }

  tickPresentation(seconds: number): void {
    if (!this.animated) return;
    this.animationTime += Math.min(seconds, 0.1);
    const speed = this.presentation === 'prize' ? 11 : 4;
    this.updateLights(1, this.animationTime * speed);
    if (this.presentation === 'prize' && this.animationTime >= 5) this.setPresentation('prize');
  }

  private updateLights(width: number, phase?: number): void {
    for (let index = 0; index < this.lightBars.count; index += 1) {
      const column = index % 10;
      const scale = phase === undefined ? width : 0.22 + Math.max(0, Math.sin(phase - column * 0.72)) ** 2 * 0.78;
      this.lightMatrix.makeScale(scale, 1, 1).setPosition((column - 4.5) * 0.44, index < 10 ? 1.19 : 2.98, -2.21);
      this.lightBars.setMatrixAt(index, this.lightMatrix);
    }
    this.lightBars.instanceMatrix.needsUpdate = true;
  }

  setDisplay(title: string, status: string): void {
    const ctx = this.text;
    const background = ctx.createLinearGradient(0, 0, this.display.width, this.display.height);
    background.addColorStop(0, this.presentation === 'prize' ? '#4b2b0b' : '#183832');
    background.addColorStop(1, '#080f12');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, this.display.width, this.display.height);
    ctx.strokeStyle = this.presentation === 'prize' ? '#cd9042' : '#3d776e';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 9, this.display.width - 16, this.display.height - 18);
    ctx.fillStyle = this.presentation === 'prize' ? '#ffe9ae' : '#a8dccc';
    ctx.font = '40px system-ui, sans-serif';
    ctx.fillText(title, 38, 83, 465);
    ctx.fillStyle = '#ffe2a2';
    ctx.font = `bold ${this.presentation === 'prize' ? 63 : 52}px system-ui, sans-serif`;
    ctx.fillText(status, 38, 174, 465);
    if (this.presentation === 'prize') this.drawPrizeMark(ctx);
    this.displayTexture.needsUpdate = true;
  }

  private drawPrizeMark(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.translate(620, 132);
    const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 108);
    halo.addColorStop(0, '#f1b544aa');
    halo.addColorStop(1, '#f1b54400');
    ctx.fillStyle = halo;
    ctx.fillRect(-108, -108, 216, 216);
    ctx.strokeStyle = '#ffd479';
    ctx.beginPath();
    ctx.arc(0, 0, 68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fff0b0';
    ctx.beginPath();
    for (let point = 0; point < 12; point += 1) {
      const radius = point % 3 === 0 ? 88 : 25;
      const angle = -Math.PI / 2 + point * Math.PI / 6;
      ctx.lineTo(radius * Math.cos(angle), radius * Math.sin(angle));
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  dispose(): void {
    this.displayTexture.dispose();
  }
}
