import RAPIER from '@dimforge/rapier3d-compat';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { DeckPlay, STAMP_COST, STAMP_LIMIT, STAMP_AWARD, STAMP_X } from './DeckPlay';
import { RepairTrials } from './RepairTrials';
import { CUP } from './Spillway';
import { TableSimulation } from './TableSimulation';

const dt=EXPERIMENT_CONFIG.physics.fixedStepSeconds;
let sim:TableSimulation;
let deck:DeckPlay;
const step=(count=1)=>{for(let i=0;i<count;i++) sim.step(dt);};
beforeAll(async()=>{await RAPIER.init();});
beforeEach(()=>{
  sim=new TableSimulation(DEFAULT_TUNING,'sphere',false);
  deck=sim.deck=new DeckPlay(sim.world,{
    features:{spill:true,stamp:true,trials:true},
    trials:new RepairTrials({repair:0,restored:0},vi.fn()), notify:vi.fn(),
  });
});
afterEach(()=>sim.dispose());

function full() {
  for (let n=0;n<CUP.ready;n++) deck.left.sample(-CUP.x,CUP.y+0.15,CUP.z-0.4,true);
  deck.finishSample();
  deck.before(dt,sim.seconds,false);
}

it('waits for the first actual paid launch on the matching side even in a six-ball batch',()=>{
  sim.loadOpening({seed:1,targets:[],balls:Array.from({length:6},(_,i)=>({
    x:-CUP.x+(i%3-1)*0.31, z:0.47-Math.floor(i/3)*0.31,base:0.741,
  }))});
  sim.running=true;
  step(4);
  expect(deck.left.ready).toBe(true);
  sim.enqueue(6,'sphere','right');
  sim.enqueueRewardBalls(1);
  step();
  expect(deck.left.triggeredReleases).toBe(0);
  sim.enqueue(6,'sphere','left');
  step(17);
  expect(deck.left.triggeredReleases).toBe(1);
  step(100);
  expect(deck.progress).toBe(12);
  expect(deck.config.notify).toHaveBeenCalledTimes(1);
  expect(deck.left.triggeredReleases).toBe(1);
});

it('opens on timeout or an approaching special, folds during payout and clears the disabled collider',()=>{
  full();
  for(let i=1;i<=Math.ceil(CUP.hold/dt);i++) deck.before(dt,i*dt,false);
  expect(deck.left.timedReleases).toBe(1);
  deck.right.sample(CUP.x,CUP.y+0.4,CUP.z-0.7,false);
  deck.finishSample();
  step();
  expect(deck.right.openingNow).toBe(true);
  sim.launchJackpot({id:'ember',amount:1200});
  step(90);
  expect(deck.left.angle).toBeGreaterThan(1.2);
  expect(deck.right.angle).toBeGreaterThan(1.2);
  expect(deck.progress).toBe(0);
  deck.config.features.spill=false;
  step();
  expect(deck.left.visible || deck.right.visible).toBe(false);
});

function stampPlayerBall() {
  sim.running=true;
  step(140);
  sim.enqueue(1,'sphere');
  step();
  for(let i=1;i<STAMP_COST;i++) deck.paid('right',false,0);
  const piece=[...sim.pieces.values()][0]!;
  const at={x:-STAMP_X,y:0.88,z:0.85};
  deck.observe(piece,at);
  deck.observe(piece,at);
  expect(deck.zones.reduce((sum,n)=>sum+n)).toBe(1);
  expect(deck.marked).toBe(piece);
  expect(deck.nextSide).toBe('right');
  deck.paid('left',true,0);
  expect(deck.progress).toBe(0);
  piece.body.setLinvel({x:0,y:0,z:0},true);
  return piece;
}

it('settles one ordinary ball and queues exactly thirty upper supplies even if stamps are disabled in flight',()=>{
  const p=stampPlayerBall();
  deck.config.features.stamp=false;
  p.body.setTranslation({x:0,y:-1.29,z:6.65},true);
  step(2);
  expect([deck.hits,sim.ordinaryFront]).toEqual([1,1]);
  expect(deck.marked).toBeUndefined();
  expect(deck.takeAssist()).toBe(true);
  expect(deck.takeAssist()).toBe(false);
  step(480);
  expect(sim.totalSpawned).toBe(1+STAMP_AWARD);
  expect([...sim.pieces.values()].every(p=>!p.stampable)).toBe(true);
  expect(deck.progress).toBe(0);
});

it('keeps the final shot live, ignores waiting time and revokes only the extra prize on overrun',()=>{
  const piece=stampPlayerBall();
  for(let i=1;i<STAMP_LIMIT;i++) deck.paid('right',false,0);
  expect(deck.remaining).toBe(0);
  deck.before(dt,3000,true);
  expect(deck.marked).toBe(piece);
  deck.paid('left',true,0);
  expect(deck.expired).toBe(1);
  expect(deck.marked).toBeUndefined();
  expect(deck.leave(piece,'front')).toBe(0);
  expect(deck.takeAssist()).toBe(false);
  expect(deck.progress).toBe(1);
});

it('does not pay on side loss or allow a second stamp on the same crossing',()=>{
  const p=stampPlayerBall();
  p.body.setTranslation({x:-3,y:-1.29,z:5.1},true);
  step(4);
  expect([deck.misses,sim.ordinarySide,sim.rewardQueued]).toEqual([1,1,0]);
  expect(deck.marked).toBeUndefined();
});

it('keeps a ready stamp across a missed stroke, a rail reward and a JP intermission',()=>{
  sim.enqueueRewardBalls(1);
  step();
  for(let i=0;i<STAMP_COST+10;i++) deck.paid('left',false,0);
  const at={x:-STAMP_X,y:0.88,z:0.85};
  const reward=[...sim.pieces.values()][0]!;
  deck.observe(reward,at);
  const ordinary={...reward,crossed:false,stampable:true};
  deck.observe(ordinary,{...at,x:STAMP_X});
  deck.observe(ordinary,at);
  deck.before(dt,0,true);
  deck.observe({...ordinary,crossed:false},at);
  expect(deck.armed).toBe(true);
  expect(deck.progress).toBe(STAMP_COST);
  deck.before(dt,0,false);
  deck.observe({...ordinary,crossed:false},at);
  expect(deck.armed).toBe(true); // No stamp on the resting half-depth block.
  sim.running=true;
  step(140);
  deck.observe({...ordinary,crossed:false},at);
  expect(deck.armed).toBe(false);
});
