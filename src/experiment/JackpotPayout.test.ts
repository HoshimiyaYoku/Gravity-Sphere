import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it } from 'vitest';
import { DEFAULT_TUNING } from '../config/experiment';
import { TableSimulation } from './TableSimulation';
import { JackpotPayout } from './JackpotPayout';

beforeAll(async () => { await RAPIER.init(); });
const dt = 1 / 60;

it('keeps a blocked dispenser open and never loses a partial wave', () => {
  const payout = new JackpotPayout({id:'forge',amount:113});
  for (let i=0;i<400;i++) payout.tick(dt,false,()=>false);
  expect(payout.sent).toBe(0);
  let released = 0;
  for (let i=0;i<1200;i++) payout.tick(dt,false,x=>{
    if (x<0) return false;
    released++;
    return true;
  });
  expect(released).toBe(113);
  expect(payout.complete).toBe(true);
});

it('holds player reservations and other rewards through the final chord', () => {
  const sim = new TableSimulation(DEFAULT_TUNING,'sphere',false);
  try {
    sim.enqueue(1,'sphere');
    sim.enqueueRewardBalls(3);
    sim.launchJackpot({id:'ember',amount:19});
    for(let i=0;i<158;i++) sim.step(dt);
    expect(sim.totalSpawned).toBe(0);
    expect(sim.rewardQueued).toBe(22);
    for(let i=0;i<40;i++) sim.step(dt);
    expect(sim.recovery.ember.pending).toBe(0);
    expect(sim.totalSpawned).toBe(19);
    expect(sim.payout?.sent).toBe(19);
    expect(sim.queued).toBe(4);
    for(let i=0;i<200;i++) sim.step(dt);
    expect(sim.payout).toBeUndefined();
    expect(sim.totalSpawned).toBe(23);
  } finally { sim.dispose(); }
});

it('waits for the real lift and does not create a second tower or credit it', () => {
  const sim = new TableSimulation(DEFAULT_TUNING,'sphere',false);
  try {
    sim.launchJackpot({id:'star',tower:{kind:'jackpot',shape:'cylinder',payout:3000}});
    for (let i=0;i<1000 && sim.payout;i++) {
      sim.step(dt);
      if (sim.towerPhase==='lifting') expect(sim.payout?.sent).toBe(0);
    }
    expect(sim.payout).toBeUndefined();
    expect(sim.recovery.star.awarded).toBe(3000);
    expect(sim.recovery.star.pending).toBe(0);
    expect(sim.towerCredits).toBe(0);
  } finally { sim.dispose(); }
});

it.each(['ember','forge'] as const)('delivers all 1200 %s balls with the production table and capacity', id => {
  const sim = new TableSimulation(DEFAULT_TUNING,'sphere',true);
  try {
    sim.launchJackpot({id,amount:1200});
    for (let i=0;i<7200 && sim.payout;i++) sim.step(dt);
    console.info(id,'payout',sim.seconds,sim.peakActive,sim.recovery[id]);
    expect(sim.payout).toBeUndefined();
    expect(sim.totalSpawned).toBe(1440);
    expect(sim.recovery[id].pending).toBe(0);
    expect(sim.recovery[id].escaped).toBe(0);
    expect(sim.recovery[id].released).toBe(1200);
    expect(sim.peakActive).toBeLessThanOrEqual(DEFAULT_TUNING.activeLimit);
  } finally { sim.dispose(); }
},90000);

it('can finish a JP above a blocked low debug limit, then restores the original setting', () => {
  const sim = new TableSimulation({...DEFAULT_TUNING,activeLimit:144},'sphere',true);
  try {
    sim.launchJackpot({id:'forge',amount:31});
    for(let i=0;i<300;i++) sim.step(dt);
    expect(sim.payout?.sent).toBe(0);
    for(let i=0;i<380;i++) sim.step(dt);
    expect(sim.payout).toBeUndefined();
    expect(sim.recovery.forge.released).toBe(31);
    expect(sim.recovery.ember.released).toBe(0);
    expect(sim.tuning.activeLimit).toBe(144);
    sim.enqueue(1,'sphere');
    sim.step(dt);
    expect(sim.queued).toBe(1);
  } finally { sim.dispose(); }
});

it('finishes separate curtains for back-to-back tower rewards', () => {
  const sim = new TableSimulation(DEFAULT_TUNING,'sphere',false);
  try {
    for(let i=0;i<2;i++) sim.launchJackpot({id:'star',tower:{kind:'jackpot',shape:'cylinder',payout:3000}});
    const first = sim.payout;
    for(let i=0;i<1200 && sim.payout===first;i++) sim.step(dt);
    expect(first?.complete).toBe(true);
    expect(sim.payout?.elapsed).toBe(0);
    for(let i=0;i<1800 && sim.payout;i++) sim.step(dt);
    expect(sim.payout).toBeUndefined();
    expect(sim.recovery.star.released).toBe(6000);
  } finally { sim.dispose(); }
});
