import { beforeAll, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { CHASE, EmberChase } from './EmberChase';
import { EMBER, EmberDrop } from './EmberDrop';

beforeAll(async()=>{await RAPIER.init();});

it.each([false,true])('keeps all three seal positions fixed even with assist %s',assist=>{
  const c=new EmberChase(assist);
  const targets=()=>Array.from({length:CHASE.slots},(_,i)=>i).filter(i=>c.prize(i)==='印');
  expect(targets()).toEqual([0,10,20]);
  c.land(0);
  expect(targets()).toEqual([0,10,20]);
  expect(c.land(1)).toBe('100');
  c.land(10);
  expect(targets()).toEqual([0,10,20]);
  expect(c.balls).toBe(assist?3:2);
  expect(c.land(21)).toBe('100');
  expect(c.won).toBe(false);
  c.land(20);
  expect(c.balls).toBe(assist?1:0);
  expect(c.won).toBe(true);
  expect(()=>c.land(1)).toThrow();
});

it('passes the former upper stud trap without a forced result',()=>{
  const chase=new EmberChase(true);
  for(const seed of [3601641187,1961109652,320578117,2975013878]){
    const drop=new EmberDrop(seed,chase);
    try {
      let slot;
      while(slot===undefined&&drop.seconds<60) slot=drop.step();
      expect(slot).toBeDefined();
      chase.land(slot!);
    }finally{drop.dispose();}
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
    const d=new EmberDrop(seed,c);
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
