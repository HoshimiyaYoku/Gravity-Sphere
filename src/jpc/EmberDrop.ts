import { CHASE, type EmberChase } from './EmberChase';
import RAPIER from '@dimforge/rapier3d-compat';
import { SeededRandom } from '../core/SeededRandom';

export const EMBER = {
  step:1/120, slots:12, pitch:Math.PI/6, radius:0.132, throat:1.57,
  back:2.14, cross:1.91, tip:0.256, pin:0.098, arm:0.39, hub:0.102,
};
const CHASE_LAYOUT={...EMBER,...CHASE};
export const studs = [[-0.92,0.5],[0.92,0.5],[-1, -0.28],[1,-0.28],
  [-0.47,-0.97],[0.47,-0.97],[0,0.96]] as const;
// Keep more than one ball diameter clear of the adjacent upper studs, including contact skin.
export const bumpers=[[-0.36,0.70],[0.36,0.70],[-1.20,0.14],[1.20,0.14]] as const;
const spin=(a:number)=>({x:0,y:0,z:Math.sin(a/2),w:Math.cos(a/2)});

/** A captive ball between two panes. Only the outer basket rotates with its numbers. */
export class EmberDrop {
  private readonly world=new RAPIER.World({x:0,y:-3.45,z:0});
  private readonly rotor:RAPIER.RigidBody;
  private readonly crossbar:RAPIER.RigidBody;
  private readonly ball:RAPIER.RigidBody;
  private readonly initialSpeed:number;
  private readonly turn:number;
  private readonly armSpeed:number;
  private steps=0;
  private landed=false;
  readonly brakeStart:number;
  readonly brakeEnd:number;
  angle:number;
  armAngle:number;
  speed:number;
  bounces=0;

  constructor(seed:number, readonly chase?:EmberChase) {
    const rng=new SeededRandom(seed);
    const d=this.chase?CHASE_LAYOUT:EMBER;
    this.angle=rng.range(0,Math.PI*2);
    this.armAngle=rng.range(0,Math.PI);
    if (chase?.pose) {
      this.angle=chase.pose.angle;
      this.armAngle=chase.pose.armAngle;
    }
    this.turn=rng.next()<0.5?-1:1;
    this.speed=this.initialSpeed=rng.range(1.24,2.05);
    this.armSpeed=rng.range(2.4,4.3);
    this.brakeStart=rng.range(13,21);
    this.brakeEnd=this.brakeStart+5;
    const world=this.world;
    world.timestep=d.step;
    world.maxCcdSubsteps=3;
    const moving=(a:number)=>world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setRotation(spin(a)));
    this.rotor=moving(this.angle);
    this.crossbar=moving(this.armAngle);
    const pin=(x:number,y:number,r:number,body?:RAPIER.RigidBody,bounce=0.84)=>
      world.createCollider(RAPIER.ColliderDesc.ball(r).setTranslation(x,y,0)
        .setFriction(0.08).setRestitution(bounce),body);
    for (const [x,y] of studs) pin(x,y,d.pin);
    if(chase) for(const [x,y] of bumpers) pin(x,y,0.067,undefined,0.99);
    for (const side of [-1,1]) pin(side*d.arm,0,d.hub,this.crossbar);
    world.createCollider(RAPIER.ColliderDesc.cuboid(d.arm,0.062,0.16)
      .setRestitution(0.78).setFriction(0.08),this.crossbar);
    for (let i=0;i<d.slots;i++) {
      const edge=(i+0.5)*d.pitch;
      const x=Math.cos(edge), y=Math.sin(edge);
      const mid=(d.throat+d.back)/2;
      pin(d.throat*x,d.throat*y,d.tip,this.rotor,0.78);
      world.createCollider(RAPIER.ColliderDesc.cuboid((d.back-d.throat)/2,0.037,0.18)
        .setRotation(spin(edge)).setTranslation(mid*x,mid*y,0).setRestitution(0.38),this.rotor);
      const a=i*d.pitch;
      world.createCollider(RAPIER.ColliderDesc.cuboid(0.05,this.chase?0.30:0.60,0.18)
        .setRotation(spin(a)).setTranslation(d.back*Math.cos(a),d.back*Math.sin(a),0),this.rotor);
    }
    const dir=rng.next()<0.5?-1:1;
    this.ball=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(dir*0.44,1.02,0).setLinvel(-dir*rng.range(0.5,2.1),rng.range(-1.3,0.48),0)
      .enabledTranslations(true,true,false).enabledRotations(false,false,true)
      .setLinearDamping(0.21).setAngularDamping(0.18).setCcdEnabled(true).setCanSleep(false));
    world.createCollider(RAPIER.ColliderDesc.ball(d.radius).setFriction(0.12).setRestitution(chase?0.908:0.79),this.ball);
  }
  get seconds() { return this.steps*EMBER.step; }
  get ballPosition() { return this.ball.translation(); }
  get braking() { return this.seconds>=this.brakeStart; }

  step():number|undefined {
    if (this.landed) return;
    const d=this.chase?CHASE_LAYOUT:EMBER;
    this.steps++;
    const phase=Math.max(0,Math.min(1,(this.seconds-this.brakeStart)/(this.brakeEnd-this.brakeStart)));
    const ease=phase*phase*(3-2*phase);
    this.speed=this.initialSpeed*(1-ease)+(this.chase?0.16:0.36)*ease;
    this.angle+=this.turn*d.step*this.speed;
    this.armAngle-=this.turn*d.step*this.armSpeed*(1-0.9*ease);
    this.rotor.setNextKinematicRotation(spin(this.angle));
    this.crossbar.setNextKinematicRotation(spin(this.armAngle));
    const v=this.ball.linvel();
    this.world.step();
    const next=this.ball.linvel();
    if (Math.hypot(next.x-v.x,next.y-v.y)>0.8) this.bounces++;
    const p=this.ballPosition;
    if (Math.hypot(p.x,p.y)<d.cross) return;
    // A divider runs from the throat past this line. There is no timeout prize.
    const slot=Math.round((Math.atan2(p.y,p.x)-this.angle)/d.pitch);
    this.landed=true;
    if(this.chase) this.chase.pose={angle:this.angle,armAngle:this.armAngle};
    return ((slot%d.slots)+d.slots)%d.slots;
  }
  dispose() { this.world.free(); }
}
