import { expect, it, vi } from 'vitest';
import { BallAccount, PART_COST, SHOTS_PER_POINT } from '../core/BallAccount';
import { RepairTrials } from './RepairTrials';

it('ignores free top-ups and queued shots until the last physical launch repairs the first part',()=>{
  const account=new BallAccount();
  const trials=new RepairTrials(account,vi.fn());
  account.record('topUps',300);
  const launches=PART_COST*SHOTS_PER_POINT;
  for (let i=0;i<launches;i++) {
    expect(account.reserve(1)).toBe(true);
    trials.refresh();
    expect(trials.active).toBe(-1);
    account.launch();
  }
  trials.refresh();
  expect(trials.active).toBe(0);
});

it('unlocks at actual repair milestones, stores only first clears and retains them through a core reset',()=>{
  const account={repair:PART_COST-1, restored:0};
  const report=vi.fn();
  let saved:string|null=null;
  const storage={getItem:()=>saved,setItem:(_:string,value:string)=>{ saved=value; }};
  const t=new RepairTrials(account,report,storage);
  expect(t.active).toBe(-1);
  account.repair++;
  t.refresh();
  expect(t.active).toBe(0);
  t.settle('left',false,-2);
  t.settle('front',true,-2);
  for(let i=0;i<3;i++) t.settle('front',false,1.6);
  expect(t.completed).toBe(0);
  expect(t.lane(0)).toBe('target');
  expect(t.lane(2)).toBe('done');
  for(let i=0;i<3;i++) t.settle('front',false,-1);
  expect(report).toHaveBeenCalledWith('complete',0);
  expect(saved).toBe('1');
  account.repair=0;
  account.restored=1;
  const resumed=new RepairTrials(account,report,storage);
  expect(resumed.active).toBe(1);
  expect(resumed.unlocked).toBe(4);
});

it('starts the three second combo on the first catch and resets on expiry',()=>{
  const t=new RepairTrials({repair:0,restored:0},vi.fn());
  t.rehearse(1);
  t.step(66);
  const catchBall=()=>t.settle('front',false,0);
  for(let i=0;i<4;i++) catchBall();
  t.settle('front',true,0);
  t.settle('front',true,0);
  t.step(3);
  expect(t.hint).toContain('0/9');
  catchBall();
  t.step(2.91);
  for(let i=0;i<8;i++) catchBall();
  expect(t.active).toBe(-1);
  expect(t.completed).toBe(0);
});

it('rehearses a special and a left-centre-right chase without claiming completion',()=>{
  const report=vi.fn();
  const t=new RepairTrials({repair:0,restored:1},report);
  t.rehearse(2);
  t.settle('front',false,0);
  expect(t.active).toBe(2);
  t.settle('front',true,0);
  t.settle('front',true,0);
  t.step(3.5);
  t.settle('front',false,-1);
  t.settle('front',false,1);
  expect(t.active).toBe(-1);
  t.step(0.51);
  expect(t.active).toBe(0);
  t.rehearse(3);
  for(const x of [0,1,-1,1,0]) t.settle('front',false,x);
  expect(t.lane(2)).toBe('target');
  t.settle('front',true,1);
  expect(t.active).toBe(3);
  t.settle('front',false,1);
  t.settle('front',false,0);
  t.settle('front',false,-1);
  expect(report.mock.calls).toEqual([['practice',2],['practice',3]]);
  expect(t.completed).toBe(0);
  t.reset(false);
  t.rehearse(0);
  expect(t.active).toBe(-1);
});
