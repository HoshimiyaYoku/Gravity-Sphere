import { BalanceBeam } from '../art/Aqueduct';
import {BALANCE_DRAW_OPTIONS} from './miniGameDraw';
import {balancePose} from './Balance';
import { RelicShow } from '../art/RelicShow';
import { cameraBezel, cameraWindow, DrawCamera, type Feed } from '../art/DrawCamera';
import { ForgeView, paintForge } from '../jpc/ForgeView';
import type { Forge } from '../jpc/Forge';
import type { PrizeBand } from './SessionRhythm';
import * as THREE from 'three';

import { PANEL_HEIGHT as H, PANEL_WIDTH as W, coronaPlate, sealAtlas, seals, starChart, type Seal } from '../art/observatory';
import { CabinetShow, type ShowMode } from '../art/CabinetShow';
import { STAR_TOWER_RELEASE_BALLS, towerLevels, type BallTowerReward } from '../config/ballTower';
import type { TableSimulation } from '../experiment/TableSimulation';
import { STAR_POCKET_AWARDS, type JpId } from './JpTypeDraw';
import { indexAtWheelAngle, MINI_DRAW_CHARGE, PURPLE_NAMES, PURPLE_SLOTS, type MiniDrawOption } from './miniGameDraw';

import { dialSectors, type SupplyReward } from './rewardArt';
import { SupplyReceipt } from './SupplyReceipt';
import { FrontDropBanner } from './FrontDropBanner';
import { WaterShow } from '../art/WaterShow';
import type { TideMaze, TideRound } from './TideMaze';
import { TideMazeView, paintTide } from './TideMazeView';
import type { Waterfall, WaterfallState } from './Waterfall';
import { paintWaterfall, WaterfallView } from './WaterfallView';
import { EXPEDITIONS, expeditionSample, GOLD_AWARD, type Expedition, type Trip } from './Expedition';

export const SCREEN_WIDTH = 4.18;
export const SCREEN_HEIGHT = SCREEN_WIDTH * H / W;
const pixel = SCREEN_WIDTH / W;
const glyphX = (787 - W / 2) * pixel;
const glyphY = (H / 2 - 198) * pixel;
const turn = 2 * Math.PI;

export type Dial = 'mini' | 'balance' | 'jp';
type Page = 'idle' | 'dial' | 'result' | 'challenge' | 'jp-result' | 'fault' | 'maze' | 'waterfall' | 'forge';
type TowerPhase = TableSimulation['towerPhase'];
type Qualification = TableSimulation['qualification'];
const phaseNames: Record<TowerPhase, string> = {
  idle: '', retracting: '推块回缩', lifting: '球塔升起', returning: '推块复位', 'on-table': '推出或挤倒球塔',
};
const dialNames: Record<Dial, string> = { mini: '星图轮盘', balance: '配重天秤', jp: '遗迹航向' };
const sans = 'system-ui, sans-serif';
const serif = '"Songti SC", "Noto Serif CJK SC", serif';

function canvasMap(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function ink(map: THREE.Texture, transparent = false): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ map, transparent, depthWrite: !transparent, toneMapped: false, fog: false });
}

function selectSeal(geometry: THREE.PlaneGeometry, seal: Seal) {
  const index = seals.indexOf(seal);
  const u = index % 4 / 4;
  const v = 1 - Math.floor(index / 4) / 2;
  const uv = geometry.getAttribute('uv');
  uv.setXY(0, u, v); uv.setXY(1, u + 0.25, v);
  uv.setXY(2, u, v - 0.5); uv.setXY(3, u + 0.25, v - 0.5);
  uv.needsUpdate = true;
}

function fitLines(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, width: number, leading: number) {
  let line = '';
  for (const ch of value) {
    if (line && ctx.measureText(line + ch).width > width) {
      ctx.fillText(line.trim(), x, y);
      line = '';
      y += leading;
    }
    line += ch;
  }
  ctx.fillText(line.trim(), x, y);
}

/** A passive instrument. The only clocks here control painted light and result holds. */
export class ObservatoryScreen {
  readonly group = new THREE.Group();
  readonly show = new CabinetShow();
  drawHeld = false;
  readonly live = new DrawCamera();
  private beam?:BalanceBeam;
  readonly story = new RelicShow(pixel);

  get feed(): Feed | undefined {
    if (this.show.jackpot) return undefined;
    if (this.page === 'dial') return this.locked ? 'rail' : 'ring';
    if (this.page === 'challenge' || (this.page === 'jp-result' && this.hold > 3.8)) return this.jp;
    if (this.page === 'forge') return 'forge';
    return undefined;
  }
  private readonly coronaMap = canvasMap(coronaPlate());
  private readonly corona = new THREE.Mesh(new THREE.PlaneGeometry(382 * pixel, 382 * pixel), ink(this.coronaMap, true));
  private readonly sparks = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 4),
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }), 48);
  private readonly back = starChart();
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly textMap: THREE.CanvasTexture;
  private readonly atlas = canvasMap(sealAtlas());
  private readonly wheel: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly supply = new SupplyReceipt(pixel);
  private readonly notifications = new THREE.Group();
  private water?: WaterShow;
  private waterShow() {
    if (!this.water) {
      this.water = new WaterShow();
      const group = this.water.group;
      group.position.set(-W/2*pixel, H/2*pixel, 0.014);
      group.scale.setScalar(pixel);
      this.group.add(group);
    }
    return this.water;
  }
  private maze?: TideMazeView;
  private mazeRound?: TideRound;
  private mazeSlot?: number;
  private waterfall?: WaterfallView;
  private fallsState?: WaterfallState;
  private goldPhase = false;
  private forgeView?: ForgeView;
  private forge?: Forge;
  private forgeCount = -1;
  private forgeShots = -1;
  private get showingTrial() { return this.page === 'forge' || this.page === 'maze' || this.page === 'waterfall'; }
  private trip?: Trip;
  private resultCaption = '';
  private tripAngle = 0;
  private readonly companions: { wheel: THREE.Mesh; pointer: THREE.Mesh; face: THREE.Mesh; outline: THREE.Mesh }[] = [];
  private companionIndices: number[] = [];
  get multiDraw() { return this.page === 'dial' && this.companionIndices.length > 0; }
  readonly onRewardLaunch: NonNullable<TableSimulation['onRewardLaunch']> = (total, sent, special) => {
    this.supply.launch(total, sent, special);
    if (special === 'qualification') this.story.launch();
  };
  readonly catchBall = this.supply.catchBall.bind(this.supply);
  readonly win = this.supply.win.bind(this.supply);
  get revealingPrize() { return this.supply.visible; }
  readonly frontDrop = new FrontDropBanner(pixel);
  private captionHidden = false;
  private progressHidden = false;
  private readonly highlight = new THREE.Group();
  private readonly face = new THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>();
  private readonly outline = new THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>();
  private readonly wedges = new Map<string, THREE.RingGeometry>();
  private sectorIndex?: number;
  onSectorChange?: () => void;
  private readonly pointer: THREE.Mesh;
  private readonly ring: THREE.Mesh<THREE.PlaneGeometry>;
  private readonly seal: THREE.Mesh<THREE.PlaneGeometry>;
  private readonly motes: THREE.InstancedMesh;
  private readonly pose = new THREE.Matrix4();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private page: Page = 'idle';
  private dial: Dial = 'mini';
  private locked = false;
  private resultSeal: Seal = 'core';
  private jp: JpId = 'ember';
  private progress = 0;
  private pocket?: number;
  private gained?: number;
  private starPockets: readonly number[] = STAR_POCKET_AWARDS;
  private lastStarPocket?: number;
  private title = '';
  private status = '';
  private charge = 0;
  private cooldown = 0;
  private ignition = 0;
  private balance = 0;
  private balanceBalls = 0;
  private wheelBalls = 0;
  private towerValue = 0;
  private towerPhase: TowerPhase = 'idle';
  private tower?: BallTowerReward;
  private qualification: Qualification = 'idle';
  private stress = false;
  private paused = false;
  private pending = '';
  private energy = '';
  private credit = '';
  private creditTime = 0;
  private hold = 0;
  private dirty = true;
  private repairCaption = '';
  private activeSeal: Seal = 'core';

  private miniBand: PrizeBand = 'base';

  // The primary wheel is rightmost. Companion wheels occupy the left slots in draw order.
  private faces:readonly number[]=[0];
  private faceAt(i:number) { return i===0?this.faces.at(-1)!:this.faces[i-1] ?? 0; }
  private get dialMap() {
    return this.dial === 'mini' ? this.dials.mini[this.miniBand][this.faceAt(0)]! : this.dials[this.dial];
  }

  constructor(private readonly dials: {
    mini: Record<PrizeBand, THREE.CanvasTexture[]>;
    balance: THREE.CanvasTexture;
    jp: THREE.CanvasTexture;
  }) {
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d')!;
    this.textMap = canvasMap(this.canvas);
    this.textMap.generateMipmaps = false;
    this.textMap.minFilter = THREE.LinearFilter;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_WIDTH, SCREEN_HEIGHT), ink(this.textMap));
    const engraving = ink(this.atlas, true);
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(330 * pixel, 330 * pixel), engraving);
    selectSeal(this.ring.geometry, 'orbit');
    this.ring.position.set(glyphX, glyphY, 0.011);
    this.seal = new THREE.Mesh(new THREE.PlaneGeometry(318 * pixel, 318 * pixel), engraving);
    selectSeal(this.seal.geometry, 'core');
    this.seal.position.set(glyphX, glyphY, 0.017);
    this.wheel = new THREE.Mesh(new THREE.PlaneGeometry(261 * pixel, 261 * pixel), ink(dials.mini.base[0]!, true));
    this.wheel.position.set(glyphX, glyphY, 0.02);
    this.face.material = ink(dials.mini.base[0]!, true);
    this.outline.material.color.setHex(0xffdf98);
    this.outline.material.toneMapped = false;
    this.outline.scale.setScalar(1.018);
    this.face.position.z = 0.001;
    this.highlight.add(this.outline, this.face);
    this.highlight.position.z = 0.002;
    this.highlight.scale.setScalar(1.12);
    this.highlight.visible = false;
    this.wheel.add(this.highlight);
    this.pointer = new THREE.Mesh(new THREE.CircleGeometry(11 * pixel, 3, -Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff0be, fog: false, toneMapped: false }));
    this.pointer.name = '停盘指针';
    this.wheel.name = '单孔轮盘';
    this.pointer.position.set(glyphX, glyphY + 151 * pixel, 0.028);
    this.motes = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 4),
      new THREE.MeshBasicMaterial({ color: 0xffdf99, fog: false, toneMapped: false }), 8);
    this.motes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.motes.frustumCulled = false;
    this.corona.material.blending = THREE.AdditiveBlending;
    this.corona.position.set(glyphX, glyphY, 0.006);
    this.corona.name = '星仪光冠';
    this.sparks.name = '星屑光雨';
    this.sparks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparks.frustumCulled = false;
    for (let lane = 0; lane < 2; lane++) {
      const wheel = new THREE.Mesh(this.wheel.geometry, ink(dials.mini.base[0]!, true));
      const pointer = this.pointer.clone();
      wheel.name = '共振盘' + (lane + 2);
      pointer.name = '共振指针' + (lane + 2);
      const face = this.face.clone();
      face.material = wheel.material;
      const outline = this.outline.clone();
      const highlight = new THREE.Group();
      highlight.scale.copy(this.highlight.scale);
      highlight.position.copy(this.highlight.position);
      highlight.add(outline, face);
      wheel.add(highlight);
      this.companions.push({ wheel, pointer, face, outline });
      this.group.add(wheel, pointer);
    }
    this.notifications.add(this.supply.group, this.frontDrop.panel);
    this.group.add(this.story.panel, this.live.picture, glass, this.ring, this.seal, this.wheel, this.pointer, this.motes, this.notifications);
    this.group.add(this.corona, this.sparks);
    this.renderIfDirty();
  }

  setWheelAngle(radians: number, locked: boolean, extra: readonly number[] = []) {
    if (this.dial === 'mini' && extra.length) {
      extra.forEach((angle, i) => {
        const lane = this.companions[i]!;
        lane.wheel.rotation.z = angle;
        const next = indexAtWheelAngle(angle, PURPLE_SLOTS);
        if (this.companionIndices[i] !== next) {
          lane.face.geometry = lane.outline.geometry = this.sectorWedge(PURPLE_SLOTS, next);
          this.dirty = true;
        }
        this.companionIndices[i] = next;
      });
    }
    this.wheel.rotation.z = radians;
    if (locked !== this.locked) this.dirty = true;
    this.locked = locked;
    if (this.page !== 'dial') return;
    if (this.trip) {
      this.tripAngle = radians;
      if (locked) this.dirty = true;
      const index = expeditionSample(this.trip, radians).index;
      if (this.sectorIndex !== undefined && index !== this.sectorIndex) this.onSectorChange?.();
      this.sectorIndex = index;
      return;
    }
    if(this.dial==='balance'){
      this.beam?.update(radians);
      const i=balancePose(radians).index;
      if(i!==this.sectorIndex) {
        if(this.sectorIndex!==undefined)this.onSectorChange?.();
        this.sectorIndex=i;
        this.dirty=true;
      }
      return;
    }
    const count = this.dial === 'mini' ? PURPLE_SLOTS : dialSectors[this.dial].length;
    const index = indexAtWheelAngle(radians, count);
    if (index === this.sectorIndex) return;
    if (this.sectorIndex !== undefined) this.onSectorChange?.();
    this.sectorIndex = index;
    this.dirty = true;
    this.face.geometry = this.outline.geometry = this.sectorWedge(count, index);
    this.face.material.map = this.dialMap;
    this.highlight.visible = true;
  }

  private sectorWedge(count: number, index: number) {
    const key = count + '/' + index;
    let wedge = this.wedges.get(key);
    if (!wedge) {
      const arc = turn / count;
      const radius = 130.5 * pixel;
      wedge = new THREE.RingGeometry(21 * pixel, radius * 189 / 192, 32, 1,
        Math.PI / 2 - (index + 0.5) * arc, arc);
      const pos = wedge.getAttribute('position');
      const uv = wedge.getAttribute('uv');
      for (let i = 0; i < pos.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / (2 * radius), 0.5 + pos.getY(i) / (2 * radius));
      this.wedges.set(key, wedge);
    }
    return wedge;
  }

  setDial(mode: Dial | Trip | 'idle', band: PrizeBand = 'base', faces:readonly number[]=[0]) {
    this.show.nearMouth = false;
    if (mode === 'idle') this.show.reset();
    if(mode==='balance' && !this.beam) {
      this.beam=new BalanceBeam();
      this.beam.group.scale.setScalar(45*pixel);
      this.beam.group.position.set(251*pixel,86*pixel,0.12);
      this.group.add(this.beam.group);
    }
    this.hold = 0;
    this.companionIndices = [];
    this.sectorIndex = undefined;
    this.highlight.visible = false;
    this.page = mode === 'idle' ? 'idle' : 'dial';
    this.locked = false;
    this.trip = undefined;
    this.resultCaption = '';
    this.tripAngle = 0;
    if (typeof mode === 'object') {
      this.trip = mode;
    } else if (mode !== 'idle') {
      this.dial = mode;
      this.miniBand = band;
      this.faces=faces;
      this.wheel.material.map = this.dialMap;
      if (mode === 'mini') {
        for (const [i,lane] of this.companions.entries()) {
          (lane.wheel.material as THREE.MeshBasicMaterial).map = this.dials.mini[band][this.faceAt(i+1)]!;
        }
      }
    }
    this.dirty = true;
  }

  setDisplay(title: string, status: string, fault = false) {
    if (fault) {
      this.page = 'fault';
      this.hold = 0;
    } else if (title === this.title && status === this.status) return;
    this.title = title; this.status = status;
    this.dirty = true;
  }

  setChallengeProgress(id: JpId, count: number, pocket?: number, gained?: number) {
    this.page = 'challenge';
    this.jp = id; this.progress = count; this.pocket = pocket; this.gained = gained;
    this.dirty = true;
  }

  setStarPockets(amounts: readonly number[], lastPocket?: number) {
    this.starPockets = amounts;
    this.lastStarPocket = lastPocket;
    this.dirty = true;
  }

  showJpResult() {
    this.show.celebrate();
    this.page = 'jp-result';
    this.hold = 5;
    this.dirty = true;
  }

  showMiniResult(result: MiniDrawOption) {
    if (result.kind === 'ignite') {
      this.showResult('flame');
      return;
    }
    this.win(dialNames[this.dial], result.kind === 'mini' ? result.ball : result.amount, result.kind === 'tower');
    this.showResult(result.kind === 'tower' ? 'tower' : this.dial === 'balance' ? 'balance' : 'core');
  }

  showTripResult(game: Expedition, amount: number) {
    this.win(EXPEDITIONS[game] + (this.trip?.multiplier === 2 ? ' ×2' : ''), amount);
    this.trip = undefined;
    this.resultCaption = '遗迹远征';
    this.showResult('core');
  }

  installForge() {
    this.forgeView = new ForgeView();
    return this.forgeView;
  }

  updateForge(board?: Forge) {
    this.forgeView?.update(board, this.reducedMotion.matches || this.show.lighting === 'steady');
    if (!board) {
      this.forge = undefined;
      if (this.page === 'forge') this.page = 'idle';
      this.dirty = true;
      return;
    }
    if (this.page !== 'forge' || this.forgeCount !== board.landings.length || this.forgeShots !== board.released) {
      this.forgeCount = board.landings.length;
      this.forgeShots = board.released;
      this.page = 'forge';
      this.hold = 0;
      this.dirty = true;
    }
    this.forge = board;
  }

  updateTide(state: TideRound, maze: TideMaze) {
    if (!this.maze) {
      this.maze = new TideMazeView(pixel);
      this.group.add(this.maze.group);
    }
    if (this.page !== 'maze' || this.mazeRound !== state || this.mazeSlot !== maze.slot) {
      this.page = 'maze';
      this.mazeRound = state;
      this.mazeSlot = maze.slot;
      this.dirty = true;
    }
    this.maze.update(maze, this.reducedMotion.matches || this.show.lighting === 'steady');
    this.waterShow().tide(maze);
  }

  updateWaterfall(board: Waterfall) {
    if (!this.waterfall) {
      this.waterfall = new WaterfallView(pixel);
      this.group.add(this.waterfall.group);
    }
    if (this.page !== 'waterfall' || this.fallsState !== board.state || this.goldPhase !== board.gold) {
      this.page = 'waterfall';
      this.fallsState = board.state;
      this.goldPhase = board.gold;
      this.dirty = true;
    }
    this.waterfall.update(board, this.reducedMotion.matches || this.show.lighting === 'steady');
    this.waterShow().falls(board);
  }

  showTrialResult(title: string, total: number, forge = false) {
    this.win(title, total);
    this.resultCaption = forge ? '流星坠落' : '遗迹远征';
    this.showResult('core');
  }

  setRepairCaption(value: string) {
    if (this.repairCaption === value) return;
    this.repairCaption = value;
    this.dirty = true;
  }

  private showResult(seal: Seal) {
    this.show.celebrate();
    this.resultSeal = seal;
    this.page = 'result';
    this.hold = 5;
    this.dirty = true;
  }

  setCharge(value: number, cooldown: number) {
    if (value === this.charge && cooldown === this.cooldown) return;
    this.charge = value; this.cooldown = cooldown;
    this.dirty = true;
  }

  setMeters(ignition: number, balance: number, towerValue: number, wheelBalls: number, balanceBalls = 0) {
    if (ignition === this.ignition && balance === this.balance && towerValue === this.towerValue && wheelBalls === this.wheelBalls && balanceBalls === this.balanceBalls) return;
    this.balanceBalls = balanceBalls;
    this.ignition = ignition; this.balance = balance; this.towerValue = towerValue; this.wheelBalls = wheelBalls;
    this.dirty = true;
  }

  setMachine(phase: TowerPhase, reward: BallTowerReward | undefined, qualification: Qualification, stress: boolean, paused: boolean) {
    if (phase === this.towerPhase && reward === this.tower && qualification === this.qualification &&
      stress === this.stress && paused === this.paused) return;
    this.towerPhase = phase; this.tower = reward; this.qualification = qualification;
    this.stress = stress; this.paused = paused;
    this.dirty = true;
  }

  setPending(value: string) {
    if (this.pending === value) return;
    this.pending = value;
    this.dirty = true;
  }

  showSupply(reward: SupplyReward) {
    this.show.pulse = 1;
    this.supply.show(reward);
    this.dirty = true;
  }

  setEnergyResult(value: string) {
    if (!value) this.supply.clear();
    if (this.energy === value) return;
    this.energy = value;
    this.dirty = true;
  }

  setTowerCredit(amount: number, balance: number) {
    this.credit = `入账 +${amount} 球　余额 ${balance}`;
    this.creditTime = 6;
    this.dirty = true;
  }

  clearCredit() {
    this.credit = '';
    this.creditTime = 0;
    this.dirty = true;
  }

  tick(seconds: number) {
    const dt = Math.min(seconds, 0.1);
    if (this.drawHeld) {
      this.show.tick(dt, this.showMode(), this.reducedMotion.matches);
      return;
    }
    if (!this.showingTrial) this.frontDrop.tick(dt, this.reducedMotion.matches);
    const showingSupply = this.supply.visible;
    this.supply.tick(dt, this.reducedMotion.matches, this.idleChest, this.charge,
      this.page === 'dial' || this.page === 'challenge' || this.page === 'jp-result',
      this.page === 'dial' ? this.trip : undefined, this.tripAngle, this.locked, !!this.feed);
    const wasStory = this.story.panel.visible;
    this.story.tick(dt, this.reducedMotion.matches || this.show.lighting === 'steady',
      this.page, this.supply.visible, this.supply.dispensing);
    if (wasStory !== this.story.panel.visible || showingSupply !== this.supply.visible) this.dirty = true;
    if (this.hold > 0) {
      const feed = this.feed;
      this.hold = Math.max(0, this.hold - dt);
      if (feed !== this.feed) this.dirty = true;
      if (this.hold === 0) { this.page = 'idle'; this.dirty = true; }
    }
    if (this.creditTime > 0) {
      this.creditTime = Math.max(0, this.creditTime - dt);
      if (this.creditTime === 0) this.clearCredit();
    }
    this.show.tick(dt, this.showMode(), this.reducedMotion.matches);
    if (this.page === 'maze' || this.page === 'waterfall') this.water?.tick(dt, this.show.steady);
    this.animateGlass();
  }

  private get idleChest() {
    return this.page === 'idle' && !this.story.panel.visible && !this.stress && !this.tower && !this.credit && this.qualification === 'idle';
  }

  private showMode(): ShowMode {
    if (this.page === 'forge') return 'forge';
    if (this.page === 'waterfall') return this.fallsState?.goldSlot !== undefined ? 'locked' : this.goldPhase ? 'rim' : 'draw';
    if (this.page === 'maze') return this.mazeSlot === undefined ? 'draw' : 'locked';
    if (this.page === 'challenge') return this.jp;
    if (this.page === 'dial') {
      if (this.locked) return 'locked';
      return this.show.nearMouth ? 'rim' : 'draw';
    }
    if (this.page === 'jp-result' || this.page === 'result' || this.towerPhase === 'lifting') return 'reward';
    return 'idle';
  }

  private animateSparks(still: boolean) {
    const show = this.show;
    const flash = still ? 0 : Math.max(show.burst, show.pulse * 0.45);
    const grand = show.mode === 'grand';
    this.corona.visible = this.ring.visible && this.page !== 'fault';
    this.corona.material.color.copy(show.tint);
    this.corona.rotation.z = still ? 0 : show.sweep * 1.9;
    this.corona.material.opacity = (show.mode === 'idle' ? 0.67 : 0.97) + flash * 0.6;
    this.corona.scale.setScalar(1 - 0.12 * flash);
    this.sparks.visible = !still && (flash > 0 || grand || show.mode === 'ember' || show.mode === 'star');
    if (!this.sparks.visible) return;
    this.sparks.material.color.copy(show.tint);
    this.sparks.material.opacity = Math.min(1, flash + (grand ? 1 : this.page === 'challenge' ? 0.7 : 0));
    // Keep the centre clear for the winning amount and the pocket readout.
    for (let i = 0; i < this.sparks.count; i++) {
      const phase = (show.time * (0.34 + i % 5 * 0.08) + i * 0.618) % 1;
      const lane = 17 + (i * 37 % 94);
      const x = (i % 2 ? 1 : -1) * (W / 2 - lane + 7 * Math.sin(phase * turn + i));
      const y = (phase - 0.5) * (H - 42) * (show.mode === 'star' || grand ? -1 : 1);
      const size = (grand ? 4 : 2.5) * pixel * Math.sin(phase * Math.PI);
      this.pose.makeScale(size, size * (2 + i % 4), 1).setPosition(x * pixel, y * pixel, 0.024);
      this.sparks.setMatrixAt(i, this.pose);
    }
    this.sparks.instanceMatrix.needsUpdate = true;
  }

  private animateGlass() {
    if (this.showingTrial) return;
    const still = this.reducedMotion.matches;
    const t = still ? 0 : this.show.time;
    this.animateSparks(still);
    const settling = this.page === 'idle' && this.creditTime > 0;
    const age = settling ? 6 - this.creditTime : 5 - this.hold;
    const burst = settling || this.page === 'result' || this.page === 'jp-result';
    this.pointer.visible = this.dial!=='balance' && !this.trip && this.page === 'dial' && (!still || this.locked);
    this.ring.rotation.z = still ? 0 : -this.show.sweep * 0.85;
    this.seal.position.y = glyphY;
    if (!still && this.page === 'idle' && this.towerPhase === 'lifting') {
      this.seal.position.y -= 12 * pixel * (1 + Math.cos(t * 2));
    }
    const pulse = still ? 0 : burst ? 0.11 * Math.exp(-age * 1.4) : 0.025 * Math.sin(t * 1.4);
    this.seal.scale.setScalar(1 + pulse);
    this.motes.visible = !still && this.page !== 'dial' && this.ring.visible;
    if (!this.motes.visible) return;
    for (let i = 0; i < this.motes.count; i++) {
      const a = i * turn / this.motes.count + t * 0.24;
      const r = burst ? 76 + 65 * ((age * 0.7 + i / 8) % 1) : 88 + 16 * Math.sin(i * 2.3);
      let x = r * Math.cos(a);
      let y = r * Math.sin(a);
      if (settling) {
        // Gold spills out from the lower edge of the tipping stamp.
        const fall = (age * 0.75 + i / 8) % 1;
        x = (i - 3.5) * (5 + fall * 24);
        y = -12 + 48 * fall - 134 * fall * fall;
      } else if (this.page === 'result' && this.resultSeal === 'flame') {
        // Lit embers rise through the alidade. Cooling sends the flecks down.
        const drift = (age * 0.54 + i / 8) % 1;
        x = (i - 3.5) * 13 + 8 * Math.sin(a + drift * 4);
        y = drift * 142 - 60;
      }
      const size = pixel * ((settling ? 3.4 : 1.8) + 1.2 * Math.sin(i * 1.2 + t));
      this.pose.makeScale(size, size, 1).setPosition(glyphX + pixel * x, glyphY + pixel * y, 0.022);
      this.motes.setMatrixAt(i, this.pose);
    }
    this.motes.instanceMatrix.needsUpdate = true;
  }

  renderIfDirty() {
    if (!this.dirty && this.captionHidden === this.frontDrop.panel.visible && this.progressHidden === this.supply.dispensing) return;
    this.captionHidden = this.frontDrop.panel.visible;
    this.progressHidden = this.supply.dispensing;
    this.dirty = false;
    const ctx = this.ctx;
    ctx.drawImage(this.back, 0, 0);
    if (this.page !== 'maze' && this.page !== 'waterfall') this.water?.reset();
    if (this.maze) this.maze.group.visible = this.page === 'maze';
    if (this.waterfall) this.waterfall.group.visible = this.page === 'waterfall';
    this.notifications.visible = !this.showingTrial;
    const story = this.story.panel.visible;
    const feed = this.feed;
    this.frontDrop.layout(!!feed);
    const balancing=this.page==='dial' && this.dial==='balance';
    if(this.beam)this.beam.group.visible=balancing;
    if (feed) {
      const {x,y,r} = cameraWindow(feed, this.companionIndices.length + 1);
      this.live.picture.position.set((x-W/2)*pixel, (H/2-y)*pixel, 0.022);
      this.live.picture.scale.setScalar(r * pixel);
    }
    if (this.showingTrial) {
      this.ring.visible = this.seal.visible = this.wheel.visible = this.pointer.visible = false;
      this.motes.visible = this.sparks.visible = this.corona.visible = false;
      for (const lane of this.companions) lane.pointer.visible = lane.wheel.visible = false;
      if (this.page === 'forge') paintForge(ctx, this.forge!, this.pending, this.paused, story);
      else if (this.page === 'waterfall') paintWaterfall(ctx, this.fallsState!, this.goldPhase, this.pending, this.paused);
      else paintTide(ctx, this.mazeRound!, this.mazeSlot, this.pending, this.paused);
      if (feed) cameraBezel(ctx, feed, 1, this.paused);
      this.textMap.needsUpdate = true;
      return;
    }
    const challenge = this.page === 'challenge' || this.page === 'jp-result';
    let title = this.title;
    let status = this.status;
    let caption = dialNames[this.dial];
    let glyph: Seal = this.resultSeal;
    let note = this.credit || this.energy;
    if (this.page === 'idle') {
      caption = this.paused ? '机台暂停' : this.stress ? '主推台' : this.repairCaption || '主推台';
      title = '遗迹星仪'; status = '正面落球，有机会点亮星石。集齐八颗，开启秘藏'; glyph = 'core';
      if (this.credit) {
        title = '球塔入账'; status = '金球从正面落下'; glyph = 'tower';
      } else if (this.tower) {
        title = this.tower.kind === 'jackpot' ? '天梯球塔' : '普通球塔';
        status = phaseNames[this.towerPhase]; glyph = 'tower';
      } else if (this.qualification !== 'idle') {
        title = 'JPC 资格球'; status = this.qualification === 'queued' ? '星核舱待发' : '推出正面开启挑战';
      } else if (this.stress) {
        title = '同屏压测'; status = '推台运行监测';
      } else if (this.balanceBalls > 0 && this.balance < 3) {
        title = '配重天秤'; status = `再推落 ${3 - this.balance} 颗橙球，启动配重天秤`; glyph = 'balance';
      } else if (this.wheelBalls > 0) {
        title = '星图轮盘'; status = '紫球从星核舱入台，推落正面即可开盘';
      }
    } else if (challenge) {
      caption = this.page === 'jp-result' ? '星仪记录 · 落孔结果' : '遗迹星仪 · JP 挑战';
      glyph = this.jp;
    } else if (this.page === 'fault') {
      caption = '机台维护'; glyph = 'cool';
    } else {
      caption = (this.resultCaption || caption) + ' · 揭晓';
    }
    if (this.paused && this.page !== 'idle') caption += ' · 暂停';
    if (this.tower && !this.credit) note = `${towerLevels(this.tower)} 层圆柱塔 · 面值 ${this.tower.payout} 球`;
    const showStarPockets = challenge && this.jp === 'star';
    this.seal.visible = !story && !feed && !showStarPockets && !this.idleChest;
    this.ring.visible = !balancing && !story && (!feed || this.page === 'dial') && !this.multiDraw && !showStarPockets && !this.trip && !this.idleChest;
    this.wheel.visible = !balancing && this.page === 'dial' && !this.trip;
    if (this.activeSeal !== glyph) {
      this.activeSeal = glyph;
      selectSeal(this.seal.geometry, glyph);
    }
    const gold = '#ffdf99';
    const accent = glyph === 'flame' || glyph === 'ember' || glyph === 'tower' ? '#ffb477' : '#91dbc9';
    const multi = this.multiDraw;
    const lanes = this.companionIndices.length + 1;
    const triple = lanes === 3;
    const scale = triple ? 0.78 : multi ? 0.98 : 1.08;
    const y = multi ? 201 : 198;
    this.wheel.position.set(((triple ? 883 : multi ? 819 : 787) - W/2)*pixel, (H/2-y)*pixel, 0.02);
    this.wheel.scale.setScalar(scale);
    this.pointer.position.set(this.wheel.position.x, this.wheel.position.y + 151*pixel*scale, 0.028);
    for (const [i, lane] of this.companions.entries()) {
      lane.wheel.visible = lane.pointer.visible = multi && i < lanes - 1;
      if (!lane.wheel.visible) continue;
      const x = (triple ? 411 + 236 * i : 511) - W / 2;
      lane.wheel.position.set(x * pixel, this.wheel.position.y, 0.02);
      lane.wheel.scale.setScalar(scale);
      lane.pointer.position.set(x * pixel, this.pointer.position.y, 0.028);
    }
    if (feed) {
      cameraBezel(ctx, feed, lanes, this.paused);
      this.paintTransmission(ctx, feed, title, status, lanes);
    } else {
      if (!this.captionHidden) {
        ctx.fillStyle = accent;
        ctx.fillRect(42, 43, 22, 4);
        ctx.font = `bold 24px ${sans}`;
        ctx.fillText(caption, 77, 54);
      }
      if (!story && !this.supply.visible) {
        ctx.fillStyle = '#fff0ce'; ctx.font = `bold 68px ${serif}`;
        ctx.fillText(title, 39, 150, 558);
        ctx.font = `500 36px ${sans}`; ctx.fillStyle = '#f6e8ce';
        fitLines(ctx, status, 43, 217, 546, 44);
      }
      if (challenge) {
        if (this.jp === 'star') this.paintStarPockets(ctx);
        ctx.fillStyle = accent; ctx.font = `bold 26px ${sans}`;
        ctx.fillText(this.landingSummary(), 43, 312, 545);
      }
      if (!story && note && (!this.supply.visible || note !== this.energy)) {
        ctx.fillStyle = this.credit ? gold : '#c5d7d6'; ctx.font = `24px ${sans}`;
        ctx.fillText(note, 43, 357, 545);
      }
    }
    if (feed && (story || this.supply.visible)) {
      this.textMap.needsUpdate = true;
      this.animateGlass();
      return;
    }
    this.meter(42, 207, '蓄能', this.charge, MINI_DRAW_CHARGE, '#91dbc9');
    this.meter(282, 173, '点火', this.ignition, 3, '#ffba77');
    this.meter(489, 173, '配重', this.balance, 3, '#e2ad8b');
    this.meter(701, 277, '普通塔值', this.towerValue, 150, '#f0cf8c', true);
    ctx.font = `bold 23px ${sans}`;
    ctx.fillStyle = accent;
    ctx.fillText(this.cooldown ? `间隔 ${this.cooldown}s` : '待处理', 42, 508);
    ctx.font = `24px ${sans}`; ctx.fillStyle = '#deeaeb';
    const entries = this.pending ? this.pending.split(' · ') : ['暂无'];
    const split = entries.length > 4 ? Math.ceil(entries.length / 2) : entries.length;
    ctx.fillText(entries.slice(0, split).join(' · '), 152, 508, 513);
    if (split < entries.length) ctx.fillText(entries.slice(split).join(' · '), 152, 541, 513);
    if (!this.progressHidden) {
      ctx.font = `bold 24px ${sans}`;
      if (this.balanceBalls || this.balance || (this.page === 'dial' && this.dial === 'balance')) {
        ctx.fillStyle = '#ffbb80';
        ctx.fillText('橙球 ×3 · 配重天秤', 706, 506);
        ctx.fillStyle = '#a6e8d8';
        ctx.fillText('星泉瀑布 · 潮汐迷宫', 706, 539);
      } else {
        ctx.fillStyle = '#9fd9ff';
        ctx.fillText('蓝球 · 遗迹远征', 706, 506);
        ctx.fillStyle = '#debbff';
        ctx.fillText('紫球 · 星盘点火', 706, 539);
      }
    }
    this.textMap.needsUpdate = true;
    this.animateGlass();
  }

  private landingSummary() {
    const stage = this.jp === 'ember' ? `火印 ${this.progress}/3` : `塔内 ${this.progress}/${STAR_TOWER_RELEASE_BALLS} 球`;
    const award = this.gained === undefined ? '' : this.gained ? ` · +${this.gained} 球` : ' · 收塔';
    return this.pocket === undefined ? stage : `${stage}　落入 ${this.pocket + 1} 号孔${award}`;
  }

  private paintTransmission(c: CanvasRenderingContext2D, feed: Feed, title: string, status: string, lanes: number) {
    const challenge = feed === 'ember' || feed === 'star';
    const label = challenge ? '轮盘实况' : feed === 'rail' ? '双轨接球' : '星仪观测 · 入孔停盘';
    c.save();
    if (!this.captionHidden) {
      c.fillStyle = '#78f5db';
      c.font = `bold 26px ${sans}`;
      c.beginPath(); c.arc(49,34,7,0,Math.PI*2); c.fill();
      c.fillText(this.paused ? '机台暂停' : label, 68, 43);
    }
    if (challenge && this.credit) {
      c.fillStyle = '#ffdd92'; c.font = `bold 25px ${sans}`;
      c.fillText(this.credit, 597, 48, 379);
    }
    if (challenge) {
      c.fillStyle = '#ffdf99'; c.font = `bold 50px ${serif}`;
      c.fillText(title, 385, 118, 580);
      c.font = `bold 30px ${sans}`; c.fillStyle = '#eef6eb';
      c.fillText(status, 385, 168, 580);
      if (feed === 'star') {
        c.fillStyle = '#81eaf5';
        c.font = `bold 26px ${sans}`;
        c.fillText(this.landingSummary(), 385, 216, 571);
        c.fillStyle = '#a7d6d8';
        c.font = `bold 21px ${sans}`;
        c.fillText('各孔下次奖励', 385, 251);
        c.font = `bold 24px ${sans}`;
        this.starPockets.forEach((amount,i) => {
          const x = 385 + Math.floor(i/3)*146, y = 286 + i%3*36;
          c.fillStyle = i === this.lastStarPocket ? '#ffe99e' : amount ? '#bce4f9' : '#ffac6f';
          c.fillText(String(i + 1), x, y, 34);
          c.fillText(amount ? '+' + amount : '收塔', x + 42, y, 88);
        });
      } else {
        c.font = `bold 28px ${sans}`;
        c.fillText(this.landingSummary(), 385, 349, 570);
        for (let i=0;i<3;i++) {
          c.fillStyle = i < this.progress ? '#ffb447' : '#375365';
          c.fillRect(385 + i*185,235,160,8);
          c.fillStyle = i < this.progress ? '#ffe4a6' : '#bcd4db';
          c.fillText('第 ' + (i+1) + ' 段', 412 + i*185, 287);
        }
      }
    } else if(this.dial==='balance'){
      c.font='bold 30px system-ui';c.fillStyle='#ffe9ae';
      c.fillText('配重天秤',365,164,150);
      c.font='bold 23px system-ui';
      c.fillText(this.locked?'已经锁定':'穿孔定格',365,211,150);
      c.fillText(BALANCE_DRAW_OPTIONS[this.sectorIndex??3]!.label,365,253,152);
    } else if (lanes === 1) {
      c.textAlign = 'center'; c.fillStyle = '#ffe1a5';
      c.font = `bold 42px ${serif}`; c.fillText(title, 466, 134, 205);
      c.fillStyle = '#ecfbff'; c.font = `bold 28px ${sans}`;
      if (this.trip) {
        const { bank, multiplier, round, game } = this.trip;
        const total = this.locked ? expeditionSample(this.trip, this.tripAngle).total : bank * multiplier;
        c.fillText('第 ' + round + ' / 3 轮',466,193);
        c.fillText('累计 ' + total + ' 球',466,237,199);
        c.fillStyle = '#82f0db'; c.font = `bold 24px ${sans}`;
        c.fillText(this.locked ? status : round === 3 ? '金线 ' + GOLD_AWARD[game] + ' 球' :
          game === 'bridge' ? '箭头续抽' : '绿弧续抽',466,303,207);
      } else {
        c.fillText(this.locked ? '已锁定' : status,466,212,204);
        c.font = `bold 25px ${sans}`; c.fillStyle = '#87e9df';
        c.fillText(this.locked ? '双轨接球' : '穿孔停盘',466,270);
      }
    } else {
      c.font = `bold 27px ${sans}`; c.fillStyle = '#ffdf99';
      if (this.dial==='mini') {
        c.textAlign='center';
        this.faces.forEach((f,i)=>{
          const wheel=i===this.faces.length-1?this.wheel:this.companions[i]!.wheel;
          c.fillText(PURPLE_NAMES[f]!,W/2+wheel.position.x/pixel,48,184);
        });
      } else c.fillText(title,600,48,372);
    }
    if (!challenge && !this.trip && this.sectorIndex !== undefined) {
      c.font = `bold 30px ${sans}`;
      c.fillStyle = this.locked ? '#ffe19b' : '#e6fffd';
      c.textAlign = 'center';
      [this.sectorIndex, ...this.companionIndices].forEach((index,i) => {
        const x = W/2 + (i === 0 ? this.wheel : this.companions[i-1]!.wheel).position.x / pixel;
        const options=this.dial==='mini'?dialSectors.mini[this.miniBand][this.faceAt(i)]!:dialSectors[this.dial];
        c.fillText(options[index]!.label,x,365,209);
      });
    }
    c.restore();
  }

  private paintStarPockets(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#152732';
    ctx.fillRect(609, 62, 360, 266);
    ctx.font = `bold 23px ${sans}`;
    ctx.fillStyle = '#e8d29d';
    ctx.fillText('各孔下次奖励', 625, 91);
    for (const [i, amount] of this.starPockets.entries()) {
      const x = 625 + Math.floor(i / 6) * 173;
      const y = 123 + (i % 6) * 36;
      const hit = i === this.lastStarPocket;
      if (hit) { ctx.fillStyle = '#36575a'; ctx.fillRect(x - 5, y - 24, 161, 32); }
      ctx.fillStyle = hit ? '#ffe29c' : '#bacdcc';
      ctx.fillText(`${i + 1}号`, x, y);
      ctx.fillStyle = amount ? '#b3ead8' : '#f0bc90';
      ctx.fillText(amount ? `+${amount}` : '收塔', x + 59, y, 98);
    }
  }

  private meter(x: number, w: number, label: string, value: number, max: number, color: string, continuous = false) {
    const ctx = this.ctx;
    ctx.font = `bold 26px ${sans}`; ctx.fillStyle = '#f3e8ce';
    ctx.fillText(label, x, 423);
    ctx.textAlign = 'right'; ctx.fillStyle = color;
    ctx.fillText(`${value}/${max}`, x + w, 423);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#344752'; ctx.fillRect(x, 439, w, 9);
    ctx.fillStyle = color; ctx.fillRect(x, 439, w * Math.min(value / max, 1), 9);
    if (!continuous) {
      ctx.fillStyle = '#0d1c29';
      for (let i = 1; i < max; i++) ctx.fillRect(x + i * w / max - 2, 439, 4, 9);
    }
  }

  dispose() {
    for (const { wheel } of this.companions) (wheel.material as THREE.Material).dispose();
    this.story.dispose();
    this.live.dispose();
    this.frontDrop.dispose();
    this.beam?.dispose();
    this.forgeView?.dispose();
    this.water?.dispose();
    this.maze?.dispose();
    this.waterfall?.dispose();
    this.coronaMap.dispose();
    this.supply.dispose();
    for (const wedge of this.wedges.values()) wedge.dispose();
    this.textMap.dispose();
    this.atlas.dispose();
    for (const dial of Object.values(this.dials.mini).flat()) dial.dispose();
    this.dials.jp.dispose();
    this.dials.balance.dispose();
  }
}
