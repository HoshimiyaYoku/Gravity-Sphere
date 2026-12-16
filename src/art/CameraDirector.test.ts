import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { CameraDirector, shotPose, type Shot } from './CameraDirector';
import { MECHANISM_MOUNTS, SCREEN_MOUNT } from './ObservatoryCabinet';
import { SCREEN_HEIGHT, SCREEN_WIDTH } from '../draw/ObservatoryScreen';

it.each([0.52, 0.72, 1, 1.5, 2.3])('frames active mechanisms and landmarks at aspect %f', aspect => {
  const camera = new PerspectiveCamera(40, aspect, 0.45, 100);
  function frame(shot: Shot) {
    const p = shotPose(shot, aspect);
    camera.position.copy(p.eye);
    camera.lookAt(p.aim);
    camera.fov = p.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  function check(shot: Shot, x: number, y: number, z: number) {
    const v = new Vector3(x,y,z).project(camera);
    expect(Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z)), shot).toBeLessThan(1);
  }
  for (const shot of ['screen','play'] as const) {
    frame(shot);
    for (const s of [-1,1]) {
      const { y,z,scale } = SCREEN_MOUNT;
      check(shot, s*SCREEN_WIDTH*scale/2, y+SCREEN_HEIGHT*scale/2, z);
      check(shot, s*SCREEN_WIDTH*scale/2, y-SCREEN_HEIGHT*scale/2, z);
      if (shot === 'play') check(shot, s*2.4,0,6.24);
    }
  }
  for (const shot of ['forge','ember','star','ring'] as const) {
    const {x,y,z,scale} = MECHANISM_MOUNTS[shot];
    const radius = scale * ({ ring:1, forge:1.78, ember:2.66, star:2.66 })[shot];
    frame(shot);
    for (let i=0; i<32; i++) check(shot,x+radius*Math.sin(i),y+(shot === 'ring'?0.98:0),z+radius*Math.cos(i));
  }
});

it('respects manual shots, interrupts transitions continuously and supports reduced motion', () => {
  const camera = new PerspectiveCamera();
  const director = new CameraDirector(camera);
  director.follow('ring');
  director.tick(0.1, false);
  const mid = camera.position.clone();
  director.follow('forge');
  director.tick(0, false);
  expect(camera.position.distanceTo(mid)).toBeLessThan(1e-8);
  director.tick(0, true);
  expect(camera.position.distanceTo(shotPose('forge', 1).eye)).toBeLessThan(1e-8);
  director.select('play', director.target);
  director.follow('screen');
  for (let i=0; i<60; i++) director.tick(1/60,false);
  expect(director.current).toBe('play');
  director.orbit();
  camera.position.set(1,2,3);
  director.follow('ember');
  director.tick(1,true);
  expect(camera.position.toArray()).toEqual([1,2,3]);
  director.select('auto',director.target);
  director.resize(0.7);
  expect(director.current).toBe('ember');
});
