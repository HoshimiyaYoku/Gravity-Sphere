import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { FixedStepRunner } from '../core/FixedStepRunner';
import { PIECES, PIECE_SHAPES, type PieceShape, type ShapeSelection } from './pieces';
import { PUSHER_BOX, STAGES, TABLE_BOXES, createLowerDeckMeshData, type TableBox } from './tableLayout';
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
  stressFed: number;
  stressTotal: number;
  drive: boolean;
  paused: boolean;
  droppedSeconds: number;
  qualification: TableSimulation['qualification'];
  debugLimited: boolean;
}

interface ExperimentCallbacks {
  onSnapshot: (snapshot: ExperimentSnapshot) => void;
  onEvent: (event: ExperimentEvent) => void;
}

const { ball, physics } = EXPERIMENT_CONFIG;
const debugLineLimit = 240;
const palette = [0x68e6d5, 0xd9a14a, 0xd66b4d, 0xb7c7d9].map((color) => new THREE.Color(color));
const qualificationColor = new THREE.Color(0xffe058);

function pieceGeometry(shape: PieceShape): THREE.BufferGeometry {
  const vertices = PIECES[shape].vertices;
  if (vertices) {
    const points: THREE.Vector3[] = [];
    for (let index = 0; index < vertices.length; index += 3) {
      points.push(new THREE.Vector3(vertices[index], vertices[index + 1], vertices[index + 2]));
    }
    return new ConvexGeometry(points);
  }

  const geometry = new THREE.SphereGeometry(ball.radius, 14, 10);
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
  private readonly scene = new THREE.Scene();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  private readonly controls: OrbitControls;
  private readonly resizeObserver: ResizeObserver;
  private readonly stepRunner = new FixedStepRunner(physics.fixedStepSeconds, physics.maxSubSteps);
  private readonly matrix = new THREE.Object3D();
  private readonly instances = new Map<PieceShape, THREE.InstancedMesh>();
  private readonly debugLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false }));
  private readonly pusherViews: THREE.Mesh[] = [];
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
  private challengeOpen = false;

  constructor(canvas: HTMLCanvasElement, private readonly callbacks: ExperimentCallbacks) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.camera.position.set(5.2, 10.6, 9.7);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0.1, 0.58, -0.12);
    this.controls.enableDamping = true;
    this.controls.minDistance = 5.2;
    this.controls.maxDistance = 18;
    this.controls.maxPolarAngle = Math.PI * 0.48;

    this.scene.background = new THREE.Color(0x08100f);
    this.scene.fog = new THREE.FogExp2(0x08100f, 0.04);
    const key = new THREE.DirectionalLight(0xffd497, 4.4);
    key.position.set(-4, 8, 5);
    this.scene.add(new THREE.HemisphereLight(0xbbe9df, 0x18211d, 1.85), key);
    const accent = new THREE.PointLight(0x34d8c0, 19, 12, 2);
    accent.position.set(3.6, 2.2, -2.4);
    this.scene.add(accent);

    this.simulation = new TableSimulation(DEFAULT_TUNING, this.shape, true, callbacks.onEvent);
    this.createTable();
    for (const shape of [...PIECE_SHAPES, 'qualification'] as const) {
      const material = new THREE.MeshStandardMaterial({ vertexColors: shape === 'sphere', metalness: 0.45, roughness: 0.37 });
      const instances = new THREE.InstancedMesh(pieceGeometry(shape), material, shape === 'qualification' ? 1 : ball.hardLimit);
      instances.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      instances.frustumCulled = false;
      instances.count = 0;
      this.instances.set(shape, instances);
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
    this.simulation.setTuning(key, value);
    this.emitSnapshot();
  }

  setDebugVisible(visible: boolean): void {
    this.showDebug = visible;
    this.lastDebugFrame = -Infinity;
    this.emitSnapshot();
  }

  reset(): void { this.rebuild(); }

  spawnBatch(): void {
    this.simulation.enqueue(ball.spawnBatchSize, this.shape);
    this.emitSnapshot();
  }

  requestQualification(): void {
    this.simulation.requestQualification();
    this.emitSnapshot();
  }

  setChallengeOpen(open: boolean): void {
    this.challengeOpen = open;
    if (!open) {
      this.stepRunner.reset();
      this.emitSnapshot();
    }
  }

  startStress(): void {
    this.rebuild();
    this.simulation.running = true;
    this.simulation.startStressFeed(this.shape);
    this.paused = false;
    this.emitSnapshot();
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.simulation.dispose();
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

  private rebuild(): void {
    const tuning = this.simulation.tuning;
    this.simulation.dispose();
    this.simulation = new TableSimulation(tuning, this.shape, true, this.callbacks.onEvent);
    this.stepRunner.reset();
    this.droppedSeconds = 0;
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

  private boxMesh(box: TableBox, material: THREE.MeshStandardMaterial): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...box.size), material);
    mesh.position.set(...box.center);
    return mesh;
  }

  private animate(time: number): void {
    const frameSeconds = Math.max((time - this.lastFrame) / 1000, 0);
    this.lastFrame = time;
    if (this.challengeOpen) return;
    if (!this.paused) {
      const report = this.stepRunner.advance(frameSeconds, (dt) => {
        if (!this.challengeOpen) this.simulation.step(dt);
      });
      this.droppedSeconds += report.droppedSeconds;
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
      this.emitSnapshot();
    }
  }

  private syncVisuals(): void {
    for (const instances of this.instances.values()) instances.count = 0;
    for (const { body, shape, number, qualified } of this.simulation.pieces.values()) {
      const instances = this.instances.get(shape)!;
      const position = body.translation(this.matrix.position);
      const rotation = body.rotation();
      this.matrix.position.set(position.x, position.y, position.z);
      this.matrix.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
      this.matrix.updateMatrix();
      instances.setMatrixAt(instances.count, this.matrix.matrix);
      instances.setColorAt(instances.count, qualified ? qualificationColor : palette[(number - 1) % palette.length]!);
      instances.count += 1;
    }
    for (const instances of this.instances.values()) {
      if (!instances.count) continue;
      instances.instanceMatrix.needsUpdate = true;
      if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
    }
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
      drive: sim.running, paused: this.paused, droppedSeconds: this.droppedSeconds, qualification: sim.qualification,
      debugLimited: this.showDebug && sim.pieces.size > debugLineLimit,
    });
  }
}
