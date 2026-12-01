import { BALL_TOWER_GOLD_COUNT, BALL_TOWER_LEVELS, CYLINDER_TOWER_GOLD_COUNT, type BallTowerReward } from '../config/ballTower';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { FixedStepRunner } from '../core/FixedStepRunner';
import { MINI_GAME_BALLS, type MiniGameBall } from '../draw/miniGameDraw';
import { SingleHoleView } from '../draw/SingleHoleView';
import { JackpotWheelView } from '../jpc/JackpotWheelView';
import { PIECES, PIECE_SHAPES, type PieceShape, type ShapeSelection } from './pieces';
import { BALL_TOWER, CYLINDER_TOWER_BALLS, JP_TOWER_SCALE, ballTowerLayout, ballTowerVertices, PUSHER_BOX, SIDE_GUIDES, STAGES, TABLE_BOXES, UPPER_FEED, UPPER_RAILS, createLowerDeckMeshData, upperRailGeometry, type FeedSide, type TableBox, type UpperFeed } from './tableLayout';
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
  towerQueued: number;
  jackpotTowersQueued: number;
  activeTowerReward?: BallTowerReward;
  towerPhase: TableSimulation['towerPhase'];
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
  onPlayerLaunch: () => void;
  onFrame: (seconds: number) => void;
}

const { ball, physics } = EXPERIMENT_CONFIG;
const debugLineLimit = 240;
const ordinaryColor = new THREE.Color(0xa2c6ba);
const qualificationColor = new THREE.Color(0xffe058);
const miniGameColors = { wheel: new THREE.Color(MINI_GAME_BALLS.wheel.color), gate: new THREE.Color(MINI_GAME_BALLS.gate.color), balance: new THREE.Color(MINI_GAME_BALLS.balance.color) };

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
  private readonly pyramidTowerView = new THREE.Group();
  private readonly cylinderTowerView = new THREE.Group();
  private readonly pusherMaterial = new THREE.MeshStandardMaterial({ color: 0xb39366, metalness: 0.31, roughness: 0.39 });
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
    this.camera.position.set(6.7, 14.5, 14.4);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0.1, 0.60, -1.95);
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

    this.simulation = new TableSimulation(DEFAULT_TUNING, this.shape, true, callbacks.onEvent, true, callbacks.onPlayerLaunch);
    this.createTable();
    this.createBallTower();
    this.scene.add(...UPPER_RAILS.map((rail) => this.createFeedRailView(rail)));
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

  requestTower(reward?: BallTowerReward): void {
    this.simulation.requestTower(reward);
    this.emitSnapshot();
  }

  reset(): void { this.rebuild(); }

  spawnBatch(side: FeedSide, count: number): void {
    this.simulation.enqueue(Math.min(ball.spawnBatchSize, Math.max(1, Math.trunc(count))), this.shape, side);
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
    this.simulation = new TableSimulation(tuning, this.shape, crowdCapacity === undefined, this.callbacks.onEvent, crowdCapacity === undefined, this.callbacks.onPlayerLaunch);
    this.towerView.visible = false;
    for (const slots of this.renderedPieces.values()) slots.length = 0;
    this.stepRunner.reset();
    this.droppedSeconds = 0;
    this.physicsStepMilliseconds = 0;
    this.lastDebugFrame = -Infinity;
    this.emitSnapshot();
  }

  private createTable(): void {
    const colors = { upper: 0x44786b, middle: 0x386a60, lower: 0x356258, rail: 0x514a3e, chute: 0x22483f };
    const materials = Object.fromEntries(Object.entries(colors).map(([name, color]) => [name,
      new THREE.MeshStandardMaterial({ color, metalness: 0.4, roughness: 0.51 })]));
    for (const { box, material } of TABLE_BOXES) this.scene.add(this.boxMesh(box, materials[material]!));
    for (const { box, yaw } of SIDE_GUIDES) {
      const guide = this.boxMesh(box, this.pusherMaterial);
      guide.rotation.y = yaw;
      this.scene.add(guide);
    }
    const { vertices, indices } = createLowerDeckMeshData();
    const lowerDeck = new THREE.BufferGeometry();
    lowerDeck.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    lowerDeck.setIndex(new THREE.BufferAttribute(indices, 1));
    const facetedDeck = lowerDeck.toNonIndexed();
    lowerDeck.dispose();
    facetedDeck.computeVertexNormals();
    this.scene.add(new THREE.Mesh(facetedDeck, materials.lower));
    // Flush brass caps and a recessed front apron share one draw call.
    const { table } = EXPERIMENT_CONFIG;
    const trim: TableBox[] = [];
    for (const { box, material } of TABLE_BOXES) {
      if (material !== 'rail' || box.size[0] > 0.2) continue;
      trim.push({ size: [0.09, 0.018, box.size[2]], center: [box.center[0], box.center[1] + box.size[1] / 2, box.center[2]] });
    }
    for (const stage of STAGES) {
      trim.push({ size: [table.width, 0.034, 0.016], center: [0, stage.topY - 0.11, stage.frontZ] });
    }
    const front = table.lower.frontZ + 1.12;
    this.scene.add(this.boxMesh({ size: [table.width + 0.12, 0.36, 0.16], center: [0, -1.05, front] }, materials.rail!));
    for (let i = -5; i <= 5; i += 1) {
      trim.push({ size: [0.23, 0.024, 0.018], center: [i * 0.39, -1.02, front + 0.086] });
    }
    const bands = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.pusherMaterial, trim.length);
    const transform = new THREE.Matrix4();
    trim.forEach(({ size, center }, i) => bands.setMatrixAt(i, transform.makeScale(...size).setPosition(...center)));
    this.scene.add(bands);
    const inlays = new THREE.MeshStandardMaterial({ color: 0x4d625b, metalness: 0.3, roughness: 0.46 });
    const xEdge = PUSHER_BOX.size[0] / 2;
    const zEdge = PUSHER_BOX.size[2] / 2;
    const yTop = PUSHER_BOX.size[1] / 2 + 0.002;
    STAGES.forEach(() => {
      const pusher = this.boxMesh(PUSHER_BOX, this.pusherMaterial);
      const trim = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), inlays, 6);
      for (const [i, side] of [-1, 1].entries()) {
        trim.setMatrixAt(i, transform.makeScale(0.028, 0.006, 2 * zEdge - 0.16).setPosition(side * (xEdge - 0.09), yTop, 0));
        trim.setMatrixAt(i + 2, transform.makeScale(0.55, 0.006, 0.032).setPosition(side * (xEdge - 0.35), yTop, zEdge - 0.09));
        trim.setMatrixAt(i + 4, transform.makeScale(0.55, 0.025, 0.018).setPosition(side * (xEdge - 0.35), 0.06, zEdge));
      }
      pusher.add(trim);
      this.pusherViews.push(pusher);
      this.scene.add(pusher);
    });
  }

  private createFeedRailView(channel: UpperFeed): THREE.Group {
    const rail = new THREE.Group();
    const { start, yaw, length, tilt, run, drop } = upperRailGeometry(channel);
    rail.position.set(start[0], start[1], start[2]);
    rail.rotation.y = yaw;
    const rod = new THREE.CapsuleGeometry(UPPER_FEED.radius, length, 3, 8);
    const steel = new THREE.MeshStandardMaterial({
      color: 0xa7d4cc, metalness: 0.42, roughness: 0.31,
      emissive: 0x205d56, emissiveIntensity: 0.48,
    });
    for (const x of [-UPPER_FEED.halfGauge, UPPER_FEED.halfGauge]) {
      const mesh = new THREE.Mesh(rod, steel);
      mesh.position.set(x, -drop / 2, run / 2);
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
    const vertices = ballTowerVertices();
    const points = [];
    for (let i = 0; i < vertices.length; i += 3) {
      points.push(new THREE.Vector3(vertices[i], vertices[i + 1], vertices[i + 2]));
    }
    const pyramid = new ConvexGeometry(points);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(pyramid), new THREE.LineBasicMaterial({ color: 0xe5be75 }));
    const casing = new THREE.Mesh(pyramid, new THREE.MeshBasicMaterial({
      color: 0xf9c668, transparent: true, opacity: 0.14, depthWrite: false,
    }));
    const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffcc4f, metalness: 0.36, roughness: 0.34, emissive: 0x7e4905, emissiveIntensity: 0.35 }),
      BALL_TOWER_GOLD_COUNT);
    const matrix = new THREE.Matrix4();
    let index = 0;
    for (let layer = 0; layer < BALL_TOWER_LEVELS; layer += 1) {
      const side = BALL_TOWER_LEVELS - layer;
      const center = (side - 1) / 2;
      for (let row = 0; row < side; row += 1) {
        for (let column = 0; column < side; column += 1) {
          matrix.makeTranslation((column - center) * 0.15, -0.246 + layer * 0.108, (row - center) * 0.15);
          balls.setMatrixAt(index++, matrix);
        }
      }
    }
    this.pyramidTowerView.add(balls, casing, edge);

    const [diameter, height] = ballTowerLayout({ kind: 'jackpot', shape: 'cylinder', payout: 0 }).size;
    const radius = diameter / 2;
    const caseMesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 24, 1, true), casing.material);
    const rings = new THREE.InstancedMesh(new THREE.TorusGeometry(radius, 0.023, 5, 24), this.pusherMaterial, 4);
    const ringTransform = new THREE.Object3D();
    ringTransform.rotation.x = Math.PI / 2;
    for (let ring = 0; ring < rings.count; ring += 1) {
      ringTransform.position.y = (-0.5 + ring / (rings.count - 1)) * height;
      ringTransform.updateMatrix();
      rings.setMatrixAt(ring, ringTransform.matrix);
    }
    const column = new THREE.InstancedMesh(new THREE.SphereGeometry(ball.radius, 10, 8), balls.material, CYLINDER_TOWER_GOLD_COUNT);
    CYLINDER_TOWER_BALLS.forEach((position, index) => column.setMatrixAt(index, matrix.makeTranslation(...position)));
    this.cylinderTowerView.add(caseMesh, rings, column);
    this.towerView.add(this.pyramidTowerView, this.cylinderTowerView);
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
    const tower = this.simulation.tower;
    this.towerView.visible = !!tower;
    if (tower) {
      const reward = this.simulation.activeTowerReward!;
      this.cylinderTowerView.visible = reward.shape === 'cylinder';
      this.pyramidTowerView.visible = reward.shape === 'pyramid';
      if (reward.kind === 'jackpot') this.pyramidTowerView.scale.set(...JP_TOWER_SCALE);
      else this.pyramidTowerView.scale.setScalar(1);
      this.towerView.position.copy(tower.translation());
      this.towerView.quaternion.copy(tower.rotation());
    }
    this.changedInstances.clear();
    for (const instances of this.instances.values()) instances.count = 0;
    for (const { body, shape, number, qualified, miniGame, gold } of this.simulation.pieces.values()) {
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
        const color = qualified || gold ? qualificationColor : miniGame ? miniGameColors[miniGame] : ordinaryColor;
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
      rewardQueued: sim.rewardQueued, towerQueued: sim.towerQueued, towerPhase: sim.towerPhase,
      jackpotTowersQueued: sim.jackpotTowersQueued, activeTowerReward: sim.activeTowerReward,
      crowdStress: sim.crowdStress, physicsStepMilliseconds: this.physicsStepMilliseconds,
      drive: sim.running, paused: this.paused, droppedSeconds: this.droppedSeconds, qualification: sim.qualification,
      debugLimited: this.showDebug && sim.pieces.size > debugLineLimit,
    });
  }
}
