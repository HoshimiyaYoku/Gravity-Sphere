import {RelicDelivery} from '../art/RelicDelivery';
import {Aqueduct} from '../art/Aqueduct';
import { JackpotHall, type HallScore } from '../art/JackpotHall';
import { JackpotStage } from '../art/JackpotStage';
import { JackpotGlass } from '../art/JackpotGlass';
import { SCREEN_WIDTH } from '../draw/ObservatoryScreen';
import { Railworks } from '../art/Railworks';
import { towerAura } from '../art/TowerAura';
import { RestorationGallery } from '../art/RestorationGallery';
import { cabinetReflections, pusherInlay } from '../art/StarAtlas';
import { MAX_TOWER_LEVELS, towerLevels, type BallTowerReward } from '../config/ballTower';
import type { JackpotAward } from './JackpotPayout';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

import { DeckView } from '../art/DeckView';
import { DeckPlay, type DeckConfig } from './DeckPlay';
import { CABINET_FLOOR_Y, createObservatoryCabinet, MECHANISM_MOUNTS, SCREEN_MOUNT } from '../art/ObservatoryCabinet';
import { PlayfieldLights } from '../art/PlayfieldLights';
import type { Opening } from './OpeningRack';
import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { qualityProfiles, RenderQuality, type Quality } from '../config/renderQuality';
import { FixedStepRunner } from '../core/FixedStepRunner';
import { MINI_GAME_BALLS, type MiniGameBall } from '../draw/miniGameDraw';
import { CameraDirector, type CameraMode, type Shot } from '../art/CameraDirector';
import { SingleHoleView } from '../draw/SingleHoleView';
import { EmberView } from '../jpc/EmberView';
import { JackpotWheelView } from '../jpc/JackpotWheelView';
import { PIECES, PIECE_SHAPES, type PieceShape, type ShapeSelection } from './pieces';
import { backingRearZ, CATCH_FLOOR_Y, cylinderTowerBalls, ballTowerLayout, TRAY_FRONT_Z, PUSHER_BOX, FEED_BACKSTOP, SIDE_WINGS, STAGES, TABLE_BOXES, TRAY_GUARD, TRAY_WINGS, createLowerDeckMeshData, type FeedSide, type TableBox } from './tableLayout';
import { TableSimulation, type ExperimentEvent } from './TableSimulation';

export type { ExperimentEvent } from './TableSimulation';

export interface ExperimentSnapshot {
  fps: number;
  active: number;
  front: number;
  left: number;
  right: number;
  ordinaryFront: number;
  ordinarySide: number;
  recovery: TableSimulation['recovery'];
  recovered: number;
  peak: number;
  queued: number;
  rewardQueued: number;
  towerCount: number;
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
  deck: DeckConfig;
  onLip?: () => void;
  onSnapshot: (snapshot: ExperimentSnapshot) => void;
  onEvent: (event: ExperimentEvent) => void;
  onPlayerLaunch: () => void;
  onFrame: (seconds: number) => void;
  onOrbit: () => void;
}

const { ball, physics } = EXPERIMENT_CONFIG;
const debugLineLimit = 240;
const cabinetFov = 40;
const stampColor = new THREE.Color(0x25ffac);
const ordinaryColor = new THREE.Color(0xd4dccc);
const qualificationColor = new THREE.Color(0xffcd45);
const miniGameColors = { wheel: new THREE.Color(MINI_GAME_BALLS.wheel.color), explore: new THREE.Color(MINI_GAME_BALLS.explore.color), balance: new THREE.Color(MINI_GAME_BALLS.balance.color) };

function pieceGeometry(shape: PieceShape, quality: Quality): THREE.BufferGeometry {
  const vertices = PIECES[shape].vertices;
  if (vertices) {
    const points: THREE.Vector3[] = [];
    for (let index = 0; index < vertices.length; index += 3) {
      points.push(new THREE.Vector3(vertices[index], vertices[index + 1], vertices[index + 2]));
    }
    return new ConvexGeometry(points);
  }

  const key = shape === 'qualification';
  const radius = PIECES[shape].clearance;
  const profile = qualityProfiles[quality];
  return new THREE.SphereGeometry(radius, key ? Math.max(16, profile.segments) : profile.segments, key ? Math.max(10, profile.rings) : profile.rings);
}

export class PushTableExperiment {
  readonly aqueduct=new Aqueduct();
  private readonly delivery=new RelicDelivery();
  get descending(){return this.simulation.qualification==='queued';}
  private readonly hall:JackpotHall;
  private readonly furnace:THREE.Group;
  hallScore?:HallScore;
  get enteringHall(){ return this.director.enteringHall; }
  private readonly deckView = new DeckView();
  get deck() { return this.simulation.deck; }
  private readonly housing = createObservatoryCabinet();
  readonly gallery = new RestorationGallery(this.housing.lensMap);
  readonly cabinet = new SingleHoleView(this.housing.lensMap);
  readonly jackpotBoards = {
    ember: new EmberView(),
    star: new JackpotWheelView('star', this.housing.lensMap),
  };
  private readonly scene = new THREE.Scene();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(cabinetFov, 1, 0.45, 100);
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
  private column!: THREE.InstancedMesh;
  private towerCase!: THREE.Mesh;
  private towerRings!: THREE.InstancedMesh;
  private towerFoot!: THREE.Mesh;
  private readonly towerViews: THREE.Group[] = [];
  private jackpotStage?: JackpotStage;
  private jackpotGlass?: JackpotGlass;
  private readonly towerTop = new THREE.Vector3();
  private readonly rails = new Railworks();
  private readonly aura = towerAura();
  private readonly feedNotice: NonNullable<TableSimulation['onRewardLaunch']> = (total,sent,special) => {
    this.cabinet.screen.onRewardLaunch(total,sent,special);
    if (special) this.rails.release(special);
  };
  private readonly fieldLights = new PlayfieldLights();
  private readonly inlay = pusherInlay();
  private readonly reflection = cabinetReflections();
  private readonly pusherMaterial = this.fieldLights.illuminate(new THREE.MeshStandardMaterial({ color: 0xb99060, metalness: 0.56, roughness: 0.32 }));
  private readonly accent = new THREE.DirectionalLight(0x80c4ff, 2.35);
  private readonly floorMap = this.createFloorMap();
  private simulation: TableSimulation;
  private onBallImpact?: () => void;
  private shape: ShapeSelection = 'sphere';
  private paused = false;
  private showDebug = false;
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly director = new CameraDirector(this.camera);
  private lastFrame = 0;
  private lastSnapshot = 0;
  private lastDebugFrame = -Infinity;
  private droppedSeconds = 0;
  private fps = 0;
  private renderedQuality: Quality;
  private physicsStepMilliseconds = 0;
  private normalCapacity: number | undefined;

  constructor(canvas: HTMLCanvasElement, private readonly callbacks: ExperimentCallbacks, private readonly quality: RenderQuality) {
    // Smooth the thin inlay on low-DPI desktop panels. Phones use the scalable drawing buffer.
    const antialias = quality.current !== 'low' && window.devicePixelRatio <= 1 && matchMedia('(pointer:fine)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias, powerPreference: 'high-performance' });
    this.renderedQuality = quality.current;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, qualityProfiles[quality.current].pixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.78;
    this.scene.environmentIntensity = 0.83;
    this.scene.environment = quality.current === 'low' ? null : this.reflection;
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(this.director.target);
    // OrbitControls also emits 'start' on a tap with no drag. Keep tracking
    // until the controls actually move the camera.
    this.controls.addEventListener('change', () => {
      if (this.director.orbiting) return;
      this.director.orbit();
      this.callbacks.onOrbit();
    });
    this.controls.rotateSpeed = 0.78;
    this.controls.zoomSpeed = 0.82;
    this.controls.enableDamping = !this.reducedMotion.matches;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 36;
    this.controls.maxPolarAngle = Math.PI * 0.48;

    this.scene.background = new THREE.Color(0x111e2b);
    this.scene.fog = new THREE.FogExp2(0x111e2b, 0.012);
    const key = new THREE.DirectionalLight(0xffe0ad, 3.05);
    key.position.set(-5, 9, 6);
    const sky = new THREE.HemisphereLight(0xc5dfee, 0x564239, 1.58);
    this.scene.add(sky, key);
    this.accent.position.set(5, 5, -7);
    this.scene.add(this.accent);

    this.simulation = new TableSimulation(DEFAULT_TUNING, this.shape, true, callbacks.onEvent, true, callbacks.onPlayerLaunch);
    this.simulation.deck = new DeckPlay(this.simulation.world, callbacks.deck);
    this.scene.add(this.deckView.group);
    this.rails.reset();
    this.simulation.onRewardLaunch = this.feedNotice;
    this.simulation.onLip = this.callbacks.onLip;
    this.createTable();
    this.createBallTower();
    this.scene.add(this.rails.group,this.aura.veil);
    const { ember, star } = this.jackpotBoards;
    const { machine: forge, assembly } = this.cabinet.screen.installForge();
    for (const [view, mount] of [
      [this.cabinet.group, MECHANISM_MOUNTS.ring],
      [ember.group, MECHANISM_MOUNTS.ember],
      [forge, MECHANISM_MOUNTS.forge],
      [star.group, MECHANISM_MOUNTS.star],
    ] as const) {
      view.position.set(mount.x, mount.y, mount.z);
      view.scale.setScalar(mount.scale);
    }
    this.furnace=forge;
    this.hall=new JackpotHall({ember:ember.group,star:star.group,forge:assembly});
    this.scene.add(this.hall.group,this.hall.bridge,this.aqueduct.group,this.delivery.group);
    // Keep the monitor lens feeds, free the main cabinet for the actual counterweight bay.
    for(const root of [ember.group,star.group,forge])root.traverse(part=>part.layers.disable(0));
    this.cabinet.screen.live.connect({
      ring: this.cabinet.group, star: star.group, ember: ember.group, forge: assembly,
    }, [key, sky, this.accent]);
    this.cabinet.displayGroup.scale.setScalar(SCREEN_MOUNT.scale);
    this.cabinet.displayGroup.position.set(0, SCREEN_MOUNT.y, SCREEN_MOUNT.z);
    this.cabinet.displayGroup.rotation.x = SCREEN_MOUNT.rake;
    this.scene.add(this.cabinet.group, this.cabinet.displayGroup, ember.group, star.group, forge);
    this.scene.add(this.housing.group, this.gallery.group);
    const material = this.fieldLights.illuminate(new THREE.MeshStandardMaterial({ metalness: 0.48, roughness: 0.21 }));
    for (const shape of [...PIECE_SHAPES, 'reward', 'qualification'] as const) {
      const instances = new THREE.InstancedMesh(pieceGeometry(shape, quality.current), material, shape === 'qualification' ? 1 : ball.hardLimit);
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

  impactPoint(id: 'ember' | 'star' | 'forge') {
    const { x,y,z } = MECHANISM_MOUNTS[id];
    const point = id === 'forge' ? new THREE.Vector3(x,y,z) : this.jackpotBoards[id].landingPoint();
    const screen = this.cabinet.screen;
    if (this.director.current===id && !this.director.orbiting) {
      const source=id==='forge'?this.furnace:this.jackpotBoards[id].group;
      this.hall.project(id,source,point);
    } else if (this.director.current === 'screen' && !this.director.orbiting) {
      if (screen.feed === id) screen.live.onMonitor(point);
      else return { x: 0.5, y: 0.48 };
    }
    point.project(this.camera);
    if (Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) > 1) return { x: 0.5, y: 0.48 };
    return { x: 0.5 + point.x / 2, y: 0.5 - point.y / 2 };
  }

  selectCamera(mode: CameraMode): void {
    // Flush residual OrbitControls momentum before returning to a guided shot.
    if (this.director.orbiting) {
      this.controls.enableDamping = false;
      this.controls.update();
    }
    this.director.select(mode, this.controls.target);
  }

  get payout() { return this.simulation.payout; }

  launchJackpot(award: JackpotAward) {
    this.simulation.launchJackpot(award);
    this.coverLift('play');
    this.emitSnapshot();
  }

  get risingTower() { return this.simulation.presentingTower; }

  coverLift(resume: Shot) {
    const reward = this.risingTower;
    const target = this.payout ? 'play' : resume;
    const travelling = this.director.coverLift(reward ? ballTowerLayout(reward).size[1] : 0, target);
    if (this.payout && !travelling) this.director.follow(target);
    const hold = travelling || !!this.payout;
    const screen = this.cabinet.screen;
    screen.drawHeld = hold;
    screen.show.jackpot = this.payout?.id;
    screen.show.lifting = hold && !!reward;
    return hold;
  }

  follow(shot: Shot): void {
    this.director.follow(shot==='play' && this.simulation.descent>=0 && !this.payout ? 'descent' : shot);
  }

  togglePause(): void {
    this.paused = !this.paused;
    this.stepRunner.reset();
    this.emitSnapshot();
  }

  get driving() { return this.simulation.running; }

  toggleDrive(): void {
    this.simulation.running = !this.simulation.running;
    this.emitSnapshot();
  }

  setShape(shape: ShapeSelection): void { this.shape = shape; }
  setBallImpactListener(listener?: () => void): void {
    this.onBallImpact = listener;
    this.simulation.setBallImpactListener(listener);
  }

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

  reset(opening: Opening = 'standard'): void { this.rebuild(undefined, opening); }

  get autoFeeding(): boolean { return this.simulation.autoFeeding; }

  set autoInterval(seconds: number) { this.simulation.autoInterval = seconds; }

  startAutoFeed(reserve: () => number): void {
    this.simulation.startAutoFeed(() => {
      const count = reserve();
      return count ? { count, shape: this.shape } : undefined;
    });
    this.emitSnapshot();
  }

  stopAutoFeed(): number {
    const cancelled = this.simulation.stopAutoFeed();
    this.emitSnapshot();
    return cancelled;
  }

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

  awardBalls(count: number, source: 'supply' | 'ember' = 'supply'): void {
    this.simulation.enqueueRewardBalls(count, source);
    this.emitSnapshot();
  }

  startStress(): void {
    this.rebuild(undefined, 'standard', true);
    this.simulation.running = true;
    this.simulation.startStressFeed(this.shape);
    this.paused = false;
    this.emitSnapshot();
  }

  startCrowdStress(count: 600 | 1000 | 3000): void {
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
    this.jackpotStage?.dispose();
    this.jackpotGlass?.dispose();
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
    this.inlay.dispose();
    this.reflection.dispose();
    this.floorMap.dispose();
    this.hall.dispose();
    this.aqueduct.dispose();
    this.housing.disposeTextures();
    this.renderer.dispose();
  }

  private rebuild(crowdCapacity?: number, opening: Opening = 'standard', stress = false): void {
    const tuning = { ...this.simulation.tuning, activeLimit: this.normalCapacity ?? this.simulation.tuning.activeLimit };
    this.normalCapacity = crowdCapacity === undefined ? undefined : tuning.activeLimit;
    if (crowdCapacity !== undefined) tuning.activeLimit = crowdCapacity;
    this.simulation.dispose();
    this.simulation = new TableSimulation(tuning, this.shape, opening === 'standard' && crowdCapacity === undefined, this.callbacks.onEvent, crowdCapacity === undefined, this.callbacks.onPlayerLaunch);
    if (opening === 'dense') this.simulation.startDenseTable();
    else if (typeof opening === 'object') this.simulation.loadOpening(opening);
    if (!stress && crowdCapacity === undefined) this.simulation.deck = new DeckPlay(this.simulation.world, this.callbacks.deck);
    this.rails.reset();
    this.simulation.onRewardLaunch = this.feedNotice;
    this.simulation.onLip = this.callbacks.onLip;
    if (crowdCapacity === undefined) this.simulation.setBallImpactListener(this.onBallImpact);
    this.towerView.visible = false;
    for (const slots of this.renderedPieces.values()) slots.length = 0;
    this.stepRunner.reset();
    this.droppedSeconds = 0;
    this.physicsStepMilliseconds = 0;
    this.lastDebugFrame = -Infinity;
    this.emitSnapshot();
  }

  // A single painted ground plane supplies the pool of light and cabinet shadow.
  private createFloorMap(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.translate(256, 256);
    const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, 248);
    pool.addColorStop(0, '#435560');
    pool.addColorStop(0.60, '#253944');
    pool.addColorStop(1, '#111e2b');
    ctx.fillStyle = pool;
    ctx.fillRect(-256, -256, 512, 512);
    ctx.scale(0.8, 1.35);
    const shade = ctx.createRadialGradient(0, 0, 22, 0, 0, 100);
    shade.addColorStop(0, '#070e12');
    shade.addColorStop(1, '#070e1200');
    ctx.fillStyle = shade;
    ctx.fillRect(-100, -100, 200, 200);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }

  private createTable(): void {
    const colors = { upper: 0x244562, lower: 0x172f48, rail: 0x283b4b, chute: 0x203642 };
    const materials = Object.fromEntries(Object.entries(colors).map(([name, color]) => [name,
      this.fieldLights.illuminate(new THREE.MeshStandardMaterial({ color, metalness: 0.4, roughness: 0.51 }))]));
    for (const { box, material } of TABLE_BOXES) {
      if (material !== 'rewardGuide') this.scene.add(this.boxMesh(box, materials[material]!));
    }
    const { vertices, indices } = createLowerDeckMeshData();
    const deck = new THREE.BufferGeometry();
    deck.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    deck.setIndex(new THREE.BufferAttribute(indices, 1));
    const facetedDeck = deck.toNonIndexed();
    deck.dispose();
    facetedDeck.computeVertexNormals();
    this.scene.add(new THREE.Mesh(facetedDeck, materials.lower));
    // Flush brass caps and a recessed front apron share one draw call.
    const { table } = EXPERIMENT_CONFIG;
    const rear = backingRearZ(0) - 0.5;
    const baseDepth = TRAY_FRONT_Z - rear;
    const baseCenter = (TRAY_FRONT_Z + rear) / 2;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(36, 36),
      new THREE.MeshBasicMaterial({ map: this.floorMap, toneMapped: false }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, CABINET_FLOOR_Y - 0.01, baseCenter);
    this.scene.add(floor);
    const plinth = this.boxMesh({ size: [table.width + 0.30, 0.43, baseDepth], center: [0, CATCH_FLOOR_Y - 0.22, baseCenter] }, materials.rail!);
    this.scene.add(plinth);
    const trim: TableBox[] = [];
    for (const side of [-1, 1]) {
      trim.push({ size: [0.035, 0.045, baseDepth - 0.14], center: [side * (table.width / 2 + 0.15), CATCH_FLOOR_Y - 0.14, baseCenter] });
      // Repeated ribs frame the stepped enclosure, clear of the side drains.
      for (const stage of STAGES) {
        const z = stage.rearZ + 0.24;
        trim.push({ size: [0.09, stage.topY + 1.19, 0.13],
          center: [side * (table.width / 2 + 0.16), (stage.topY - 1.05) / 2, z] });
      }
    }
    // Transparent windows share their exact profiles with the colliders.
    const glass = new THREE.MeshBasicMaterial({
      color: 0xb9e0dc, transparent: true, opacity: 0.04, depthWrite: false, side: THREE.DoubleSide,
    });
    glass.forceSinglePass = true;
    const clear = glass.clone();
    clear.opacity = 0.012;
    for (const panes of [...SIDE_WINGS, [...TRAY_WINGS, FEED_BACKSTOP], TRAY_GUARD]) {
      const vertices = panes.flatMap(({ face }) => face.flat());
      const indices = panes.flatMap((_, i) => {
        const base = 4 * i;
        return [base, base + 1, base + 2, base, base + 2, base + 3];
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      geometry.setIndex(indices);
      this.scene.add(new THREE.Mesh(geometry, panes === TRAY_GUARD ? clear : glass));
    }
    for (const side of [-1, 1]) {
      const x = side * (table.width / 2 + 0.08);
      // Small glazing clips fasten the panes to the sill without a front corner post.
      for (const z of [table.upper.rearZ, table.lower.rearZ + 0.55, table.sideOpening.rearZ - 0.3]) {
        const stage = z < table.lower.rearZ ? table.upper : table.lower;
        trim.push({ size: [0.19, 0.22, 0.15], center: [x, stage.topY + 1.04, z] });
      }
    }
    for (const { box, material } of TABLE_BOXES) {
      if (material !== 'rail' || box.size[0] > 0.2) continue;
      trim.push({ size: [0.09, 0.018, box.size[2]], center: [box.center[0], box.center[1] + box.size[1] / 2, box.center[2]] });
    }
    for (const stage of STAGES) {
      trim.push({ size: [table.width, 0.034, 0.016], center: [0, stage.topY - 0.11, stage.frontZ] });
    }
    const front = TRAY_FRONT_Z - 0.07;
    this.scene.add(this.boxMesh({ size: [table.width + 0.12, 0.36, 0.16], center: [0, CATCH_FLOOR_Y + 0.05, front] }, materials.rail!));
    for (let i = -5; i <= 5; i += 1) {
      trim.push({ size: [0.23, 0.024, 0.018], center: [i * 0.39, CATCH_FLOOR_Y + 0.08, front + 0.086] });
    }
    const bands = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.pusherMaterial, trim.length);
    const transform = new THREE.Matrix4();
    trim.forEach(({ size, center }, i) => bands.setMatrixAt(i, transform.makeScale(...size).setPosition(...center)));
    this.scene.add(bands);
    this.scene.add(this.fieldLights.cabinet());
    const insert = this.fieldLights.illuminate(new THREE.MeshStandardMaterial({ map: this.inlay, metalness: 0.37, roughness: 0.35 }));
    STAGES.forEach(() => {
      const pusher = this.boxMesh(PUSHER_BOX, this.pusherMaterial);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(PUSHER_BOX.size[0]-0.17, PUSHER_BOX.size[2]-0.19), insert);
      top.rotation.x = -Math.PI/2;
      top.position.y = PUSHER_BOX.size[1]/2 + 0.012;
      pusher.add(top, this.fieldLights.pusher());
      this.pusherViews.push(pusher);
      this.scene.add(pusher);
    });
  }

  private boxMesh(box: TableBox, material: THREE.MeshStandardMaterial): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...box.size), material);
    mesh.position.set(...box.center);
    mesh.rotation.y = box.yaw ?? 0;
    return mesh;
  }

  private createBallTower(): void {
    const [diameter] = ballTowerLayout({ kind: 'jackpot', shape: 'cylinder', payout: 0 }).size;
    const radius = diameter / 2;
    this.towerCase = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x93dcca, transparent: true, opacity: 0.12, depthWrite: false }));
    this.towerRings = new THREE.InstancedMesh(new THREE.TorusGeometry(radius, 0.023, 5, 24), this.pusherMaterial, 4);
    this.column = new THREE.InstancedMesh(new THREE.SphereGeometry(ball.radius, 10, 8),
      this.fieldLights.illuminate(new THREE.MeshStandardMaterial({ color: 0xffc65b, metalness: 0.63, roughness: 0.23 })), MAX_TOWER_LEVELS * 9);
    this.towerFoot = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.96, 0.07, 24), this.pusherMaterial);
    this.towerView.add(this.column, this.towerCase, this.towerRings, this.towerFoot);
    this.towerView.visible = false;
    this.scene.add(this.towerView);
  }

  private presentPayout() {
    const { screen, displayGroup } = this.cabinet;
    const payout = this.payout;
    const canvas = this.renderer.domElement;
    screen.group.visible = !payout;
    if (!payout) {
      if (this.jackpotStage) this.jackpotStage.group.visible = false;
      if (this.jackpotGlass) this.jackpotGlass.group.visible = false;
      if (canvas.dataset.payout) delete canvas.dataset.payout;
      return;
    }
    if (!this.jackpotGlass || !this.jackpotStage) {
      this.jackpotStage = new JackpotStage(this.housing.lensMap);
      this.jackpotGlass = new JackpotGlass(SCREEN_WIDTH,this.housing.lensMap);
      this.scene.add(this.jackpotStage.group);
      displayGroup.add(this.jackpotGlass.group);
    }
    if (canvas.dataset.payout !== payout.id) canvas.dataset.payout = payout.id;
    this.jackpotStage.group.visible = this.jackpotGlass.group.visible = true;
    let top: THREE.Vector3 | undefined;
    let progress = payout.sent/payout.amount;
    if (payout.award.id === 'star') {
      const reward = payout.award.tower;
      for (const [body, tower] of this.simulation.towers) {
        if (tower !== reward) continue;
        const {x,y,z} = body.translation();
        const height = ballTowerLayout(reward).size[1];
        top = this.towerTop.set(x,y+height/2,z);
        progress = Math.min(1,Math.max(0,top.y/height));
      }
    }
    this.jackpotGlass.update(payout,screen.show,progress);
    this.jackpotStage.update(payout,screen.show,this.renderedQuality==='low',top);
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
      const show = this.cabinet.screen.show;
      show.lighting = this.quality.lighting;
      this.cabinet.tickPresentation(frameSeconds);
      this.housing.updateLights(show);
      this.gallery.update(show);
      this.rails.update(show, Math.min(frameSeconds,0.1));
      this.accent.color.setHex(this.gallery.dawn ? 0xffc48a : 0x80c4ff).lerp(show.tint, show.mode === 'idle' ? 0.12 : 0.52);
      this.accent.intensity = 2.12 + show.lightPower * 0.52;
      this.jackpotBoards.ember.tickPresentation(frameSeconds, this.reducedMotion.matches, show);
      this.jackpotBoards.star.tickPresentation(frameSeconds, this.reducedMotion.matches, show);
    }
    if (frameSeconds > 0) this.fps = this.fps === 0 ? 1 / frameSeconds : THREE.MathUtils.lerp(this.fps, 1 / frameSeconds, 0.08);
    if (!this.paused && !document.hidden) this.quality.sample(frameSeconds, this.simulation.pieces.size);
    else this.quality.resetSample();
    if (this.renderedQuality !== this.quality.current) this.applyQuality();
    this.syncVisuals();
    this.debugLines.visible = this.showDebug && this.simulation.pieces.size <= debugLineLimit;
    if (this.debugLines.visible && time - this.lastDebugFrame >= 80) {
      this.lastDebugFrame = time;
      this.updateDebugLines();
    }
    const cameraSeconds = Math.min(frameSeconds, 0.1);
    if (this.director.orbiting) {
      this.controls.enableDamping = !this.reducedMotion.matches;
      this.controls.dampingFactor = 1 - Math.exp(-8 * cameraSeconds);
      this.controls.update();
    } else {
      this.director.tick(cameraSeconds, this.reducedMotion.matches);
      this.controls.target.copy(this.director.target);
    }
    const shot = this.director.orbiting ? 'free' : this.director.current;
    const canvas = this.renderer.domElement;
    if (canvas.dataset.shot !== shot) canvas.dataset.shot = shot;
    const screen = this.cabinet.screen;
    this.hall.update(this.hallScore,this.director.inHall,screen.show,this.camera.position);
    this.presentPayout();
    if (!this.payout) screen.renderIfDirty();
    const feed = screen.feed;
    const held = screen.drawHeld ? 'true' : 'false';
    if (canvas.dataset.drawHeld !== held) canvas.dataset.drawHeld = held;
    if (canvas.dataset.feed !== (feed ?? '')) canvas.dataset.feed = feed ?? '';
    screen.live.render(this.renderer, this.scene, time, feed, this.renderedQuality, this.paused || screen.drawHeld,
      this.director.moving || shot === 'screen' || shot === 'play' || shot === 'tower' || shot === 'cabinet' || shot === 'free',
      this.cabinet.drawBallPosition);
    this.renderer.render(this.scene, this.camera);
    if (time - this.lastSnapshot >= 250) {
      this.lastSnapshot = time;
      this.emitSnapshot();
    }
  }

  private applyQuality(): void {
    this.renderedQuality = this.quality.current;
    this.scene.environment = this.renderedQuality === 'low' ? null : this.reflection;
    for (const [shape, mesh] of this.instances) {
      if (PIECES[shape].vertices) continue;
      const previous = mesh.geometry;
      mesh.geometry = pieceGeometry(shape, this.renderedQuality);
      previous.dispose();
    }
    this.resize();
  }

  private syncVisuals(): void {
    this.delivery.update(this.payout,this.simulation.descent,this.simulation.seconds,this.cabinet.screen.show.steady);
    this.deckView.update(this.deck, this.simulation.seconds, this.cabinet.screen.show.steady);
    this.aura.veil.visible = false;
    let index = 0;
    for (const [tower, reward] of this.simulation.towers) {
      let view = this.towerViews[index++];
      if (!view) {
        view = this.towerView.clone();
        this.towerViews.push(view);
        this.scene.add(view);
      }
      view.visible = true;
      const [column, cage, rings, foot] = view.children as [THREE.InstancedMesh, THREE.Mesh, THREE.InstancedMesh, THREE.Mesh];
      const levels = towerLevels(reward);
      if (levels !== view.userData.levels) {
        view.userData.levels = levels;
        const balls = cylinderTowerBalls(levels);
        column.count = balls.length;
        const matrix = new THREE.Matrix4();
        balls.forEach((position, index) => column.setMatrixAt(index, matrix.makeTranslation(...position)));
        column.instanceMatrix.needsUpdate = true;
        column.computeBoundingSphere();
        const height = ballTowerLayout(reward).size[1];
        cage.scale.y = height;
        foot.position.y = -height / 2 + 0.035;
        matrix.makeRotationX(Math.PI / 2);
        for (let ring = 0; ring < rings.count; ring++) {
          const y = height * (ring / (rings.count - 1) - 0.5);
          rings.setMatrixAt(ring, matrix.setPosition(0, y, 0));
        }
        rings.instanceMatrix.needsUpdate = true;
        rings.computeBoundingSphere();
      }
      view.position.copy(tower.translation());
      if (this.simulation.tower === tower && this.simulation.presentingTower) {
        this.aura.update(this.cabinet.screen.show,view.position.x,view.position.z,view.position.y + cage.scale.y/2);
      }
      view.quaternion.copy(tower.rotation());
    }
    for (; index < this.towerViews.length; index++) this.towerViews[index]!.visible = false;
    // Several collapsing towers can release more spheres than the normal feeder limit.
    const spheres = this.instances.get('sphere')!;
    if (this.simulation.pieces.size > spheres.instanceMatrix.count) {
      const capacity = Math.max(this.simulation.pieces.size, spheres.instanceMatrix.count * 2);
      const expanded = new THREE.InstancedMesh(spheres.geometry, spheres.material, capacity);
      expanded.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      expanded.frustumCulled = false;
      this.scene.remove(spheres);
      spheres.dispose();
      this.renderedPieces.delete(spheres);
      this.renderedPieces.set(expanded, []);
      this.instances.set('sphere', expanded);
      this.scene.add(expanded);
    }
    this.changedInstances.clear();
    for (const instances of this.instances.values()) instances.count = 0;
    for (const { body, shape, number, qualified, miniGame, gold } of this.simulation.pieces.values()) {
      const instances = this.instances.get(shape)!;
      const index = instances.count++;
      const slots = this.renderedPieces.get(instances)!;
      const marked = this.deck?.marked?.number === number;
      const key = marked ? -number : number;
      const changed = slots[index] !== key;
      if (!changed && body.isSleeping()) continue;
      const position = body.translation(this.matrix.position);
      const rotation = body.rotation();
      this.matrix.position.set(position.x, position.y, position.z);
      this.matrix.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
      this.matrix.updateMatrix();
      instances.setMatrixAt(index, this.matrix.matrix);
      this.changedInstances.add(instances);
      if (changed) {
        slots[index] = key;
        const color = marked ? stampColor : qualified || gold ? qualificationColor : miniGame ? miniGameColors[miniGame] : ordinaryColor;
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
    this.fieldLights.update(this.cabinet.screen.show, this.pusherViews[0]!.position.z, this.pusherViews[1]!.position.z);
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
    const ratio = Math.min(window.devicePixelRatio, qualityProfiles[this.renderedQuality].pixelRatio);
    this.renderer.setDrawingBufferSize(width, height, ratio);
    this.director.resize(width / height);
  }

  private emitSnapshot(): void {
    const sim = this.simulation;
    this.callbacks.onSnapshot({
      fps: this.fps, active: sim.pieces.size, front: sim.outlets.front, left: sim.outlets.left, right: sim.outlets.right,
      ordinaryFront: sim.ordinaryFront, ordinarySide: sim.ordinarySide, recovery: sim.recovery,
      recovered: sim.recovered, peak: sim.peakActive, queued: sim.queued, stressFed: sim.stressFed, stressTotal: sim.stressTotal,
      rewardQueued: sim.rewardQueued, towerCount: sim.towers.size, towerQueued: sim.towerQueued, towerPhase: sim.towerPhase,
      jackpotTowersQueued: sim.jackpotTowersQueued, activeTowerReward: sim.activeTowerReward,
      crowdStress: sim.crowdStress, physicsStepMilliseconds: this.physicsStepMilliseconds,
      drive: sim.running, paused: this.paused, droppedSeconds: this.droppedSeconds, qualification: sim.qualification,
      debugLimited: this.showDebug && sim.pieces.size > debugLineLimit,
    });
  }
}
