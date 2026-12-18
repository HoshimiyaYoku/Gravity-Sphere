import { beforeAll, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { CHASE, EmberChase } from './EmberChase';
import { EMBER, EmberDrop } from './EmberDrop';

beforeAll(async()=>{await RAPIER.init();});

it('adds two adjacent targets with each seal and reserves the assist for pursuit',()=>{
  for (const assist of [true,false]) {
    const c=new EmberChase(assist);
    const targets=()=>Array.from({length:24},(_,i)=>c.prize(i)).filter(p=>p==='印'||p==='助').length;
    expect(targets()).toBe(5);
    expect(c.prize(1)).toBe('100');
    c.land(0);
    expect(targets()).toBe(7);
    c.land(1);
    expect(targets()).toBe(assist?10:9);
    expect(c.land(21)).toBe(assist?'助':'100');
    expect(c.won).toBe(assist);
    if (!assist) c.land(16);
    expect(c.finished).toBe(true);
    expect(()=>c.land(1)).toThrow();
  }
});

it('uses each extension at most once and banks every non-winning ball',()=>{
  const c=new EmberChase();
  for(const slot of [3,3,18,18,4,9,19]) c.land(slot);
  expect([c.finished,c.won,c.bank,c.balls]).toEqual([true,false,800,0]);
});

it('starts each ball at the last physical angle and only registers the pocket actually crossed',()=>{
  const c=new EmberChase();
  for(let seed=0;!c.finished;seed++){
    const d=new EmberDrop(seed,false,c);
    try{
      if(c.pose) expect(d.angle).toBe(c.pose.angle);
      let index;
      while(d.seconds<60 && index===undefined) index=d.step();
      const {x,y}=d.ballPosition;
      expect(Math.hypot(x,y)).toBeGreaterThanOrEqual(EMBER.cross);
      const offset=Math.atan2(y,x)-d.angle-index!*CHASE.pitch;
      expect(Math.abs(Math.atan2(Math.sin(offset),Math.cos(offset)))).toBeLessThan(CHASE.pitch/2);
      c.land(index!);
      expect(d.step()).toBeUndefined();
    } finally {d.dispose();}
  }
});
