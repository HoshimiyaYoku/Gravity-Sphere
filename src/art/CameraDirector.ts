import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { MECHANISM_MOUNTS, SCREEN_MOUNT } from './ObservatoryCabinet';

export type Shot = 'cabinet' | 'play' | 'screen' | 'gallery' | 'sky' | 'ring' | 'ember' | 'star' | 'forge' | 'tower';
export type CameraMode = 'auto' | 'play' | 'screen' | 'gallery' | 'sky' | 'cabinet';
export const cameraModes: CameraMode[] = ['auto', 'play', 'screen', 'gallery', 'sky', 'cabinet'];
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
    return makePose(new Vector3(0.48, 5.2, -2.22), new Vector3(1.96, 2.28, -5.72), fit(23, 0.436));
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
  const { x, y, z } = MECHANISM_MOUNTS[shot];
  const aim = new Vector3(x, y, z);
  if (shot === 'ring') {
    aim.y += 0.62;
    return makePose(new Vector3(x, y + 3.87, z + 2.52), aim, fit(38, 0.33));
  }
  if (shot === 'forge') {
    aim.y += 0.19;
    return makePose(new Vector3(x, y + 5.28, z + 1.55), aim, fit(40, 0.332));
  }
  // Offset the rear close-up to clear the end of the right feed rail.
  const eye = shot === 'star' ? new Vector3(x + 1.12, y + 5.7, z + 1.2) : new Vector3(x, y + 5.62, z + 0.96);
  return makePose(eye, aim, fit(39, 0.35));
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
    this.elapsed = 0;
    this.shot = shot;
  }

  tick(dt: number, still: boolean) {
    if (this.free) return;
    this.elapsed = still ? this.duration : Math.min(this.duration, this.elapsed + Math.min(dt, 0.1));
    const t = this.duration ? MathUtils.smootherstep(this.elapsed, 0, this.duration) : 1;
    this.camera.position.lerpVectors(this.from.eye, this.to.eye, t);
    this.aim.lerpVectors(this.from.aim, this.to.aim, t);
    this.camera.lookAt(this.aim);
    this.camera.fov = MathUtils.lerp(this.from.fov, this.to.fov, t);
    this.camera.updateProjectionMatrix();
  }
}
