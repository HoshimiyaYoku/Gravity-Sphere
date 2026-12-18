import type { PrizeBand } from './SessionRhythm';
import * as THREE from 'three';
import { returnTrackPlate } from '../art/observatory';
import { OrbitLights } from '../art/CabinetShow';
import type { Trip } from './Expedition';

import { dialSectors, loadRewardIcon, type DialSector } from './rewardArt';
import { type JpId } from './JpTypeDraw';
import { ObservatoryScreen, SCREEN_WIDTH as screenWidth, SCREEN_HEIGHT as screenHeight, type Dial } from './ObservatoryScreen';
import { createBowlMeshData, createDrawGuideMeshData, DRAW_FEED_RAIL, DRAW_LAYOUT, DRAW_LIP_JOIN, DRAW_RAIL, drawFeedRailPose, drawRailPose, type SingleHolePhysics } from './SingleHolePhysics';

function dialTexture(options: readonly DialSector[]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 576;
  const ctx = canvas.getContext('2d')!;
  const step = Math.PI * 2 / options.length;
  ctx.scale(1.5, 1.5);
  ctx.translate(192, 192);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 31px system-ui, sans-serif';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#162321';
  for (const [index, { label, color }] of options.entries()) {
    ctx.save();
    ctx.rotate(-Math.PI / 2 + index * step);
    const inlay = ctx.createLinearGradient(30, 0, 188, 0);
    const base = '#' + color.toString(16).padStart(6, '0');
    inlay.addColorStop(0, '#304252');
    inlay.addColorStop(0.22, base);
    inlay.addColorStop(0.6, base);
    inlay.addColorStop(0.88, '#ffeac4');
    inlay.addColorStop(1, '#a67530');
    ctx.fillStyle = inlay;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 189, -step / 2, step / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.translate(115, 0);
    if (options.length <= 12) ctx.rotate(Math.PI / 2);
    ctx.fillStyle = '#102723';
    if (options.length > 12) {
      ctx.font = 'bold 19px system-ui, sans-serif';
      ctx.fillText(label, -17, 0, 73);
    } else ctx.fillText(label, 0, 0, Math.min(106, 2 * 112 * Math.sin(step / 2) - 4));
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
  // Paint the saved engravings once. Spinning and highlighting reuse this texture.
  void Promise.all(options.map(option => loadRewardIcon(option.icon))).then(images => {
    images.forEach((image, i) => {
      if (!image) return;
      const angle = i * step - Math.PI / 2;
      ctx.save();
      ctx.translate(151 * Math.cos(angle), 151 * Math.sin(angle));
      ctx.rotate(angle + Math.PI / 2);
      ctx.drawImage(image, -14, -14, 28, 28);
      ctx.restore();
    });
    texture.needsUpdate = true;
  });
  return texture;
}

function bowlGeometry(): THREE.BufferGeometry {
  const { vertices, indices } = createBowlMeshData();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();

  const { innerRadius, outerRadius, innerY, outerY } = DRAW_LAYOUT;
  const colors = new Float32Array(vertices.length / 3 * 4);
  const wellBottom = new THREE.Color(0x111d1d);
  const wellMouth = new THREE.Color(0x39504d);
  const trackInner = new THREE.Color(0x85bcab);
  const trackOuter = new THREE.Color(0x628781);
  const railTop = new THREE.Color(0x8dafaa);
  const color = new THREE.Color();
  const trackColor = new THREE.Color();

  for (let offset = 0; offset < vertices.length; offset += 3) {
    const y = vertices[offset + 1]!;
    const radius = Math.hypot(vertices[offset]!, vertices[offset + 2]!);
    const acrossTrack = THREE.MathUtils.clamp((radius - innerRadius) / (outerRadius - innerRadius), 0, 1);
    const upWell = THREE.MathUtils.smoothstep(y, DRAW_LAYOUT.chuteBottomY, innerY);
    const acrossLip = THREE.MathUtils.smoothstep(y, innerY, DRAW_LIP_JOIN.y);
    const upWall = THREE.MathUtils.smoothstep(y, outerY, DRAW_LAYOUT.wallTopY);
    trackColor.lerpColors(trackInner, trackOuter, acrossTrack);
    color.lerpColors(wellBottom, wellMouth, upWell).lerp(trackColor, acrossLip).lerp(railTop, upWall);
    const rgba = offset / 3 * 4;
    color.toArray(colors, rgba);
    colors[rgba + 3] = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.82, 0.54, acrossLip), 0.18, upWall);
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  return geometry;
}

export class SingleHoleView {
  readonly group = new THREE.Group();
  readonly displayGroup = new THREE.Group();
  private readonly feedRails = new THREE.Group();
  private readonly baseMap = new THREE.CanvasTexture(returnTrackPlate());
  private readonly ball: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  readonly screen = new ObservatoryScreen({
    mini: {
      low: dialSectors.mini.low.map(dialTexture),
      base: dialSectors.mini.base.map(dialTexture),
      high: dialSectors.mini.high.map(dialTexture),
    },
    balance: dialTexture(dialSectors.balance),
    jp: dialTexture(dialSectors.jp),
  });
  private readonly lamps = new THREE.MeshBasicMaterial({ color: 0x8bbfb3, toneMapped: false });
  private readonly rimLights: OrbitLights;
  private ballCollected = false;
  get drawBallPosition() { return this.ball.position; }
  private readonly mouthLight = new THREE.MeshStandardMaterial({ color: 0xf1cc8c, emissive: 0xffb35c, emissiveIntensity: 0.35 });
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(lensMap: THREE.Texture) {
    const { outerRadius, wallTopY, ballRadius } = DRAW_LAYOUT;
    this.rimLights = new OrbitLights(lensMap, outerRadius + 0.025, wallTopY + 0.02, 0xba75ff);
    this.group.add(this.rimLights.lamps);
    const bowl = new THREE.Mesh(bowlGeometry(), new THREE.MeshStandardMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      forceSinglePass: true, metalness: 0.12, roughness: 0.38,
    }));
    this.group.add(bowl);

    const brass = new THREE.MeshStandardMaterial({ color: 0xb99761, roughness: 0.33, metalness: 0.54 });
    const openingTrim = new THREE.Mesh(new THREE.TorusGeometry(DRAW_LIP_JOIN.radius, 0.014, 8, DRAW_LAYOUT.segments), this.mouthLight);
    openingTrim.rotation.x = Math.PI / 2;
    openingTrim.position.y = DRAW_LIP_JOIN.y;
    const outerTrim = new THREE.Mesh(new THREE.TorusGeometry(outerRadius + 0.025, 0.023, 4, 48), brass);
    outerTrim.rotation.x = Math.PI / 2;
    outerTrim.position.y = wallTopY - 0.018;
    const baseGeometry = new THREE.BoxGeometry(2 * outerRadius + 0.48, 0.30, DRAW_RAIL.endZ + outerRadius + 0.40);
    // The sides sample the brass rim of the same texture as the engraved top.
    const { normal, uv } = baseGeometry.attributes;
    for (let i = 0; i < normal!.count; i++) {
      if (normal!.getY(i) < 0.9) uv!.setXY(i, 0.01, 0.5);
    }
    this.baseMap.colorSpace = THREE.SRGBColorSpace;
    const base = new THREE.Mesh(baseGeometry, new THREE.MeshStandardMaterial({
      map: this.baseMap, roughness: 0.46, metalness: 0.29,
    }));
    base.position.set(0, -2.17, (DRAW_RAIL.endZ - outerRadius) / 2);
    const baseTop = base.position.y + 0.15;
    const postGeometry = new THREE.BoxGeometry(0.15, wallTopY - baseTop, 0.15);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeometry, brass);
      post.position.set(side * 0.8 * outerRadius, (baseTop + wallTopY) / 2, -0.6 * outerRadius);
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
    const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.23, 0.021, 0.022), this.lamps, 12);
    const placement = new THREE.Matrix4();
    for (let i = 0; i < lamps.count; i++) {
      const x = (i % 6 - 2.5) * 0.61;
      lamps.setMatrixAt(i, placement.makeTranslation(x, (i < 6 ? -1 : 1) * (screenHeight / 2 + 0.07), -0.001));
    }
    this.displayGroup.add(backing, bezel, screws, lamps);
    this.displayGroup.add(this.screen.group);

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(ballRadius, 24, 16), new THREE.MeshStandardMaterial({
      color: 0xffd67a, emissive: 0x81560d, emissiveIntensity: 0.48, metalness: 0.46, roughness: 0.24,
    }));
    this.ball.visible = false;
    this.group.add(this.ball);
  }

  updateBall(physics?: SingleHolePhysics): void {
    this.ball.visible = physics !== undefined;
    this.ballCollected = !!physics?.collectionPoint;
    if (!physics) {
      this.screen.show.proximity = 0;
      this.mouthLight.emissiveIntensity = 0.35;
      this.ball.material.emissiveIntensity = 0.48;
      return;
    }
    const position = physics.ballPosition;
    const radius = Math.hypot(position.x, position.z);
    const nearLip = 1 - THREE.MathUtils.smoothstep(radius, DRAW_LAYOUT.innerRadius, DRAW_LAYOUT.innerTrackRadius);
    this.screen.show.proximity = 1 - THREE.MathUtils.smoothstep(radius, DRAW_LAYOUT.innerRadius, DRAW_LAYOUT.innerRadius + DRAW_LAYOUT.ballRadius);
    this.mouthLight.emissiveIntensity = 0.35 + (this.ballCollected ? 0 : nearLip * 0.85);
    this.feedRails.rotation.y = physics.feedYaw;
    this.ball.position.set(position.x, position.y, position.z);
  }

  setWheelAngle(radians: number, locked = false, extra: readonly number[] = []): void { this.screen.setWheelAngle(radians, locked, extra); }

  setStarPockets(amounts: readonly number[], lastPocket?: number): void {
    this.screen.setStarPockets(amounts, lastPocket);
  }

  setDial(mode: Dial | Trip | 'idle', band: PrizeBand = 'base', faces?:readonly number[]): void {
    this.screen.setDial(mode, band, faces);
  }

  setChallengeProgress(id: JpId, count: number, pocket?: number, gained?: number): void {
    this.screen.setChallengeProgress(id, count, pocket, gained);
  }

  setDisplay(title: string, status: string, fault = false): void { this.screen.setDisplay(title, status, fault); }

  tickPresentation(seconds: number): void {
    this.screen.tick(seconds);
    const show = this.screen.show;
    this.rimLights.update(show, this.ball.visible && !this.ballCollected, this.ball.position);
    this.lamps.color.copy(show.tint);
    this.lamps.color.multiplyScalar(0.5 + show.lightPower * 0.75);
    if (this.ball.visible) {
      const glow = this.ballCollected ? 1.35 : 0.48;
      this.ball.material.emissiveIntensity = this.reducedMotion.matches ? glow
        : THREE.MathUtils.damp(this.ball.material.emissiveIntensity, glow, 8, Math.min(seconds, 0.1));
    }
  }

  dispose(): void { this.baseMap.dispose(); this.screen.dispose(); }
}
