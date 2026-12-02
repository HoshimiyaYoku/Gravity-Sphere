import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';

import { ObservatoryScreen } from './ObservatoryScreen';
import { StarTowerDraw } from './JpTypeDraw';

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
  vi.stubGlobal('document', { createElement() { return { getContext() { return Object.assign(ctx, { canvas: this }); } }; } });
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reducedMotion }) });
  const map = new THREE.CanvasTexture();
  const screen = new ObservatoryScreen({ mini: map, gate: map, balance: map, jp: map });
  labels.length = 0;
  return { screen, labels };
}

it('shows the captured sector in reduced motion and animates without uploading the readout every frame', () => {
  const { screen } = instrument(true);
  screen.setDial('balance');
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
  expect(wheel.rotation.z).toBe(2.78);
  expect(texture.version).toBe(version);
});

it('keeps the actual JP pocket visible when a tower settles and clears the temporary receipt', () => {
  const { screen, labels } = instrument();
  screen.setDisplay('星轨 JP', '收塔 · 价值 500 球');
  screen.setChallengeProgress('star', 500, 2, 0);
  screen.showJpResult();
  screen.setTowerCredit(150, 450, true);
  screen.renderIfDirty();
  expect(labels).toContain('塔内 500/3000 球　落入 3 号孔 · 收塔');
  expect(labels).toContain('入账 +150 球　余额 450');
  expect(labels).not.toContain('球塔入账');
  labels.length = 0;
  for (let i = 0; i < 51; i++) screen.tick(0.1);
  screen.renderIfDirty();
  expect(labels).toContain('球塔入账');
  expect(labels).toContain('塔体倾倒 · 金球散出');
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
  expect(labels).toContain('塔内 395/3000 球　落入 1 号孔 · +20 球');
  expect(labels).toContain('+70');
  expect(labels.filter(label => label === '收塔')).toHaveLength(2);
});
