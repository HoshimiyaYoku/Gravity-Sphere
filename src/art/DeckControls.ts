import { REPAIR_PARTS } from '../core/BallAccount';
import { type DeckConfig, type DeckPlay, STAMP_COST } from '../experiment/DeckPlay';
import { RepairTrials, type RepairState } from '../experiment/RepairTrials';
import { CUP } from '../experiment/Spillway';
import { setReadout } from './PlayerConsole';

const key = 'gravity-sphere.deck.v1';
const steps = [
  '普通球侧漏后，同侧在一个推程周期内跨层 3 颗。',
  '一个周期跨层 3 颗，下一次下层前推时正面回收 3 颗普通球。',
  '左右各跨层至少 1 颗，再从正面推出一颗特殊球。',
  '连续两个周期换侧跨层各 3 颗，再从正面中央回收普通球。',
];
const messages = {
  ready:'印环已开启 · 等待普通球跨层', marked:'拓印完成 · 护送绿印球到正面',
  delivered:'拓印送达 · 上轨补 3 球', missed:'绿印球未从正面回收',
};
const node = (id:string) => document.getElementById(id)!;

export class DeckControls {
  readonly config:DeckConfig;
  readonly speed = node('auto-speed') as HTMLSelectElement;
  private notice = '';
  private until = 0;
  private disabled = false;
  private previousDeck?:DeckPlay;
  private readonly buttons:HTMLButtonElement[] = [];

  constructor(account:RepairState, storage:Storage|undefined, report:(message:string)=>void, enter:()=>void) {
    const say = (text:string) => {
      this.notice=text;
      this.until=performance.now()+3500;
      report(text);
    };
    const trials=new RepairTrials(account,(kind,i)=>{
      say(REPAIR_PARTS[i]+(kind==='practice'?' · 练习完成':' · 试运转首次完成'));
    },storage);
    const features={spill:true,stamp:true,trials:true};
    try {
      const saved=JSON.parse(storage?.getItem(key) ?? 'null');
      if (['1.2','2','3'].includes(saved?.speed)) this.speed.value=saved.speed;
      for (const k of ['spill','stamp','trials'] as const) features[k]=saved?.[k]!==false;
    } catch { /* Use the defaults when storage is unavailable. */ }
    const save=()=>{
      try { storage?.setItem(key,JSON.stringify({...features,speed:this.speed.value})); } catch { /* Session only. */ }
    };
    this.config={features,trials,notify:kind=>{
      if (kind!=='left' && kind!=='right') say(messages[kind]);
    }};
    this.speed.addEventListener('change',save);
    for (const name of ['spill','stamp','trials'] as const) {
      const control=node('deck-'+name) as HTMLInputElement;
      control.checked=features[name];
      control.addEventListener('change',()=>{
        features[name]=control.checked;
        if (name==='trials') trials.reset(control.checked);
        this.notice='';
        save();
      });
    }
    REPAIR_PARTS.forEach((part,i)=>{
      const row=document.createElement('div');
      const button=document.createElement('button');
      button.type='button';
      button.dataset.trial=String(i);
      button.textContent='练习'+part;
      button.addEventListener('click',()=>{
        if (!features.trials || this.disabled) return;
        enter();
        this.notice='';
        trials.rehearse(i);
        (node('drawer') as HTMLDialogElement).close();
      });
      const info=document.createElement('span');
      info.id='trial-step-'+i;
      row.append(button,info);
      node('trial-list').append(row);
      this.buttons.push(button);
    });
    node('trial-return').addEventListener('click',()=>trials.reset(features.trials));
  }

  update(deck:DeckPlay|undefined, hidden:boolean, blocked:boolean) {
    if (this.previousDeck!==deck) {
      this.notice='';
      this.previousDeck=deck;
    }
    const {features,trials}=this.config;
    this.disabled=!deck || blocked;
    const hint=node('deck-hint');
    const active=features.trials && trials.active>=0;
    const task=active ? (trials.practice?'练习 · ':'')+REPAIR_PARTS[trials.active]+' '+trials.hint : '';
    const side=deck?.nextSide==='left'?'左':'右';
    const stamp=deck?.marked?'◆ 绿印送往正面':!features.stamp || !deck?'':deck.armed ?
      side+(deck.receptive?'环可印':'环等前推') : '拓印 '+deck.progress+'/'+STAMP_COST;
    const notice=performance.now()<this.until?this.notice:'';
    const ready=features.spill && (deck?.left.ready || deck?.right.ready);
    const direction=deck && Math.abs(deck.lowerSpeed)>0.001 ? deck.lowerSpeed>0?'下层前推':'下层回程' : '下层停驻';
    const details=notice || task || (ready ? direction+' · 亮键放流':'');
    hint.hidden=hidden || !deck || !(details || stamp);
    setReadout('trial-current',details);
    setReadout('stamp-current',notice?'':stamp);
    setReadout('trial-tally',!features.trials?'已关闭':task || trials.hint);
    node('trial-return').hidden=!trials.practice;
    this.buttons.forEach((button,i)=>{
      button.disabled=this.disabled || !features.trials;
      const status=trials.completed & (1<<i) ? '已完成' : trials.unlocked>i ? '已解锁' : '待修复';
      setReadout('trial-step-'+i, status+' · '+steps[i]);
    });
    for (const key of ['left','right'] as const) {
      const gate=deck?.[key];
      const show=gate && features.spill;
      node('spawn-'+key).classList.toggle('full',!!show && gate.ready);
      setReadout('cup-'+key,!show?'':blocked || gate.direct?'直通':gate.ready?'投球放流':
        gate.openingNow?'放流中':'蓄流 '+Math.min(CUP.ready,gate.count)+'/'+CUP.ready);
    }
    setReadout('deck-crossings',deck?'本周期跨层　左 '+deck.zones[0]+'　中 '+deck.zones[1]+'　右 '+deck.zones[2]+
      '　上周期 '+deck.previous.join(' / '):'压测期间暂停双层玩法');
    setReadout('spill-tally',deck?'投球放流　左 '+deck.left.triggeredReleases+'　右 '+deck.right.triggeredReleases+
      '　超时自开 '+(deck.left.timedReleases+deck.right.timedReleases):'');
    setReadout('stamp-tally',deck?(stamp || '已关闭')+'　送达 '+deck.hits+'　失去 '+deck.misses:'');
  }
}
