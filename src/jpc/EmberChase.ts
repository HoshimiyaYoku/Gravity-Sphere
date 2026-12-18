// All 24 prizes are visible before each launch. A lit slot stays lit across balls.
export const CHASE = { slots:24, pitch:Math.PI/12, throat:1.72, tip:0.078 };
const fires=[0,5,10,15,20];
const chain=[1,11,6,16];
const extensions=[3,18];

export class EmberChase {
  pose?:{angle:number;armAngle:number};
  balls=5;
  seals=0;
  bank=0;
  readonly spent=new Set<number>();
  constructor(readonly assist=false) {}
  get won(){ return this.seals===3; }
  get finished(){ return this.won || this.balls===0; }
  get boost(){ return this.assist && this.seals===2; }
  prize(slot:number) {
    if(fires.includes(slot) || chain.slice(0,this.seals*2).includes(slot)) return '印';
    if(slot===21 && this.boost) return '助';
    if(extensions.includes(slot) && !this.spent.has(slot)) return '+1';
    return [4,9,14,19].includes(slot)?'200':'100';
  }
  land(slot:number) {
    if(this.finished || !Number.isInteger(slot) || slot<0 || slot>=CHASE.slots) throw Error('Invalid ember landing');
    const prize=this.prize(slot);
    this.balls--;
    if(prize==='印'||prize==='助') this.seals++;
    else if(prize==='+1'){ this.balls++; this.spent.add(slot); }
    else this.bank+=Number(prize);
    return prize;
  }
  get caption(){ return '火印 '+this.seals+'/3 · 剩 '+this.balls+' 球 · 已攒 '+this.bank; }
}
