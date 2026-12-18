import { PART_COST, REPAIR_PARTS } from '../core/BallAccount';
import type { Outlet } from './tableLayout';

const key = 'gravity-sphere.targets.v2';
const laneNames = ['左','中','右'];
export const TARGETS = [
  '左、右出口各收 1 颗普通球，顺序不限。',
  '3 秒内从正面收 5 颗普通球，第一颗开始计时。',
  '从正面推出任意一颗彩球或金色资格球。',
  '依次从左、中、右出口收普通球，其他位置不会清空进度。',
] as const;
export type TrialEvent = 'complete' | 'practice';
export type RepairState = { repair:number; restored:number };

/** Lamps align with three equal sections of the unmodified payout edge. */
export class RepairTrials {
  completed=0;
  unlocked=0;
  active=-1;
  practice=false;
  private lamps=0;
  private hits=0;
  private remaining=0;
  private enabled=true;
  private intermission=0;

  constructor(private readonly account:RepairState, private readonly report:(event:TrialEvent,index:number)=>void,
    private storage?:Pick<Storage,'getItem'|'setItem'>) {
    try {
      const bits=Number(storage?.getItem(key));
      if (Number.isInteger(bits) && bits>=0 && bits<16) this.completed=bits;
    } catch { /* Session only. */ }
    this.refresh();
  }

  refresh() {
    this.unlocked=this.account.restored ? 4 : Math.floor(this.account.repair/PART_COST);
    if (this.intermission>0 || !this.enabled || this.practice || this.active>=0 || this.completed===15 || !this.unlocked) return;
    this.choose(REPAIR_PARTS.findIndex((_,i)=>i<this.unlocked && !(this.completed & 1<<i)));
  }
  reset(enabled:boolean) {
    this.enabled=enabled;
    this.intermission=0;
    this.practice=false;
    this.choose(-1);
    this.refresh();
  }
  rehearse(index:number) {
    if (!this.enabled || !REPAIR_PARTS[index]) return;
    this.intermission=0;
    this.practice=true;
    this.choose(index);
  }
  private choose(index:number) {
    this.active=index;
    this.lamps=this.hits=this.remaining=0;
  }
  private finish() {
    const index=this.active;
    if (!this.practice) {
      this.completed |= 1<<index;
      try { this.storage?.setItem(key,String(this.completed)); } catch { /* Session only. */ }
    }
    this.report(this.practice?'practice':'complete',index);
    // A wave already falling into the tray must not finish the next mission too.
    this.intermission=4;
    this.practice=false;
    this.choose(-1);
    this.refresh();
  }

  step(dt:number) {
    if (this.intermission>0) {
      this.intermission=Math.max(0,this.intermission-dt);
      if (!this.intermission) this.refresh();
    }
    if (this.remaining>0) {
      this.remaining=Math.max(0,this.remaining-dt);
      if (this.remaining<1e-8) this.remaining=this.hits=0;
    }
  }

  lane(i:number) {
    if (this.active===0) return i===1?'off':this.lamps & 1<<i?'done':'target';
    if (this.active===3) return i===this.hits?'target':i<this.hits?'done':'off';
    return this.active>=0?'target':'off';
  }

  settle(outlet:Outlet, special:boolean, x:number) {
    if (outlet!=='front' || this.active<0) return;
    if (this.active===2) {
      if (special) this.finish();
      return;
    }
    if (special) return;
    const i=x< -0.8 ? 0 : x>0.8 ? 2 : 1;
    if (this.active===0) {
      this.lamps |= 1<<i;
      if ((this.lamps & 5)===5) this.finish();
    } else if (this.active===1) {
      if (!this.hits) this.remaining=3;
      if (++this.hits===5) this.finish();
    } else if (this.active===3 && i===this.hits && ++this.hits===3) this.finish();
  }

  get hint() {
    switch(this.active) {
      case 0: return '正面接球 '+(this.lamps&1?'左✓':'左○')+' '+(this.lamps&4?'右✓':'右○');
      case 1: return '正面连收 '+this.hits+'/5 · '+(Math.ceil(this.remaining*10)/10 || 3)+'秒';
      case 2: return '推出一颗彩球';
      case 3: return '接球顺序 · '+laneNames[this.hits]+' '+this.hits+'/3';
      default: return this.intermission>0?'任务完成 · 灯组复位中':this.completed===15?'四件试运转完成':'修好部件后开启任务，也可以先练习';
    }
  }
}
