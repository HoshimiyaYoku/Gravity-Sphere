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
export const STAMP_AWARD = 30;
export const STAMP_LIMIT = 300;
export type DeckFeatures = { spill:boolean; stamp:boolean; trials:boolean };
export type DeckConfig = {
  features:DeckFeatures;
  trials:RepairTrials;
  notify:(kind:'left'|'right'|'ready'|'marked'|'delivered'|'missed'|'expired')=>void;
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
  expired=0;
  remaining=0;
  assist=false;
  takeAssist() {
    const earned=this.assist;
    this.assist=false;
    return earned;
  }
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
    // The last permitted launch can still deliver. The next launch expires the old seal.
    if (this.marked && this.remaining===0) {
      this.marked=undefined;
      this.expired++;
      notify('expired');
    }
    if (this.marked) this.remaining--;
    else if (features.stamp && !this.armed && ++this.progress===STAMP_COST) notify('ready');
    trials.refresh();
  }

  before(dt:number,now:number,held:boolean) {
    this.paused=held;
    if (!held && this.config.features.trials) this.config.trials.step(dt);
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
    if (this.config.features.stamp && this.armed && piece.stampable && (x<0?'left':'right')===this.nextSide &&
        Math.abs(Math.abs(x)-STAMP_X)<=STAMP_SPAN && this.receptive && z<=this.face && y>table.lower.topY) {
      this.marked=piece;
      this.remaining=STAMP_LIMIT;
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
      this.assist=true;
      this.config.notify('delivered');
      return STAMP_AWARD;
    }
    this.misses++;
    this.config.notify('missed');
    return 0;
  }
}
