import type RAPIER from '@dimforge/rapier3d-compat';
import { EXPERIMENT_CONFIG } from '../config/experiment';
import { Spillway } from './Spillway';
import { LOWER_STAGE, pusherStroke, PUSHER_BOX, type FeedSide, type Outlet } from './tableLayout';
import type { RepairTrials } from './RepairTrials';

const {table} = EXPERIMENT_CONFIG;
const {restZ,reachZ} = pusherStroke(LOWER_STAGE);
// In regular play the lower block travels only from rest to reach, never to its parked position.
const receivingFace = restZ + 0.30*(reachZ-restZ) + PUSHER_BOX.size[2]/2;
export const STAMP_COST = 48;
export const STAMP_X = 0.76;
export const STAMP_SPAN = 0.24;
export const STAMP_AWARD = 3;
export type DeckFeatures = { spill:boolean; stamp:boolean; trials:boolean };
export type DeckConfig = {
  features:DeckFeatures;
  trials:RepairTrials;
  notify:(kind:'left'|'right'|'ready'|'marked'|'delivered'|'missed')=>void;
};
export type DeckPiece = {
  number:number; body:RAPIER.RigidBody; stampable:boolean; crossed:boolean;
  shape:string; gold?:boolean;
};

export class DeckPlay {
  readonly left;
  readonly right;
  readonly zones = [0,0,0];
  readonly previous = [0,0,0];
  lowerSpeed=0;
  progress=0;
  nextSide:FeedSide='left';
  marked?:DeckPiece;
  hits=0;
  misses=0;
  private paused=false;
  private face=0;
  private cycle=-1;

  constructor(world:RAPIER.World, readonly config:DeckConfig) {
    this.left=new Spillway(world,'left');
    this.right=new Spillway(world,'right');
    config.trials.reset(config.features.trials);
  }

  get receptive() { return !this.paused && this.face>=receivingFace; }
  get armed() { return this.progress>=STAMP_COST && !this.marked; }

  paid(side:FeedSide,first:boolean,now:number) {
    const {features,trials,notify}=this.config;
    if (features.spill && first && this[side].fire(now)) notify(side);
    if (features.stamp && !this.marked && !this.armed && ++this.progress===STAMP_COST) notify('ready');
    trials.refresh();
  }

  before(dt:number,now:number,held:boolean) {
    this.paused=held;
    const enabled=this.config.features.spill;
    this.left.step(dt,now,enabled,held);
    this.right.step(dt,now,enabled,held);
  }

  motion(time:number,lower:RAPIER.RigidBody) {
    const cycle=Math.floor(time/table.cycleSeconds);
    if (cycle!==this.cycle) {
      this.cycle=cycle;
      this.zones.forEach((n,i)=>{ this.previous[i]=n; });
      this.zones.fill(0);
    }
    this.face=lower.translation().z+PUSHER_BOX.size[2]/2;
    this.lowerSpeed=lower.linvel().z;
    if (!this.paused && this.config.features.trials) this.config.trials.step(cycle,this.lowerSpeed>0.001);
  }

  observe(piece:DeckPiece,{x,y,z}:RAPIER.Vector) {
    if (z<table.upper.frontZ-1.1 || piece.gold) return;
    const ordinary=piece.shape==='sphere';
    if (z<table.upper.frontZ+0.29 && this.config.features.spill) {
      (x<0 ? this.left : this.right).sample(x,y,z,ordinary);
    }
    if (piece.crossed || z<table.upper.frontZ+0.15) return;
    piece.crossed=true;
    if (!ordinary) return;
    const side=x< -0.8 ? 'left' : x>0.8 ? 'right' : undefined;
    this.zones[side==='left'?0:side==='right'?2:1]!++;
    if (this.paused) return;
    if (this.config.features.trials) this.config.trials.cross(side);
    if (this.config.features.stamp && this.armed && piece.stampable && (x<0?'left':'right')===this.nextSide &&
        Math.abs(Math.abs(x)-STAMP_X)<=STAMP_SPAN && this.receptive && z<=this.face && y>table.lower.topY) {
      this.marked=piece;
      this.nextSide=this.nextSide==='left'?'right':'left';
      this.progress=0;
      this.config.notify('marked');
    }
  }

  finishSample() {
    this.left.finishSample();
    this.right.finishSample();
  }

  leave(piece:DeckPiece,outlet?:Outlet) {
    if (outlet && !piece.gold && !this.paused && this.config.features.trials) {
      this.config.trials.settle(outlet,piece.shape==='reward'||piece.shape==='qualification',piece.body.translation().x);
    }
    if (piece!==this.marked) return 0;
    this.marked=undefined;
    if (outlet==='front') {
      this.hits++;
      this.config.notify('delivered');
      return STAMP_AWARD;
    }
    this.misses++;
    this.config.notify('missed');
    return 0;
  }
}
