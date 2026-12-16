import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { cameraWindow, DrawCamera } from './DrawCamera';

it('isolates the real mechanism and restores the renderer after a live shot', () => {
  const feed = new DrawCamera();
  const scene = new THREE.Scene();
  const sources = { ring: new THREE.Group(), ember: new THREE.Group(), star: new THREE.Group(), forge: new THREE.Group() };
  const ball = new THREE.Mesh();
  sources.ring.add(ball);
  scene.add(feed.picture, ...Object.values(sources));
  const light = new THREE.HemisphereLight();
  feed.connect(sources, [light]);
  const prior = new THREE.WebGLRenderTarget();
  const setRenderTarget = vi.fn();
  const render = vi.fn((_scene, lens: THREE.Camera) => {
    expect(lens.layers.test(ball.layers)).toBe(true);
    expect(lens.layers.test(light.layers)).toBe(true);
    expect(lens.layers.test(feed.picture.layers)).toBe(false);
    expect(lens.layers.test(sources.ember.layers)).toBe(false);
  });
  const renderer = { setRenderTarget, getRenderTarget: () => prior, render } as unknown as THREE.WebGLRenderer;
  const frame = (time: number, source?: 'ring' | 'rail', paused = false, visible = true) =>
    feed.render(renderer, scene, time, source, 'low', paused, visible, ball.position);
  frame(0);
  frame(5, 'ring', false, false);
  expect(render).not.toHaveBeenCalled();
  frame(10, 'ring');
  frame(20, 'ring');
  frame(110, 'ring', true);
  expect(render).toHaveBeenCalledTimes(1);
  expect(setRenderTarget.mock.calls[0]![0].width).toBe(192);
  expect(setRenderTarget).toHaveBeenLastCalledWith(prior);
  frame(111, 'rail');
  expect(render).toHaveBeenCalledTimes(2);
  expect(new THREE.Camera().layers.test(ball.layers)).toBe(true);
  frame(125);
  expect(feed.picture.visible).toBe(false);
  feed.dispose();
});

it('keeps the lens clear of the draw lanes and the physical readout', () => {
  for (const lane of [1,2,3]) {
    const { x,y,r } = cameraWindow('ring',lane);
    expect(x+r+15).toBeLessThan(lane === 3 ? 300 : 370);
    expect(y+r+15).toBeLessThan(385);
  }
});
