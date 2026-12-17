import { PART_COST, REPAIR_PARTS } from '../core/BallAccount';
import type { FeedSide, Outlet } from './tableLayout';

const key = 'gravity-sphere.trials.v1';
const sideName = (side:FeedSide) => side==='left' ? '左' : '右';
const group = 3;
export type TrialEvent = 'complete' | 'practice';
export type RepairState = { repair:number; restored:number };

/** One optional observation at a time. Only the four permanent first clears are saved. */
export class RepairTrials {
  completed = 0;
  unlocked = 0;
  active = -1;
  practice = false;
  private source?: FeedSide;
  private left = 0;
  private right = 0;
  private crossings = 0;
  private catches = 0;
  private phase = 0;
  private pushing = false;
  private cycle = -1;
  private seenLeft = false;
  private seenRight = false;
  private firstCycle = -1;
  private enabled = true;

  constructor(private readonly account: RepairState, private readonly report:(event:TrialEvent,index:number)=>void, private storage?:Pick<Storage,'getItem'|'setItem'>) {
    try {
      const bits = Number(storage?.getItem(key));
      if (Number.isInteger(bits) && bits>=0 && bits<16) this.completed=bits;
    } catch { /* session only */ }
    this.refresh();
  }

  refresh() {
    this.unlocked=this.account.restored ? 4 : Math.floor(this.account.repair/PART_COST);
    if (!this.enabled || this.practice || this.active>=0 || this.completed===15 || !this.unlocked) return;
    this.choose(REPAIR_PARTS.findIndex((_,i)=>i<this.unlocked && !(this.completed & 1<<i)));
  }

  reset(enabled:boolean) {
    this.enabled=enabled;
    this.practice=false;
    this.choose(-1);
    this.refresh();
  }

  rehearse(index:number) {
    if (!this.enabled || !REPAIR_PARTS[index]) return;
    this.practice=true;
    this.choose(index);
  }

  private choose(index:number) {
    this.active=index;
    this.phase=this.catches=this.left=this.right=this.crossings=0;
    this.source=undefined;
    this.seenLeft=this.seenRight=false;
    this.firstCycle=-1;
  }

  private finish() {
    const index=this.active;
    if (!this.practice) {
      this.completed |= 1<<index;
      try { this.storage?.setItem(key,String(this.completed)); } catch { /* session only */ }
    }
    this.report(this.practice?'practice':'complete',index);
    this.practice=false;
    this.choose(-1);
    this.refresh();
  }

  step(cycle:number, pushing:boolean) {
    if (this.cycle!==cycle) {
      this.cycle=cycle;
      this.left=this.right=this.crossings=0;
    }
    if (this.active===1) {
      if (this.phase===1 && pushing && !this.pushing) this.phase=2;
      if (this.phase===2 && !pushing) this.phase=this.catches=this.crossings=0;
    }
    this.pushing=pushing;
  }

  cross(side?:FeedSide) {
    if (this.active<0) return;
    this.crossings++;
    if (side==='left') this.left++;
    if (side==='right') this.right++;
    if (this.active===0 && this.source && side===this.source && this[side]>=group) {
      this.finish();
    } else if (this.active===1 && this.crossings>=group && this.phase===0) {
      this.phase=1;
    } else if (this.active===2) {
      if (side==='left') this.seenLeft=true;
      if (side==='right') this.seenRight=true;
    } else if (this.active===3 && side && !this.phase && this[side]===group) {
      if (this.source && this.source!==side && this.cycle===this.firstCycle+1) this.phase=1;
      else if (this.cycle!==this.firstCycle) {
        this.firstCycle=this.cycle;
        this.source=side;
      }
    }
  }

  settle(outlet:Outlet, special:boolean, x:number) {
    if (this.active===0 && !this.source && outlet!=='front' && !special) {
      this.source=outlet;
      this.left=this.right=0;
    } else if (outlet==='front') {
      if (this.active===1 && this.phase===2 && !special && ++this.catches>=group) this.finish();
      else if (this.active===2 && this.seenLeft && this.seenRight && special) this.finish();
      else if (this.active===3 && this.phase && !special && Math.abs(x)<=0.8) this.finish();
    }
  }

  get hint() {
    switch(this.active) {
      case 0: return this.source ? sideName(this.source)+'区同周期跨层 '+this[this.source]+'/3' : '等待普通球侧漏';
      case 1: return this.phase===2 ? '前推回收 '+this.catches+'/3' : this.phase ? '等待下层前推' : '同周期跨层 '+this.crossings+'/3';
      case 2: return this.seenLeft && this.seenRight ? '正面推出一颗特殊球' : '跨层 '+(this.seenLeft?'左✓':'左○')+' '+(this.seenRight?'右✓':'右○');
      case 3: return this.phase ? '正面中央回收一颗' : this.source && this.cycle-this.firstCycle<=1
        ? (this.cycle===this.firstCycle?'下周期':'本周期')+'换'+(this.source==='left'?'右':'左')+'区跨层 3 颗'
        : '同侧跨层 3 颗后换侧';
      default: return this.completed===15 ? '四件试运转完成' : '修好部件后开启试运转';
    }
  }
}
