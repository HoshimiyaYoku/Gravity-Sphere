import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { FixedStepRunner } from '../core/FixedStepRunner';
import { MINI_GAME_BALLS, type MiniGameBall } from '../draw/miniGameDraw';
import { SingleHoleView } from '../draw/SingleHoleView';
import { JackpotWheelView } from '../jpc/JackpotWheelView';
import { PIECES, PIECE_SHAPES, type PieceShape, type ShapeSelection } from './pieces';
import { BALL_TOWER, PUSHER_BOX, STAGES, TABLE_BOXES, UPPER_FEED, createLowerDeckMeshData, upperRailGeometry, type TableBox, type UpperFeed } from './tableLayout';
import { TableSimulation, type ExperimentEvent } from './TableSimulation';

export type { ExperimentEvent } from './TableSimulation';

export interface ExperimentSnapshot {
  fps: number;
  active: number;
  front: number;
  left: number;
  right: number;
  recovered: number;
  peak: number;
  queued: number;
  rewardQueued: number;
  stressFed: number;
  stressTotal: number;
  crowdStress: boolean;
  physicsStepMilliseconds: number;
  drive: boolean;
  paused: boolean;
  droppedSeconds: number;
  qualification: TableSimulation['qualification'];
  debugLimited: boolean;
}

interface ExperimentCallbacks {
  onSnapshot: (snapshot: ExperimentSnapshot) => void;
  onEvent: (event: ExperimentEvent) => void;
  onFrame: (seconds: number) => void;
}

const { ball, physics } = EXPERIMENT_CONFIG;
const debugLineLimit = 240;
const ordinaryColor = new THREE.Color(0xa2c6ba);
const qualificationColor = new THREE.Color(0xffe058);
const miniGameColors = { gate: new THREE.Color(MINI_GAME_BALLS.gate.color), balance: new THREE.Color(MINI_GAME_BALLS.balance.color) };

function pieceGeometry(shape: PieceShape): THREE.BufferGeometry {
  const vertices = PIECES[shape].vertices;
  if (vertices) {
    const points: THREE.Vector3[] = [];
    for (let index = 0; index < vertices.length; index += 3) {
      points.push(new THREE.Vector3(vertices[index], vertices[index + 1], vertices[index + 2]));
    }
    return new ConvexGeometry(points);
  }

  if (shape === 'qualification') return new THREE.SphereGeometry(PIECES.qualification.clearance, 18, 12);
  const geometry = new THREE.SphereGeometry(ball.radius, 10, 8);
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  for (let index = 0; index < positions.count; index += 1) {
    const shade = Math.abs(positions.getY(index)) < ball.radius * 0.2 ? 0.3 : 1;
    colors.fill(shade, index * 3, (index + 1) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

export class PushTableExperiment {
  readonly cabinet = new SingleHoleView();
  readonly jackpotBoards = { ember: new JackpotWheelView('ember'), star: new JackpotWheelView('star') };
  private readonly scene = new THREE.Scene();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  private readonly controls: OrbitControls;
  private readonly resizeObserver: ResizeObserver;
  private readonly stepRunner = new FixedStepRunner(physics.fixedStepSeconds, physics.maxSubSteps);
  private readonly matrix = new THREE.Object3D();
  private readonly instances = new Map<PieceShape, THREE.InstancedMesh>();
  private readonly renderedPieces = new Map<THREE.InstancedMesh, number[]>();
  private readonly changedInstances = new Set<THREE.InstancedMesh>();
  private readonly debugLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false }));
  private readonly pusherViews: THREE.Mesh[] = [];
  private readonly towerView = new THREE.Group();
  private readonly playerRails = this.createFeedRailView('player');
  private aimDegrees = 0;
  private readonly pusherMaterial = new THREE.MeshStandardMaterial({ color: 0xbd9357, metalness: 0.45, roughness: 0.44 });
  private simulation: TableSimulation;
  private shape: ShapeSelection = 'sphere';
  private paused = false;
  private showDebug = false;
  private lastFrame = 0;
  private lastSnapshot = 0;
  private lastDebugFrame = -Infinity;
  private droppedSeconds = 0;
  private fps = 0;
  private pixelRatio = 1;
  private physicsStepMilliseconds = 0;
  private normalCapacity: number | undefined;

  constructor(canvas: HTMLCanvasElement, private readonly callbacks: ExperimentCallbacks) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.pixelRatio = Math.min(window.devicePixelRatio, window.innerWidth <= 760 ? 1 : 1.25);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.camera.position.set(7.0, 14.1, 13.5);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0.1, 0.60, -2.4);
    this.controls.enableDamping = true;
    this.controls.minDistance = 5.2;
    this.controls.maxDistance = 29;
    this.controls.maxPolarAngle = Math.PI * 0.48;

    this.scene.background = new THREE.Color(0x08100f);
    this.scene.fog = new THREE.FogExp2(0x08100f, 0.04);
    const key = new THREE.DirectionalLight(0xffd497, 4.4);
    key.position.set(-4, 8, 5);
    this.scene.add(new THREE.HemisphereLight(0xbbe9df, 0x18211d, 1.85), key);
    const accent = new THREE.PointLight(0x34d8c0, 19, 12, 2);
    accent.position.set(3.6, 2.2, -2.4);
    this.scene.add(accent);

    this.simulation = new TableSimulation(DEFAULT_TUNING, this.shape, true, callbacks.onEvent, true);
    this.createTable();
    this.createBallTower();
    this.scene.add(this.playerRails, this.createFeedRailView('reward'));
    this.cabinet.group.scale.setScalar(0.52);
    this.cabinet.group.position.set(-4.08, 1.50, -4.55);
    this.cabinet.group.rotation.y = -Math.PI / 3;
    this.cabinet.displayGroup.scale.setScalar(1.94);
    this.cabinet.displayGroup.position.set(0, 4.20, -6.35);
    const { ember, star } = this.jackpotBoards;
    ember.group.position.set(3.94, 0.77, 0.08);
    star.group.position.set(4.06, 1.70, -3.51);
    for (const view of [ember, star]) {
      view.group.scale.setScalar(0.61);
    }
    this.scene.add(this.cabinet.group, this.cabinet.displayGroup, ember.group, star.group);
    this.scene.add(this.boxMesh({ size: [2.95, 0.28, 4.6], center: [3.71, -0.47, -1.76] }, this.pusherMaterial));
    this.scene.add(this.boxMesh({ size: [2.76, 1.38, 0.93], center: [4.16, 0.35, -3.51] }, this.pusherMaterial));
    for (const shape of [...PIECE_SHAPES, 'qualification'] as const) {
      const material = new THREE.MeshStandardMaterial({ vertexColors: shape === 'sphere', metalness: 0.45, roughness: 0.37 });
      const instances = new THREE.InstancedMesh(pieceGeometry(shape), material, shape === 'qualification' ? 1 : ball.hardLimit);
      instances.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      instances.frustumCulled = false;
      instances.count = 0;
      this.instances.set(shape, instances);
      this.renderedPieces.set(instances, []);
      this.scene.add(instances);
    }
    this.debugLines.renderOrder = 20;
    this.debugLines.visible = false;
    this.scene.add(this.debugLines);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
  }

  start(): void {
    this.lastFrame = performance.now();
    this.renderer.setAnimationLoop((time) => this.animate(time));
    this.emitSnapshot();
  }

  togglePause(): void {
    this.paused = !this.paused;
    this.stepRunner.reset();
    this.emitSnapshot();
  }

  toggleDrive(): void {
    this.simulation.running = !this.simulation.running;
    this.emitSnapshot();
  }

  setShape(shape: ShapeSelection): void { this.shape = shape; }
  setTuning<K extends keyof typeof DEFAULT_TUNING>(key: K, value: (typeof DEFAULT_TUNING)[K]): void {
    if (key === 'activeLimit' && this.normalCapacity !== undefined) this.normalCapacity = value;
    this.simulation.setTuning(key, value);
    this.emitSnapshot();
  }

  setDebugVisible(visible: boolean): void {
    this.showDebug = visible;
    this.lastDebugFrame = -Infinity;
    this.emitSnapshot();
  }

  setBallTower(enabled: boolean): void {
    this.towerView.visible = enabled;
    this.simulation.setBallTower(enabled);
  }

  reset(): void { this.rebuild(); }

  setAim(degrees: number): void {
    this.aimDegrees = degrees;
    this.simulation.setAim(degrees);
  }

  spawnBatch(): void {
    this.simulation.enqueue(ball.spawnBatchSize, this.shape);
    this.emitSnapshot();
  }

  requestQualification(): boolean {
    const accepted = this.simulation.requestQualification();
    if (accepted) this.emitSnapshot();
    return accepted;
  }

  awardMiniGameBall(ball: MiniGameBall): void {
    this.simulation.enqueueMiniGameBall(ball);
    this.emitSnapshot();
  }

  awardBalls(count: number): void {
    this.simulation.enqueueJackpotBalls(count);
    this.emitSnapshot();
  }

  startStress(): void {
    this.rebuild();
    this.simulation.running = true;
    this.simulation.startStressFeed(this.shape);
    this.paused = false;
    this.emitSnapshot();
  }

  startCrowdStress(count: 600 | 1000): void {
    this.rebuild(count);
    this.simulation.loadCrowdStress(count);
    this.simulation.running = true;
    this.paused = false;
    this.lastFrame = performance.now();
    this.emitSnapshot();
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.simulation.dispose();
    this.cabinet.dispose();
    this.jackpotBoards.ember.dispose();
    this.jackpotBoards.star.dispose();
    const materials = new Set<THREE.Material>();
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.LineSegments)) return;
      object.geometry.dispose();
      const entries = Array.isArray(object.material) ? object.material : [object.material];
      entries.forEach((material) => materials.add(material));
      if (object instanceof THREE.InstancedMesh) object.dispose();
    });
    materials.forEach((material) => material.dispose());
    this.renderer.dispose();
  }

  private rebuild(crowdCapacity?: number): void {
    const tuning = { ...this.simulation.tuning, activeLimit: this.normalCapacity ?? this.simulation.tuning.activeLimit };
    this.normalCapacity = crowdCapacity === undefined ? undefined : tuning.activeLimit;
    if (crowdCapacity !== undefined) tuning.activeLimit = crowdCapacity;
    this.simulation.dispose();
    this.simulation = new TableSimulation(tuning, this.shape, crowdCapacity === undefined, this.callbacks.onEvent, crowdCapacity === undefined);
    this.simulation.setAim(this.aimDegrees);
    this.simulation.setBallTower(this.towerView.visible);
    for (const slots of this.renderedPieces.values()) slots.length = 0;
    this.stepRunner.reset();
    this.droppedSeconds = 0;
    this.physicsStepMilliseconds = 0;
    this.lastDebugFrame = -Infinity;
    this.emitSnapshot();
  }

  private createTable(): void {
    const colors = { upper: 0x8b6e4b, middle: 0x4d6d64, lower: 0x547d73, rail: 0x59412b, chute: 0x2f6662 };
    const materials = Object.fromEntries(Object.entries(colors).map(([name, color]) => [name,
      new THREE.MeshStandardMaterial({ color, metalness: 0.4, roughness: 0.51 })]));
    for (const { box, material } of TABLE_BOXES) this.scene.add(this.boxMesh(box, materials[material]!));
    const { vertices, indices } = createLowerDeckMeshData();
    const lowerDeck = new THREE.BufferGeometry();
    lowerDeck.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    lowerDeck.setIndex(new THREE.BufferAttribute(indices, 1));
    const facetedDeck = lowerDeck.toNonIndexed();
    lowerDeck.dispose();
    facetedDeck.computeVertexNormals();
    this.scene.add(new THREE.Mesh(facetedDeck, materials.lower));
    STAGES.forEach(() => {
      const pusher = this.boxMesh(PUSHER_BOX, this.pusherMaterial);
      this.pusherViews.push(pusher);
      this.scene.add(pusher);
    });
  }

  private createFeedRailView(channel: UpperFeed): THREE.Group {
    const rail = new THREE.Group();
    const { start, yaw } = UPPER_FEED[channel];
    const { length, tilt, lengthZ, drop } = upperRailGeometry(channel);
    rail.position.set(start[0], start[1], start[2]);
    rail.rotation.y = yaw;
    const rod = new THREE.CapsuleGeometry(UPPER_FEED.radius, length, 3, 8);
    const steel = new THREE.MeshStandardMaterial({
      color: channel === 'player' ? 0x9ddfdb : 0xe5c481, metalness: 0.42, roughness: 0.31,
      emissive: channel === 'player' ? 0x146760 : 0x715023, emissiveIntensity: 0.48,
    });
    for (const x of [-UPPER_FEED.halfGauge, UPPER_FEED.halfGauge]) {
      const mesh = new THREE.Mesh(rod, steel);
      mesh.position.set(x, -drop / 2, lengthZ / 2);
      mesh.rotation.x = tilt;
      rail.add(mesh);
    }
    return rail;
  }

  private boxMesh(box: TableBox, material: THREE.MeshStandardMaterial): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...box.size), material);
    mesh.position.set(...box.center);
    return mesh;
  }

  private createBallTower(): void {
    this.towerView.position.set(...BALL_TOWER.center);
    const box = new THREE.BoxGeometry(...BALL_TOWER.size);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 0x90cfbd }));
    const casing = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: 0x65b7a9, transparent: true, opacity: 0.15, depthWrite: false }));
    const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.107, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.44, roughness: 0.47 }), 36);
    const matrix = new THREE.Matrix4();
    for (let index = 0; index < 36; index += 1) {
      const level = Math.floor(index / 9);
      matrix.makeTranslation((index % 3 - 1) * 0.225, -0.35 + level * 0.225, (Math.floor(index / 3) % 3 - 1) * 0.225);
      balls.setMatrixAt(index, matrix);
      balls.setColorAt(index, ordinaryColor);
    }
    this.towerView.add(balls, casing, edge);
    this.towerView.visible = false;
    this.scene.add(this.towerView);
  }

  private animate(time: number): void {
    const frameSeconds = Math.max((time - this.lastFrame) / 1000, 0);
    this.lastFrame = time;
    if (!this.paused) {
      const startedAt = performance.now();
      const report = this.stepRunner.advance(frameSeconds, (dt) => this.simulation.step(dt));
      if (report.steps) {
        const milliseconds = (performance.now() - startedAt) / report.steps;
        this.physicsStepMilliseconds = this.physicsStepMilliseconds === 0 ? milliseconds : THREE.MathUtils.lerp(this.physicsStepMilliseconds, milliseconds, 0.08);
      }
      this.droppedSeconds += report.droppedSeconds;
      this.callbacks.onFrame(frameSeconds);
      this.cabinet.tickPresentation(frameSeconds);
    }
    if (frameSeconds > 0) this.fps = this.fps === 0 ? 1 / frameSeconds : THREE.MathUtils.lerp(this.fps, 1 / frameSeconds, 0.08);
    this.syncVisuals();
    this.debugLines.visible = this.showDebug && this.simulation.pieces.size <= debugLineLimit;
    if (this.debugLines.visible && time - this.lastDebugFrame >= 80) {
      this.lastDebugFrame = time;
      this.updateDebugLines();
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    if (time - this.lastSnapshot >= 250) {
      this.lastSnapshot = time;
      const targetRatio = Math.min(window.devicePixelRatio, window.innerWidth <= 760 ? 1 : 1.25,
        this.simulation.pieces.size >= 240 && this.fps < 44 ? 0.85 : Infinity);
      if (Math.abs(targetRatio - this.pixelRatio) > 0.01 && (targetRatio < this.pixelRatio || this.fps > 56)) {
        this.pixelRatio = targetRatio;
        this.renderer.setPixelRatio(targetRatio);
      }
      this.emitSnapshot();
    }
  }

  private syncVisuals(): void {
    this.playerRails.rotation.y = this.simulation.playerRailAngle;
    this.changedInstances.clear();
    for (const instances of this.instances.values()) instances.count = 0;
    for (const { body, shape, number, qualified, miniGame } of this.simulation.pieces.values()) {
      const instances = this.instances.get(shape)!;
      const index = instances.count++;
      const slots = this.renderedPieces.get(instances)!;
      const changed = slots[index] !== number;
      if (!changed && body.isSleeping()) continue;
      const position = body.translation(this.matrix.position);
      const rotation = body.rotation();
      this.matrix.position.set(position.x, position.y, position.z);
      this.matrix.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
      this.matrix.updateMatrix();
      instances.setMatrixAt(index, this.matrix.matrix);
      this.changedInstances.add(instances);
      if (changed) {
        slots[index] = number;
        const color = qualified ? qualificationColor : miniGame ? miniGameColors[miniGame] : ordinaryColor;
        instances.setColorAt(index, color);
        instances.instanceColor!.needsUpdate = true;
      }
    }
    for (const instances of this.changedInstances) instances.instanceMatrix.needsUpdate = true;
    this.simulation.pushers.forEach((body, index) => {
      const view = this.pusherViews[index]!;
      const position = body.translation();
      view.position.set(position.x, position.y, position.z);
    });
  }

  private updateDebugLines(): void {
    const { vertices, colors } = this.simulation.world.debugRender();
    const rgb = new Float32Array((colors.length / 4) * 3);
    for (let i = 0, j = 0; i < colors.length; i += 4, j += 3) {
      rgb[j] = colors[i]!;
      rgb[j + 1] = colors[i + 1]!;
      rgb[j + 2] = colors[i + 2]!;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    this.debugLines.geometry.dispose();
    this.debugLines.geometry = geometry;
  }

  private resize(): void {
    const canvas = this.renderer.domElement;
    const width = Math.max(canvas.clientWidth, 1);
    const height = Math.max(canvas.clientHeight, 1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    const widthFov = 2 * Math.atan(Math.tan(21 * Math.PI / 180) / this.camera.aspect) * 180 / Math.PI;
    this.camera.fov = Math.min(95, Math.max(42, widthFov));
    this.camera.filmOffset = width > 760 ? 3.2 : 0;
    this.camera.updateProjectionMatrix();
  }

  private emitSnapshot(): void {
    const sim = this.simulation;
    this.callbacks.onSnapshot({
      fps: this.fps, active: sim.pieces.size, front: sim.outlets.front, left: sim.outlets.left, right: sim.outlets.right,
      recovered: sim.recovered, peak: sim.peakActive, queued: sim.queued, stressFed: sim.stressFed, stressTotal: sim.stressTotal,
      rewardQueued: sim.rewardQueued,
      crowdStress: sim.crowdStress, physicsStepMilliseconds: this.physicsStepMilliseconds,
      drive: sim.running, paused: this.paused, droppedSeconds: this.droppedSeconds, qualification: sim.qualification,
      debugLimited: this.showDebug && sim.pieces.size > debugLineLimit,
    });
  }
}
