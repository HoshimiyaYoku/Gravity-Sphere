import * as THREE from 'three';
import { expect, it } from 'vitest';
import { CabinetShow } from './CabinetShow';
import { PlayfieldLights } from './PlayfieldLights';
import { PUSHER_BOX } from '../experiment/tableLayout';

it('brightens on launch and on a win, then returns to the idle range', () => {
  const show = new CabinetShow();
  show.tick(0, 'idle', false);
  const idle = show.lightPower;
  show.pulse = 1;
  show.tick(0.02, 'idle', false);
  const launch = show.lightPower;
  expect(launch).toBeGreaterThan(idle);
  show.celebrate(true);
  const samples = Array.from({ length: 180 }, () => {
    show.tick(1 / 60, 'idle', false);
    return show.lightPower;
  });
  expect(Math.max(...samples)).toBeGreaterThan(launch * 2);
  expect(Math.min(...samples)).toBeGreaterThan(0);
  expect(show.mode).toBe('idle');
  expect(show.lightPower).toBeLessThan(launch);
});

it.each([['steady', false], ['vivid', true], ['soft', true]] as const)(
  'keeps %s lamps free of chase and pulses with reduced motion %s', (lighting, reduced) => {
    const show = new CabinetShow();
    show.lighting = lighting;
    show.tick(0.01, 'draw', reduced);
    const initial = show.lightPower;
    show.celebrate(true);
    show.pulse = 1;
    for (let i = 0; i < 35; i++) {
      show.tick(0.1, 'rim', reduced);
      expect(show.chase).toBe(0);
      expect(show.lightPower).toBe(initial);
    }
  });

it('shares the exact power, tint and moving blade positions across instanced strips and three standard shading', () => {
  const lights = new PlayfieldLights();
  const show = new CabinetShow();
  show.tick(0.03, 'ember', false);
  const fixed = lights.cabinet();
  const upper = lights.pusher(), lower = lights.pusher();
  expect(upper.material).toBe(fixed.material);
  expect(lower.count).toBe(upper.count);
  expect(fixed.count).toBeGreaterThan(15);
  const surface = lights.illuminate(new THREE.MeshStandardMaterial());
  const shader = { fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} } as Parameters<typeof surface.onBeforeCompile>[0];
  surface.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  expect(shader.fragmentShader).toContain('outgoingLight += gsLight');
  expect(shader.uniforms.gsLight).toBe(fixed.material.uniforms.gsLight);
  expect(shader.uniforms.gsFlow).toBe(upper.material.uniforms.gsFlow);
  const offset = PUSHER_BOX.size[2] / 2;
  for (const z of [-2, -1.75]) {
    lights.update(show, z, 1);
    expect(shader.uniforms.gsFlow!.value.toArray()).toEqual([show.sweep, show.chase, z + offset, 1 + offset]);
    expect(shader.uniforms.gsLight!.value.toArray()).toEqual([...show.tint.toArray(), show.lightPower]);
  }
});
