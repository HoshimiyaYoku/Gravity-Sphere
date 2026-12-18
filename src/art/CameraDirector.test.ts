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
  frame('descent');
  check('descent',0,10.29,-4.8);
  check('descent',0,3.16,-3.46);
  frame('aqueduct');
  for(const dx of [-1.74,1.74])for(const dy of [-1.25,1.25])
    check('aqueduct',4.54+dx,2.04+dy,1.54);
  for (const shot of ['forge','ember','star','ring'] as const) {
    const {x,y,z,scale} = shot==='ring'?MECHANISM_MOUNTS.ring:{x:0,y:3.3,z:-21,scale:shot==='forge'?3.5:2.45};
    const radius = scale * ({ ring:1, forge:1.78, ember:2.66, star:2.66 })[shot];
    frame(shot);
    for (let i=0; i<32; i++) check(shot,x+radius*Math.sin(i),y+(shot === 'ring'?0.98:shot==='ember'?radius*Math.cos(i):0),z+(shot==='ember'?0:radius*Math.cos(i)));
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

it('holds the draw for the lift and the return, releasing it on manual takeover', () => {
  const camera = new PerspectiveCamera();
  const director = new CameraDirector(camera);
  director.follow('forge');
  expect(director.coverLift(7.34, 'forge')).toBe(true);
  director.tick(1, true);
  expect(director.current).toBe('tower');
  expect(director.coverLift(0, 'forge')).toBe(true);
  director.tick(0.1, false);
  expect(director.coverLift(0, 'forge')).toBe(true);
  director.tick(1, true);
  expect(director.coverLift(0, 'forge')).toBe(false);
  expect(director.current).toBe('forge');
  director.coverLift(1, 'screen');
  director.orbit();
  expect(director.coverLift(1, 'screen')).toBe(false);
  director.select('play', director.target);
  expect(director.coverLift(1, 'screen')).toBe(false);
  expect(director.current).toBe('play');
});

it.each([0.52, 0.74, 1.7])('keeps both ends of a rising tower in the frame at aspect %f', aspect => {
  for (const height of [0.952, 3.08, 7.336]) {
    const pose = shotPose('tower', aspect, height);
    const camera = new PerspectiveCamera(pose.fov,aspect,0.45,100);
    camera.position.copy(pose.eye);
    camera.lookAt(pose.aim);
    camera.updateMatrixWorld();
    for (const y of [0,height]) for (const x of [-0.64,0.64]) {
      const tip = new Vector3(x,y,1.34).project(camera);
      expect(Math.max(Math.abs(tip.x), Math.abs(tip.y))).toBeLessThan(0.94);
    }
  }
});

it('holds the first launch until the rear casting is visible and clears the bridge on return',()=>{
  const camera=new PerspectiveCamera();
  const director=new CameraDirector(camera);
  director.follow('screen');
  director.tick(0,true);
  director.follow('ember');
  expect(director.enteringHall).toBe(true);
  for(let i=0;i<110;i++){
    director.tick(1/60,false);
    if(camera.position.z<0 && camera.position.z> -22) expect(camera.position.x).toBeGreaterThan(10);
  }
  expect(director.enteringHall).toBe(false);
  expect(director.inHall).toBe(true);
  director.follow('play');
  expect(director.inHall).toBe(true);
  director.tick(0,true);
  expect(director.inHall).toBe(false);
});
