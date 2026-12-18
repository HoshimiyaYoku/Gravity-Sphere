import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { STAR_POCKET_AWARDS } from '../draw/JpTypeDraw';
import { JackpotWheelView } from './JackpotWheelView';

afterEach(() => vi.unstubAllGlobals());

it('paints upgraded ball counts on the existing dial and fills fractional preview layers', () => {
  const labels: string[] = [];
  const brush = { fillText: (label: string) => labels.push(label) };
  const context = new Proxy(brush, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
  const view = new JackpotWheelView('star', new THREE.Texture());
  expect(labels).toEqual(STAR_POCKET_AWARDS.map(award => award ? '+' + award : '收塔'));
  const awards: number[] = [...STAR_POCKET_AWARDS];
  labels.length = 0;
  view.setPocketAwards(awards);
  expect(labels).toHaveLength(0);
  awards[0] = 170;
  view.setPocketAwards(awards);
  expect(labels).toHaveLength(12);
  expect(labels[0]).toBe('+170');
  expect(labels[2]).toBe('收塔');
  labels.length = 0;
  view.setLayers(3.25);
  const preview = view.group.children.find(child => child instanceof THREE.InstancedMesh) as THREE.InstancedMesh;
  expect(preview.count).toBe(4);
  const last = new THREE.Matrix4();
  preview.getMatrixAt(3, last);
  expect(last.elements[5]).toBeCloseTo(0.25);
  view.setLayers(24);
  expect(preview.count).toBe(24);
  preview.getMatrixAt(3, last);
  expect(last.elements[5]).toBeCloseTo(1);
  expect(labels).toHaveLength(0);
  view.dispose();
});

it('shows open arcs at the live lip only for a nearby ball with animated lighting', async () => {
  const { approachLight, lightLip } = await import('../art/ApproachLight');
  const arcs = approachLight(0xffcc56);
  lightLip(arcs,1.1,0.2,0.21,0.4,1,false);
  expect(arcs.visible).toBe(false);
  lightLip(arcs,1.1,0.2,0.21,0.1,1,false);
  expect(arcs.visible).toBe(true);
  expect(arcs.position.toArray()).toEqual([1.1,0.028,0.2]);
  lightLip(arcs,1.1,0.2,0.21,0.1,1,true);
  expect(arcs.visible).toBe(false);
});
