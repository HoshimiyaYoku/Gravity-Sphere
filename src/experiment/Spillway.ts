import RAPIER from '@dimforge/rapier3d-compat';
import { EXPERIMENT_CONFIG } from '../config/experiment';
import type { FeedSide } from './tableLayout';

const {table} = EXPERIMENT_CONFIG;
export const CUP = {
  width:1.13, height:0.205, thickness:0.046,
  x:1.82, y:table.upper.topY-0.01, z:table.upper.frontZ+0.026,
  depth:0.68, ready:6, hold:table.cycleSeconds*2,
};
const turnTime = 0.36;
const remainOpen = 1.55;


/** A hinged lip. A full spillway can overflow towards the centre with no sealed pocket. */
export class Spillway {
  readonly x;
  private body?: RAPIER.RigidBody;
  private sampled = 0;
  private bypass = false;
  private age = 0;
  private dwell = 0;
  private opening = 0;
  private emptying = false;
  count = 0;
  ready = false;
  direct = false;
  triggeredReleases = 0;
  timedReleases = 0;
  lastRelease = -Infinity;

  constructor(private world:RAPIER.World, readonly side:FeedSide) {
    this.x = side==='left' ? -CUP.x : CUP.x;
  }

  get angle() { return this.opening * 1.32; }

  // The hinge slides into the apron so its tip never sweeps the bed below.
  pivot() {
    return {x:this.x, y:CUP.y-this.opening*0.078,
      z:CUP.z-CUP.height*Math.sin(this.angle)-0.046*this.opening};
  }
  get visible() { return !!this.body; }
  get openingNow() { return this.emptying || this.opening>0; }

  sample(x:number,y:number,z:number,ordinary:boolean) {
    if (Math.abs(x-this.x)>CUP.width/2+0.18 || y<CUP.y-0.03 || z>CUP.z+0.25) return;
    if (!ordinary) {
      if (z>CUP.z-0.95) this.bypass=true;
    } else if (z>CUP.z-CUP.depth && z<CUP.z && y<CUP.y+0.34 && Math.abs(x-this.x)<CUP.width/2) {
      this.sampled++;
    }
  }

  finishSample() {
    this.count = this.sampled;
    this.sampled=0;
    this.direct = this.bypass;
    this.bypass=false;
  }

  private open() {
    this.emptying=true;
    this.ready=false;
    this.age=0;
    this.dwell=remainOpen;
  }

  fire(now:number) {
    if (!this.ready) return false;
    this.open();
    this.triggeredReleases++;
    this.lastRelease=now;
    return true;
  }

  step(dt:number, now:number, enabled:boolean, bypass:boolean) {
    if (!this.body) {
      if (!enabled) return;
      this.opening=now>dt ? 1 : 0;
      const p=this.pivot();
      this.body=this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(p.x,p.y,p.z).setRotation(this.rotation()));
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(CUP.width/2,CUP.height/2,CUP.thickness/2)
        .setTranslation(0,CUP.height/2,0).setFriction(0.08)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min),this.body);
    }
    if (bypass || !enabled || this.direct) this.open();
    if (this.emptying) {
      if (this.opening===1) {
        if (!enabled) {
          this.world.removeRigidBody(this.body);
          this.body=undefined;
          return;
        }
        this.dwell-=dt;
        if (this.dwell<=0) this.emptying=false;
      }
    } else if (this.opening===0) {
      if (this.count===0) {
        this.age=0;
        this.ready=false;
      } else {
        if (this.count>=CUP.ready && !this.ready) {
          this.ready=true;
          this.age=0;
        }
        this.age+=dt;
        if (this.age >= (this.ready ? CUP.hold : CUP.hold*1.5)) {
          this.timedReleases++;
          this.lastRelease=now;
          this.open();
        }
      }
    }
    const next = Math.max(0,Math.min(1,this.opening+(this.emptying ? dt : -0.48*dt)/turnTime));
    if (next===this.opening) return;
    this.opening=next;
    this.body.setNextKinematicTranslation(this.pivot());
    this.body.setNextKinematicRotation(this.rotation());
  }

  private rotation() { return {x:Math.sin(this.angle/2),y:0,z:0,w:Math.cos(this.angle/2)}; }
}
