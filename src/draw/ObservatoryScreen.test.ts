import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';

import { ObservatoryScreen } from './ObservatoryScreen';
import { StarTowerDraw } from './JpTypeDraw';
import { beginTrip, CHEST_DURATION } from './Expedition';
import { atGate } from '../art/WaterShow';
import { beginTide, TIDE, type TideMaze } from './TideMaze';
import { beginWaterfall, type Waterfall } from './Waterfall';

afterEach(() => vi.unstubAllGlobals());

function instrument(reducedMotion = false) {
  const labels: string[] = [];
  const brush = {
    fillText: (value: string) => labels.push(value),
    measureText: (value: string) => ({ width: value.length * 20 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  const ctx = new Proxy(brush, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) });
  vi.stubGlobal('Image', class {});
  vi.stubGlobal('document', { createElement() { return { getContext() { return Object.assign(ctx, { canvas: this }); } }; } });
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reducedMotion }) });
  const map = new THREE.CanvasTexture();
  const faces=()=>Array.from({length:3},()=>new THREE.CanvasTexture());
  const mini = { base: faces(), low: faces(), high: faces() };
  const screen = new ObservatoryScreen({ mini, balance: map, jp: map });
  labels.length = 0;
  return { screen, labels, mini };
}

it('shows remaining orange balls and labels all six mechanism sectors', () => {
  const { screen, labels } = instrument(true);
  screen.setMeters(1, 2, 0, 0, 1);
  screen.renderIfDirty();
  expect(labels).toContain('再推落 1 颗橙球，启动配重天秤');
  screen.setDial('balance');
  const names = ['星泉瀑布', '潮汐迷宫', '60 球', '星泉瀑布', '潮汐迷宫', '塔 +100'];
  names.forEach((name, i) => {
    labels.length = 0;
    screen.setWheelAngle((i-2.5)*Math.PI/6, true);
    screen.renderIfDirty();
    expect(labels).toContain(name);
  });
  screen.dispose();
});

it('switches the same seven cells from base awards to multipliers and shows the complete payout', () => {
  const { screen, labels } = instrument(true);
  const board = {
    state: beginWaterfall(0), angles: [0, 0], seconds: 0, gold: false,
    position: () => undefined, landings: new Map(),
  } as unknown as Waterfall;
  screen.updateWaterfall(board);
  screen.renderIfDirty();
  expect(labels).toContain('+6');
  expect(labels).not.toContain('×10');
  const glass = screen.group.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  const version = glass.material.map!.version;
  board.seconds = 0.3;
  screen.updateWaterfall(board);
  screen.tick(1 / 60);
  screen.renderIfDirty();
  expect(glass.material.map!.version).toBe(version);
  labels.length = 0;
  Object.assign(board, { gold: true, state: { bonus: 2, blueSlots: [4, 3, 4, 1, 2] } });
  screen.updateWaterfall(board);
  screen.renderIfDirty();
  expect(labels).toContain('×10');
  expect(labels).toContain('金槽可得 400 球');
  expect(labels).not.toContain('+6');
  board.state = { ...board.state, goldSlot: 3 };
  screen.updateWaterfall(board);
  screen.renderIfDirty();
  expect(labels).toContain('20 × 10 × 2 = 400');
  screen.setDial('idle');
  screen.renderIfDirty();
  expect(screen.group.getObjectByName('星泉瀑布')!.visible).toBe(false);
  screen.dispose();
});

it('moves the maze ball independently of the readout and clears the board on a new draw', () => {
  const { screen, labels } = instrument();
  const state = beginTide(0.5);
  const board = { position: { x: 0, y: 6 }, angles: [0, 0, 0, 0, 0] } as TideMaze;
  screen.updateTide(state, board);
  screen.renderIfDirty();
  expect(labels).toContain('金槽续轮');
  expect(labels.some(text => text.includes('×2'))).toBe(false);
  const plate = screen.group.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  const version = plate.material.map!.version;
  const ball = screen.group.getObjectByName('潮汐抽选球')!;
  const y = ball.position.y;
  Object.assign(board, { position: { x: 2, y: 4 } });
  screen.updateTide(state, board);
  screen.tick(1 / 60);
  screen.renderIfDirty();
  expect(ball.position.y).toBeLessThan(y);
  expect(plate.material.map!.version).toBe(version);
  board.slot = 3;
  screen.updateTide(state, board);
  screen.renderIfDirty();
  expect(labels).toContain('水门开启');
  screen.setDial('mini');
  screen.renderIfDirty();
  expect(screen.group.getObjectByName('潮汐迷宫')!.visible).toBe(false);
  expect(screen.group.getObjectByName('单孔轮盘')!.visible).toBe(true);
  screen.dispose();
});

it('follows physical draw cues and lets a grand award decay back to the current JP board', () => {
  const { screen } = instrument();
  screen.setDial('mini');
  screen.tick(0.1);
  expect(screen.show.mode).toBe('draw');
  screen.show.nearMouth = true;
  screen.tick(0.1);
  expect(screen.show.mode).toBe('rim');
  screen.setWheelAngle(0.5, true);
  screen.tick(0.1);
  expect(screen.show.mode).toBe('locked');
  screen.setChallengeProgress('star', 200);
  screen.show.celebrate(true);
  screen.tick(0.1);
  expect(screen.show.mode).toBe('grand');
  for (let i = 0; i < 26; i++) screen.tick(0.1);
  expect(screen.show.mode).toBe('star');
  screen.setDial('idle');
  screen.tick(0.1);
  expect(screen.show.mode).toBe('idle');
});

it('shows the captured sector in reduced motion and animates without uploading the readout every frame', () => {
  const { screen } = instrument(true);
  screen.setDial('jp');
  screen.renderIfDirty();
  const pointer = screen.group.getObjectByName('停盘指针')!;
  const wheel = screen.group.getObjectByName('单孔轮盘')!;
  expect(wheel.visible).toBe(true);
  expect(pointer.visible).toBe(false);
  const glass = screen.group.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  const texture = glass.material.map!;
  const version = texture.version;
  screen.setWheelAngle(2.78, true);
  screen.tick(1 / 60);
  screen.renderIfDirty();
  expect(pointer.visible).toBe(true);
  expect(screen.group.getObjectByName('星仪光冠')!.rotation.z).toBe(0);
  expect(screen.group.getObjectByName('星屑光雨')!.visible).toBe(false);
  expect(wheel.rotation.z).toBe(2.78);
  expect(texture.version).toBe(version);
});

it('keeps the actual JP pocket visible when a tower settles and clears the temporary receipt', () => {
  const { screen, labels } = instrument();
  screen.setDisplay('星海天梯 JP', '收塔 · 价值 500 球');
  screen.setChallengeProgress('star', 500, 2, 0);
  screen.showJpResult();
  expect(screen.feed).toBe('star');
  screen.setTowerCredit(150, 450);
  screen.renderIfDirty();
  expect(labels).toContain('塔内 500/3000 球　落入 3 号孔 · 收塔');
  expect(labels).toContain('入账 +150 球　余额 450');
  expect(labels).not.toContain('球塔入账');
  labels.length = 0;
  for (let i = 0; i < 13; i++) screen.tick(0.1);
  expect(screen.feed).toBeUndefined();
  screen.renderIfDirty();
  expect(labels).toContain('塔内 500/3000 球　落入 3 号孔 · 收塔');
  for (let i = 0; i < 38; i++) screen.tick(0.1);
  screen.renderIfDirty();
  expect(labels).toContain('球塔入账');
  expect(labels).toContain('金球从正面落下');
  labels.length = 0;
  screen.clearCredit();
  screen.renderIfDirty();
  expect(labels).toContain('遗迹星仪');
  expect(labels).not.toContain('入账 +150 球　余额 450');
});

it('shows the paid amount separately from the upgraded pocket on the star readout', () => {
  const { screen, labels } = instrument();
  const draw = new StarTowerDraw();
  const { gained } = draw.land(0);
  screen.setStarPockets(draw.pockets, 0);
  screen.setChallengeProgress('star', draw.balls, 0, gained);
  screen.renderIfDirty();
  expect(labels).toContain('塔内 220/3000 球　落入 1 号孔 · +20 球');
  expect(labels).toContain('+45');
  expect(labels.filter(label => label === '收塔')).toHaveLength(2);
});

it('sounds each displayed sector transition once, including wraparound, leaving the captured angle intact', () => {
  const { screen } = instrument();
  const hit = vi.fn();
  screen.onSectorChange = hit;
  screen.setDial('mini');
  const step = Math.PI / 4;
  for (const index of [7.2, 7.4, 7.51, 0.3, 0.6]) screen.setWheelAngle(index * step, false);
  screen.setWheelAngle(0.61 * step, true);
  expect(hit).toHaveBeenCalledTimes(2);
  expect(screen.group.getObjectByName('单孔轮盘')!.rotation.z).toBe(0.61 * step);
  screen.setDial('idle');
  screen.setWheelAngle(0, false);
  screen.setDial('jp');
  screen.setWheelAngle(3, false);
  expect(hit).toHaveBeenCalledTimes(2);
});

it('queues front drops on the left across a dial transition and clears them on reset', () => {
  const { screen, labels } = instrument();
  screen.frontDrop.show('wheel', '星图轮盘 +1');
  screen.frontDrop.show('explore', '遗迹远征 +1');
  screen.setDial('mini');
  screen.setWheelAngle(1.75, false);
  screen.renderIfDirty();
  for (let i = 0; i < 4; i++) screen.tick(0.1);
  expect(screen.frontDrop.panel.position.x).toBeLessThan(0);
  expect(labels).toContain('转盘球推出');
  expect(labels).not.toContain('星仪观测 · 入孔停盘');
  expect(labels).not.toContain('探索球推出');
  for (let i = 0; i < 20; i++) screen.tick(0.1);
  expect(labels).toContain('探索球推出');
  expect(screen.group.getObjectByName('单孔轮盘')!.rotation.z).toBe(1.75);
  screen.frontDrop.clear();
  screen.renderIfDirty();
  expect(labels).toContain('星仪观测 · 入孔停盘');
  expect(screen.frontDrop.panel.visible).toBe(false);
});

it('presents consecutive full-charge supplies in order alongside the live dial', () => {
  vi.stubGlobal('Image', class { set src(_: string) {} });
  const { screen, labels } = instrument(true);
  screen.setDial('mini');
  screen.showSupply('wheel');
  for (const amount of ['explore', 'balance', 3, 6, 10, 20, 50] as const) screen.showSupply(amount);
  for (let i = 0; i < 8 * Math.ceil(CHEST_DURATION / 0.1); i++) screen.tick(0.1);
  screen.renderIfDirty();
  expect(labels.filter(label => ['紫色转盘球', '探索球', '配重球'].includes(label) || label.startsWith('补给球 ×'))).toEqual([
    '紫色转盘球', '探索球', '配重球', '补给球 × 3', '补给球 × 6', '补给球 × 10', '补给球 × 20', '补给球 × 50',
  ]);
  expect(labels).toContain('炉芯补给');
  expect(labels.filter(label => label.startsWith('WIN'))).toEqual(['WIN ×1', 'WIN ×1', 'WIN ×1', 'WIN 3', 'WIN 6', 'WIN 10', 'WIN 20', 'WIN 50']);
  expect(screen.revealingPrize).toBe(false);
  expect(screen.group.getObjectByName('单孔轮盘')!.visible).toBe(true);
});

it('retains the trip and charge feedback during a delivery, then clears the overlays on reset', () => {
  const { screen, labels } = instrument();
  screen.setDial(beginTrip('bridge', 0.5));
  screen.setWheelAngle(Math.PI / 2, true);
  screen.catchBall(4);
  screen.onRewardLaunch(1200, 91);
  screen.showSupply('wheel');
  screen.tick(0.05);
  screen.renderIfDirty();
  expect(screen.group.getObjectByName('遗迹星窗')!.visible).toBe(true);
  expect(screen.group.getObjectByName('单孔轮盘')!.visible).toBe(false);
  expect(labels).toContain('上轨发放  91 / 1200');
  expect(labels).toContain('40');
  expect(labels).not.toContain('蓝球 · 遗迹远征');
  expect(labels).toContain('累计 40 球');
  expect(labels).not.toContain('×2');
  expect(labels).not.toContain('穿孔锁定桥墩。命中箭头可续抽');
  screen.setEnergyResult('');
  screen.renderIfDirty();
  expect(labels).toContain('蓝球 · 遗迹远征');
  for (const name of ['炉芯星火', '秘藏揭晓', '上轨派彩']) expect(screen.group.getObjectByName(name)!.visible).toBe(false);
});

it('shows ×2 from the first launch, even in reduced motion, and clears it on the next ordinary trip', () => {
  const { screen, labels } = instrument(true);
  screen.setDial(beginTrip('resonance', 0));
  screen.tick(0.05);
  screen.renderIfDirty();
  expect(labels).toContain('×2');
  expect(labels).toContain('？');
  screen.setDial({ ...beginTrip('resonance', 0), round: 3, bank: 100 });
  screen.setWheelAngle(0, true);
  screen.tick(0.05);
  screen.renderIfDirty();
  expect(labels).toContain('金线');
  expect(labels).toContain('累计 600 球');
  screen.showTripResult('resonance', 600);
  expect(labels).toContain('双星共鸣 ×2');
  expect(labels).toContain('WIN 600');
  for (let i = 0; i < 55; i++) screen.tick(0.1);
  labels.length = 0;
  screen.setDial(beginTrip('bridge', 0.5));
  screen.tick(0.05);
  screen.renderIfDirty();
  expect(labels).toContain('累计 0 球');
  expect(labels.join('')).not.toMatch(/×2|翻倍/);
});

it('shows each independent purple angle and clears companions before JP', () => {
  const { screen, labels } = instrument();
  screen.setDial('mini','base',[0,1,2]);
  screen.setWheelAngle(0, true, [Math.PI, Math.PI / 2]);
  screen.renderIfDirty();
  expect(labels).toEqual(expect.arrayContaining(['点火 +1', '点火 +2', '探索球']));
  const lane = screen.group.getObjectByName('共振盘2')!;
  expect(lane.visible).toBe(true);
  expect(lane.rotation.z).toBe(Math.PI);
  screen.setDial('jp');
  screen.renderIfDirty();
  expect(lane.visible).toBe(false);
});

it('switches the face, two companion maps and labels together, without carrying them into a trip', () => {
  const { screen, labels, mini } = instrument();
  const step = Math.PI / 4;
  for (const band of ['high', 'low', 'base'] as const) {
    labels.length = 0;
    screen.setDial('mini', band, [0,1,2]);
    screen.setWheelAngle(step, true, [step, step * 3]);
    screen.renderIfDirty();
    for (const [i,name] of ['共振盘2', '共振盘3','单孔轮盘'].entries()) {
      const mesh = screen.group.getObjectByName(name) as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
      expect(mesh.material.map).toBe(mini[band][i]);
    }
    expect(labels.filter(label => label === (band === 'high' ? '点火 +1' : '20 球'))).toHaveLength(3);
  }
  labels.length = 0;
  screen.setDial(beginTrip('resonance', 0.8, 'high'));
  screen.setWheelAngle(0, true);
  screen.renderIfDirty();
  expect(labels).not.toContain('点火 +1');
  screen.dispose();
});

it('uses the live gate distance, freezes the crest under lift and hides it after payout', () => {
  expect(atGate({x:0,y:6},TIDE)).toBe(0);
  expect(atGate({x:0.07,y:0.74},TIDE)).toBe(1);
  expect(atGate({x:3,y:0.75},TIDE)).toBe(0);
  expect(atGate(undefined,TIDE)).toBe(0);
  const { screen } = instrument();
  const board = { position:{ x:0.07,y:0.74 }, angles:[0,0,0,0,0], seconds:5 } as TideMaze;
  const state = beginTide(1);
  screen.updateTide(state,board);
  for (let i=0; i<13; i++) screen.tick(0.1);
  const group = screen.group.getObjectByName('水道光纹')!;
  const drops = group.children[0] as THREE.InstancedMesh;
  expect(drops.count).toBe(22);
  screen.drawHeld = true;
  const light = drops.instanceMatrix.version;
  screen.tick(0.1);
  expect(drops.instanceMatrix.version).toBe(light);
  screen.drawHeld = false;
  board.slot = 3;
  screen.updateTide(state,board);
  screen.tick(0.1);
  expect(drops.count).toBe(20);
  screen.show.lighting = 'steady';
  screen.tick(0.1);
  expect(drops.count).toBe(0);
  screen.showTrialResult('潮汐迷宫',25);
  screen.renderIfDirty();
  expect(group.visible).toBe(false);
  screen.dispose();
});

it('preserves the aspect of the front drop notice during animation with a camera inset',()=>{
  const {screen}=instrument();
  const banner=screen.frontDrop;
  banner.show('wheel','星图轮盘 +1');
  for(const inset of [true,false,true]){
    banner.layout(inset);
    banner.tick(0.064,false);
    expect(banner.panel.visible).toBe(true);
    expect(banner.panel.scale.x).toBe(banner.panel.scale.y);
  }
  screen.dispose();
});
