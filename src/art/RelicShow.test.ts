import { afterEach, expect, it, vi } from 'vitest';
import { RelicShow } from './RelicShow';

afterEach(() => vi.unstubAllGlobals());

function stage() {
  const labels: string[] = [];
  const brush = new Proxy({
    fillText: (value: string) => labels.push(value),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (object, key) => Reflect.get(object, key) ?? (() => {}) });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => brush }) });
  vi.stubGlobal('Image', class {});
  const scene = new RelicShow(1);
  const frame = (page = 'idle', still = false, receipt = false) => {
    labels.length = 0;
    scene.tick(0.1, still, page, receipt, false);
    return scene.panel.material.map!.version;
  };
  return { scene, frame, labels };
}

it('uploads animated repairs and replaces the final repair with the actual launch', () => {
  const { scene, frame, labels } = stage();
  scene.restore(3);
  scene.launch();
  frame('idle', false, true);
  expect(scene.panel.visible).toBe(false);
  const first = frame();
  expect(labels).toContain('日曜镜复原');
  expect(frame()).toBeGreaterThan(first);
  for (let i = 0; i < 27; i++) frame();
  expect(labels).toContain('金色资格球');
  scene.leaveRails();
  frame();
  expect(scene.panel.visible).toBe(false);
  scene.dispose();
});

it('prioritizes a JP opening, resumes repair and drops outdated launch notices', () => {
  const { scene, frame, labels } = stage();
  scene.restore(0);
  frame();
  scene.launch();
  scene.enter('forge');
  const version = frame('forge', true);
  expect(labels).toContain('星炉 JP');
  expect(frame('forge', true)).toBe(version);
  scene.leaveRails();
  frame('dial');
  expect(scene.panel.visible).toBe(false);
  frame();
  expect(labels).toContain('引水轮复原');
  for (let i = 0; i < 30; i++) frame();
  expect(scene.panel.visible).toBe(false);
  scene.dispose();
});
