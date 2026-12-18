import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { MECHANISM_MOUNTS, SCREEN_MOUNT } from './ObservatoryCabinet';

export type Shot = 'cabinet' | 'play' | 'screen' | 'gallery' | 'sky' | 'ring' | 'descent' | 'aqueduct' | 'ember' | 'star' | 'forge' | 'tower';
export type CameraMode = 'auto' | 'play' | 'screen' | 'gallery' | 'sky' | 'cabinet';
export const cameraModes: CameraMode[] = ['auto', 'play', 'screen', 'gallery', 'sky', 'cabinet'];
export function hallShot(shot:Shot) { return shot==='star' || shot==='ember' || shot==='forge'; }
type Pose = { eye: Vector3; aim: Vector3; fov: number };
const makePose = (eye: Vector3, aim: Vector3, fov: number): Pose => ({ eye, aim, fov });

/** Physical coordinates. The camera never moves or scales a mechanism. */
export function shotPose(shot: Shot, aspect: number, height = 7.34): Pose {
  const a = Math.max(0.36, aspect);
  const fit = (vertical: number, horizontal: number) =>
    2 * MathUtils.radToDeg(Math.atan(Math.max(Math.tan(MathUtils.degToRad(vertical / 2)), horizontal / a)));
  if (shot === 'cabinet') {
    return makePose(new Vector3(3.55, 10.35, 32.04), new Vector3(0, 2.15, 1.8), fit(41, 0.35));
  }
  if (shot === 'play') {
    // Give the catch lip room below the ball bed. Only the side bays may crop on phones.
    return makePose(new Vector3(0, 9.72, 15.1), new Vector3(0, 3.26, 1.7), fit(54, 0.305));
  }
  if (shot === 'gallery') {
    return makePose(new Vector3(1.97, 2.72, -4.07), new Vector3(2.10, 2.31, -5.72), fit(41, 1.24));
  }
  if (shot === 'sky') {
    return makePose(new Vector3(0, 5.67, 0.5), new Vector3(0, 10.46, -4.76), fit(43, 0.79));
  }
  if (shot === 'screen') {
    const { y, z, rake } = SCREEN_MOUNT;
    const aim = new Vector3(0, y, z);
    const eye = new Vector3(0, -Math.sin(rake), Math.cos(rake)).multiplyScalar(10).add(aim);
    return makePose(eye, aim, fit(42, 0.656));
  }
  if (shot === 'tower') {
    const rise = MathUtils.clamp(height / 7.34, 0, 1);
    const aim = new Vector3(0, 0.41 + height * 0.45, 1.85);
    const eye = new Vector3(1.92 + rise * 1.8, 3.28 + rise * 2.4, 6.7 + rise * 4.7);
    return makePose(eye, aim, fit(36 + 17 * rise, 0.26 - rise * 0.105));
  }
  if(shot==='descent') return makePose(new Vector3(1.7,6.9,8.1),new Vector3(0,6,-4.05),fit(47,0.34));
  if(shot==='aqueduct') return makePose(new Vector3(4.25,3.05,7.6),new Vector3(4.54,2.04,1.35),fit(35,0.326));
  if (shot==='ember') return makePose(new Vector3(0,5.3,-44.6),new Vector3(0,4.56,-21),fit(39.8,0.332));
  if (shot==='star'||shot==='forge') {
    return makePose(new Vector3(0,26.4,-29.1),new Vector3(0,3.7,-20.12),fit(39.9,0.333));
  }
  const { x, y, z } = MECHANISM_MOUNTS[shot];
  const aim = new Vector3(x, y, z);
  aim.y += 0.62;
  return makePose(new Vector3(x, y + 3.87, z + 2.52), aim, fit(38, 0.33));
}

export class CameraDirector {
  private from: Pose;
  private to: Pose;
  private elapsed = 0;
  private duration = 0;
  private shot: Shot = 'play';
  private mode: CameraMode = 'auto';
  private live: Shot = 'play';
  private free = false;
  private towerHeight = 0;
  private returning = false;
  private flight=0;
  get inHall() { return hallShot(this.shot) || this.moving && this.flight<0; }
  get enteringHall() { return this.moving && (this.flight>0 || this.shot==='aqueduct') && !this.free; }
  private readonly aim = new Vector3();

  constructor(private readonly camera: PerspectiveCamera) {
    this.to = this.from = shotPose(this.shot, camera.aspect);
    this.tick(0, true);
  }

  get target() { return this.aim; }
  get orbiting() { return this.free; }
  get current() { return this.shot; }
  get moving() { return !this.free && this.elapsed < this.duration; }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    if (!this.free) {
      this.to = shotPose(this.shot, aspect, this.towerHeight);
      this.tick(0, true);
    } else this.camera.updateProjectionMatrix();
  }

  // Hold the draw through the return flight. Manual cameras always own the shot.
  coverLift(height: number, resume: Shot) {
    if (this.mode !== 'auto' || this.free) {
      this.returning = false;
      this.follow(resume);
      return false;
    }
    if (height) {
      this.returning = false;
      this.towerHeight = height;
      this.follow('tower');
      return true;
    }
    if (this.live === 'tower') {
      this.returning = true;
      this.follow(resume);
    }
    if (!this.moving) this.returning = false;
    return this.returning;
  }

  follow(shot: Shot) {
    if (shot === this.live) return;
    this.live = shot;
    if (this.mode === 'auto' && !this.free) this.move(shot);
  }

  // A drag takes ownership until the player selects a preset again.
  orbit() { this.free = true; }

  select(mode: CameraMode, lookAt: Vector3) {
    this.mode = mode;
    if (this.free) this.aim.copy(lookAt);
    this.free = false;
    this.move(mode === 'auto' ? this.live : mode);
  }

  private move(shot: Shot) {
    this.from = makePose(this.camera.position.clone(), this.aim.clone(), this.camera.fov);
    this.to = shotPose(shot, this.camera.aspect, this.towerHeight);
    this.duration = shot === 'tower' ? 0.51 : shot === 'play' || shot === 'cabinet' ? 0.83 : shot === 'screen' ? 0.49 : 0.72;
    const behind=this.from.eye.z< -11;
    this.flight=hallShot(shot) && !behind?1:!hallShot(shot) && behind?-1:0;
    if (this.flight) this.duration=this.flight>0?1.72:1.28;
    this.elapsed = 0;
    this.shot = shot;
  }

  tick(dt: number, still: boolean) {
    if (this.free) return;
    this.elapsed = still ? this.duration : Math.min(this.duration, this.elapsed + Math.min(dt, 0.1));
    const t = this.duration ? MathUtils.smootherstep(this.elapsed, 0, this.duration) : 1;
    this.camera.position.lerpVectors(this.from.eye, this.to.eye, t);
    this.aim.lerpVectors(this.from.aim, this.to.aim, t);
    // Dolly out of the cabinet before sweeping past the right pillar. Use the same arc in reverse.
    if (this.flight && t>0 && t<1) {
      const u=this.flight>0?t:1-t;
      const main=this.flight>0?this.from:this.to;
      const retreat=Math.min(1,u/0.15)*(1-u);
      this.camera.position.z+=Math.max(0,14-main.eye.z)*retreat;
      this.camera.position.y+=Math.max(0,8-main.eye.y)*retreat;
      const arc=Math.sin(Math.PI*u);
      this.camera.position.x+=29*arc;
      this.camera.position.z+=arc*(9-11*u);
      this.camera.position.y+=8*arc;
      this.aim.y+=arc*1.8;
    }
    this.camera.lookAt(this.aim);
    this.camera.fov = MathUtils.lerp(this.from.fov, this.to.fov, t);
    this.camera.updateProjectionMatrix();
  }
}
