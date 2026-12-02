import * as THREE from 'three';

import { CHANCE_DIALS, type ChanceMode } from './GateChallenge';
import { JP_TYPES, type JpId } from './JpTypeDraw';
import { BALANCE_DRAW_OPTIONS, MINI_DRAW_CHARGE, MINI_DRAW_OPTIONS } from './miniGameDraw';
import { createBowlMeshData, createDrawGuideMeshData, DRAW_FEED_RAIL, DRAW_LAYOUT, DRAW_RAIL, drawFeedRailPose, drawRailPose, type SingleHolePhysics } from './SingleHolePhysics';

const screenWidth = 4.18;
const screenHeight = screenWidth * 9 / 16;
const dialX = 1.18;
const dialRadius = 0.73;

function dialTexture(options: ReadonlyArray<{ label: string; color: number }>): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  const step = Math.PI * 2 / options.length;
  ctx.translate(192, 192);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 31px system-ui, sans-serif';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#162321';
  for (const [index, { label, color }] of options.entries()) {
    ctx.save();
    ctx.rotate(-Math.PI / 2 + index * step);
    ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 189, -step / 2, step / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.translate(115, 0);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = '#102723';
    ctx.fillText(label, 0, 0, Math.min(106, 2 * 112 * Math.sin(step / 2) - 4));
    ctx.restore();
  }
  ctx.beginPath();
  ctx.strokeStyle = '#f5db9d';
  ctx.lineWidth = 3;
  ctx.arc(0, 0, 182, 0, Math.PI * 2);
  ctx.stroke();
  for (let tick = 0; tick < 60; tick++) {
    ctx.save();
    ctx.rotate(tick * Math.PI / 30);
    ctx.fillStyle = '#253b38';
    ctx.fillRect(-1.3, -178, 2.6, tick % 5 === 0 ? 9 : 4);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 29, 0, Math.PI * 2);
  ctx.fillStyle = '#314642';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 19, 0, Math.PI * 2);
  ctx.fillStyle = '#ead4a1';
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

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
  private readonly feedRails = new THREE.Group();
  private readonly ball: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  private readonly balanceDial = dialTexture(BALANCE_DRAW_OPTIONS);
  private readonly miniDial = dialTexture(MINI_DRAW_OPTIONS);
  private readonly gateDial = dialTexture(CHANCE_DIALS.gate);
  private readonly jpDial = dialTexture(JP_TYPES.map(({ label }, index) => ({ label, color: index === 0 ? 0xd69351 : 0x66b6c8 })));
  private readonly wheel: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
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
  private ballCollected = false;
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private charge = 0;
  private cooldown = 0;
  private pending = '';
  private energyResult = '';
  private towerStatus = '';
  private towerCredit = '';
  private towerCreditSeconds = 0;
  private challengeProgress?: { id: JpId; count: number };
  private title = '小游戏轮盘';
  private status = '等待正面出球';

  constructor() {
    const { innerRadius, outerRadius, innerY, wallTopY, ballRadius } = DRAW_LAYOUT;
    const bowl = new THREE.Mesh(bowlGeometry(), new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, metalness: 0.22, roughness: 0.67,
    }));
    this.group.add(bowl);

    const brass = new THREE.MeshStandardMaterial({ color: 0xb99761, roughness: 0.33, metalness: 0.54 });
    const openingTrim = new THREE.Mesh(new THREE.TorusGeometry(innerRadius + 0.025, 0.012, 4, 40), brass);
    openingTrim.rotation.x = Math.PI / 2;
    openingTrim.position.y = innerY + 0.003;
    const outerTrim = new THREE.Mesh(new THREE.TorusGeometry(outerRadius + 0.025, 0.023, 4, 48), brass);
    outerTrim.rotation.x = Math.PI / 2;
    outerTrim.position.y = wallTopY - 0.018;
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.30, 5.0), brass);
    base.position.set(0, -2.17, 0.18);
    const postGeometry = new THREE.BoxGeometry(0.28, 2.43, 0.28);
    for (const x of [-1.48, 1.48]) {
      const post = new THREE.Mesh(postGeometry, brass);
      post.position.set(x, -0.92, -1.05);
      this.group.add(post);
    }
    const { vertices, indices } = createDrawGuideMeshData();
    const guideGeometry = new THREE.BufferGeometry();
    guideGeometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    guideGeometry.setIndex(new THREE.BufferAttribute(indices, 1));
    guideGeometry.computeVertexNormals();
    const guide = new THREE.Mesh(guideGeometry, new THREE.MeshStandardMaterial({
      color: 0x557571, metalness: 0.31, roughness: 0.48, side: THREE.DoubleSide,
    }));
    const rail = drawRailPose();
    const railGeometry = new THREE.CapsuleGeometry(DRAW_RAIL.radius, rail.length, 2, 8);
    const steel = new THREE.MeshStandardMaterial({ color: 0xbcdcd7, metalness: 0.38, roughness: 0.34, emissive: 0x527572, emissiveIntensity: 0.32 });
    for (const x of [-DRAW_RAIL.halfGauge, DRAW_RAIL.halfGauge]) {
      const track = new THREE.Mesh(railGeometry, steel);
      track.rotation.x = rail.angle;
      track.position.set(x, rail.y, rail.z);
      this.group.add(track);
    }
    const feed = DRAW_FEED_RAIL;
    const entry = drawFeedRailPose();
    const feedGeometry = new THREE.CapsuleGeometry(feed.radius, entry.length, 2, 8);
    for (const z of [feed.z - feed.halfGauge, feed.z + feed.halfGauge]) {
      const track = new THREE.Mesh(feedGeometry, steel);
      track.rotation.z = entry.angle;
      track.position.set(entry.x, entry.y, z);
      this.feedRails.add(track);
    }
    this.group.add(this.feedRails);
    const backing = new THREE.Mesh(new THREE.BoxGeometry(screenWidth + 0.32, screenHeight + 0.26, 0.24), brass);
    backing.position.z = -0.13;
    this.group.add(openingTrim, outerTrim, base, guide);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(screenWidth + 0.11, screenHeight + 0.10, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x243332, roughness: 0.39, metalness: 0.46 }));
    bezel.position.z = -0.027;
    const screws = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.033, 0.033, 0.012, 6), brass, 4);
    const screw = new THREE.Matrix4().makeRotationX(Math.PI / 2);
    for (let i = 0; i < screws.count; i++) {
      screws.setMatrixAt(i, screw.setPosition((i % 2 ? 1 : -1) * (screenWidth / 2 + 0.095),
        (i < 2 ? 1 : -1) * (screenHeight / 2 + 0.065), -0.001));
    }
    this.displayGroup.add(backing, bezel, screws);
    const dials = { balance: BALANCE_DRAW_OPTIONS, mini: MINI_DRAW_OPTIONS, ...CHANCE_DIALS, jp: [{ color: 0xd69351 }, { color: 0x66b6c8 }] };
    for (const [mode, options] of Object.entries(dials)) {
      const marks = new THREE.Group();
      marks.name = mode;
      const arc = 2 * Math.PI / options.length;
      for (const [index, { color }] of options.entries()) {
        const start = -(index + 0.5) * arc + 0.03;
        const mark = new THREE.Mesh(new THREE.RingGeometry(innerRadius + 0.024, innerRadius + 0.078, 12, 1, start, arc - 0.06),
          new THREE.MeshBasicMaterial({ color, toneMapped: false }));
        mark.rotation.x = -Math.PI / 2;
        mark.position.y = innerY + 0.02;
        marks.add(mark);
      }
      this.sectors.add(marks);
    }
    this.sectors.visible = false;
    this.group.add(this.sectors);

    this.display.width = 768;
    this.display.height = 432;
    this.text = this.display.getContext('2d')!;
    this.displayTexture = new THREE.CanvasTexture(this.display);
    this.displayTexture.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(screenWidth, screenHeight),
      new THREE.MeshBasicMaterial({ map: this.displayTexture, toneMapped: false, fog: false }));
    this.wheel = new THREE.Mesh(new THREE.PlaneGeometry(dialRadius * 2, dialRadius * 2),
      new THREE.MeshBasicMaterial({ map: this.miniDial, transparent: true, toneMapped: false, depthWrite: false, fog: false }));
    this.wheel.position.set(dialX, -0.05, 0.015);
    this.pointer = new THREE.Mesh(new THREE.CircleGeometry(0.095, 3, -Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff0c0, toneMapped: false, fog: false }));
    this.pointer.position.set(dialX, dialRadius - 0.005, 0.026);
    this.displayGroup.add(screen, this.wheel, this.pointer);
    this.lightBars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.023, 0.025), this.light, 20);
    this.lightBars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.lightBars.frustumCulled = false;
    this.displayGroup.add(this.lightBars);
    this.setPresentation('idle');
    this.paintDisplay();

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(ballRadius, 12, 8), new THREE.MeshStandardMaterial({
      color: 0xffd67a, emissive: 0x81560d, emissiveIntensity: 0.48, metalness: 0.46, roughness: 0.24,
    }));
    this.ball.visible = false;
    this.group.add(this.ball);
  }

  updateBall(physics?: SingleHolePhysics): void {
    this.ball.visible = physics !== undefined;
    this.ballCollected = !!physics?.collectionPoint;
    if (!physics) {
      this.ball.material.emissiveIntensity = 0.48;
      return;
    }
    const position = physics.ballPosition;
    this.feedRails.rotation.y = physics.feedYaw;
    this.ball.position.set(position.x, position.y, position.z);
  }

  setWheelAngle(radians: number): void {
    this.wheel.rotation.z = radians;
  }

  setDial(mode: 'idle' | 'mini' | 'balance' | 'jp' | ChanceMode): void {
    this.challengeProgress = undefined;
    this.wheel.visible = this.pointer.visible = this.presentation !== 'prize';
    this.wheel.material.map = { balance: this.balanceDial, mini: this.miniDial, idle: this.miniDial, jp: this.jpDial, gate: this.gateDial }[mode];
    this.sectors.visible = mode !== 'idle';
    this.sectors.children.forEach(group => { group.visible = group.name === mode; });
  }

  setChallengeProgress(id: JpId, count: number): void {
    this.challengeProgress = { id, count };
    this.wheel.visible = this.pointer.visible = this.sectors.visible = false;
    this.paintDisplay();
  }

  setPresentation(mode: typeof this.presentation, animated = false): void {
    this.presentation = mode;
    this.animated = animated;
    this.animationTime = 0;
    this.wheel.visible = this.pointer.visible = !this.challengeProgress && mode !== 'prize';
    this.light.color.setHex(mode === 'prize' ? 0xffcc57 : 0x73dfcb);
    this.updateLights(mode === 'idle' ? 0.32 : animated ? 0.52 : 1);
  }

  tickPresentation(seconds: number): void {
    if (this.towerCreditSeconds > 0) {
      this.towerCreditSeconds -= Math.min(seconds, 0.1);
      if (this.towerCreditSeconds <= 0) {
        this.towerCredit = '';
        this.paintDisplay();
      }
    }
    const dt = Math.min(seconds, 0.1);
    if (this.ball.visible) {
      const glow = this.ballCollected ? 1.35 : 0.48;
      this.ball.material.emissiveIntensity = this.reducedMotion.matches ? glow
        : THREE.MathUtils.damp(this.ball.material.emissiveIntensity, glow, 8, dt);
    }
    if (!this.animated) return;
    if (this.reducedMotion.matches) {
      this.setPresentation(this.presentation);
      return;
    }
    this.animationTime += dt;
    const prize = this.presentation === 'prize';
    const sweep = this.animationTime * (prize ? 5.4 : 3.2);
    const strength = prize ? 1 - THREE.MathUtils.smoothstep(this.animationTime, 0.65, 2.8) : 1;
    if (strength === 0) this.setPresentation('prize');
    else this.updateLights(prize ? 1 : 0.52, sweep, strength);
  }

  private updateLights(width: number, phase = 0, strength = 0): void {
    for (let index = 0; index < this.lightBars.count; index += 1) {
      const column = index % 10;
      const wave = (1 + Math.sin(phase - column * 0.54)) / 2;
      const scale = THREE.MathUtils.lerp(width, 0.4 + 0.6 * wave * wave, strength);
      const y = screenHeight / 2 + 0.057;
      this.lightMatrix.makeScale(scale, 1, 1).setPosition((column - 4.5) * 0.42, index < 10 ? -y : y, 0.013);
      this.lightBars.setMatrixAt(index, this.lightMatrix);
    }
    this.lightBars.instanceMatrix.needsUpdate = true;
  }

  setDisplay(title: string, status: string): void {
    this.title = title;
    this.status = status;
    this.paintDisplay();
  }

  setCharge(value: number, cooldown: number): void {
    if (this.charge === value && this.cooldown === cooldown) return;
    this.charge = value;
    this.cooldown = cooldown;
    this.paintDisplay();
  }

  setPending(pending: string): void {
    if (pending === this.pending) return;
    this.pending = pending;
    this.paintDisplay();
  }

  setTowerCredit(amount: number, balance: number): void {
    this.towerCredit = `入账 +${amount} 球　余额 ${balance}`;
    this.towerCreditSeconds = 6;
    this.paintDisplay();
  }

  setEnergyResult(message: string): void {
    if (this.energyResult === message) return;
    this.energyResult = message;
    this.paintDisplay();
  }

  setTowerStatus(status: string): void {
    if (this.towerStatus === status) return;
    this.towerStatus = status;
    this.paintDisplay();
  }

  private paintDisplay(): void {
    const ctx = this.text;
    const background = ctx.createLinearGradient(0, 0, this.display.width, this.display.height);
    background.addColorStop(0, this.presentation === 'prize' ? '#49331b' : '#24403e');
    background.addColorStop(1, '#0b151a');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, this.display.width, this.display.height);
    ctx.strokeStyle = this.presentation === 'prize' ? '#cd9042' : '#66877a';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 9, this.display.width - 16, this.display.height - 18);
    ctx.fillStyle = this.presentation === 'prize' ? '#ffe9ae' : '#a8dccc';
    ctx.font = '40px system-ui, sans-serif';
    ctx.fillText(this.title, 38, 147, 375);
    ctx.fillStyle = '#ffe2a2';
    ctx.font = `bold ${this.presentation === 'prize' ? 63 : 52}px system-ui, sans-serif`;
    ctx.fillText(this.status, 38, 225, 375);
    ctx.fillStyle = '#a8dccc';
    ctx.font = '30px system-ui, sans-serif';
    const interval = this.cooldown ? `　休息 ${this.cooldown}s` : '';
    ctx.fillText(`蓄能　${this.charge} / ${MINI_DRAW_CHARGE}${interval}`, 38, 292, 375);
    for (let index = 0; index < MINI_DRAW_CHARGE; index += 1) {
      ctx.fillStyle = index < this.charge ? '#75dfc9' : '#2c4a43';
      ctx.fillRect(38 + index * 46, 314, 37, 16);
    }
    ctx.fillStyle = '#efd49c';
    ctx.font = '23px system-ui, sans-serif';
    ctx.fillText(this.towerCredit || this.towerStatus, 38, 265, 365);
    ctx.fillStyle = '#d1a7fa';
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText(this.energyResult, 38, 361, 365);
    ctx.fillStyle = '#102522';
    ctx.fillRect(16, 16, 736, 65);
    ctx.fillStyle = '#8dd5c1';
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.fillText('待处理', 32, 56);
    ctx.fillStyle = '#e5dabc';
    const entries = this.pending.split(' · ');
    const split = entries.length > 4 ? Math.ceil(entries.length / 2) : entries.length;
    ctx.fillText(entries.slice(0, split).join(' · ') || '暂无', 126, entries.length > split ? 42 : 56, 610);
    if (entries.length > split) ctx.fillText(entries.slice(split).join(' · '), 126, 69, 610);
    if (this.challengeProgress) {
      const { id, count } = this.challengeProgress;
      ctx.save();
      ctx.translate(600, 238);
      if (id === 'ember') {
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc((i - 1) * 55, -14, 22, 0, 2 * Math.PI);
          ctx.fillStyle = i < count ? '#ffb052' : '#413934';
          ctx.fill();
          ctx.strokeStyle = '#c78a58';
          ctx.stroke();
        }
      } else {
        for (let i = 0; i < count; i++) {
          ctx.fillStyle = i % 2 ? '#70b7c1' : '#b8e4db';
          ctx.fillRect(-60, 60 - i * 12, 120, 9);
        }
      }
      ctx.restore();
    } else if (this.presentation === 'prize') this.drawPrizeMark(ctx);
    this.displayTexture.needsUpdate = true;
  }

  private drawPrizeMark(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.translate(601, 216);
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
    this.balanceDial.dispose();
    this.miniDial.dispose();
    this.gateDial.dispose();
    this.jpDial.dispose();
  }
}
