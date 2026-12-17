import { expect, it, vi } from 'vitest';
import { BallAccount, PART_COST, SHOTS_PER_POINT } from '../core/BallAccount';
import { RepairTrials } from './RepairTrials';

function group(t:RepairTrials, side?:'left'|'right') {
  for (let n=0;n<3;n++) t.cross(side);
}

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
  t.step(0,true);
  group(t,'left');
  t.settle('left',true,-3);
  group(t,'left');
  t.settle('left',false,-3);
  group(t,'right');
  t.cross('left');
  t.step(1,false);
  t.cross('left');
  t.cross('left');
  expect(t.completed).toBe(0);
  t.cross('left');
  expect(t.active).toBe(-1);
  expect(report).toHaveBeenCalledWith('complete',0);
  expect(saved).toBe('1');
  account.repair=0;
  account.restored=1;
  const resumed=new RepairTrials(account,report,storage);
  expect(resumed.active).toBe(1);
  expect(resumed.unlocked).toBe(4);
});

it('counts regular returns only during the following forward stroke and retries incomplete groups',()=>{
  const t=new RepairTrials({repair:0,restored:0},vi.fn());
  t.rehearse(1);
  t.step(0,true);
  group(t);
  const catchBall=()=>t.settle('front',false,0);
  catchBall();catchBall();catchBall();
  t.step(0,false);
  t.step(1,true);
  catchBall();catchBall();
  t.settle('front',true,0);
  t.step(1,false);
  catchBall();
  expect(t.hint).toContain('跨层 0/3');
  group(t);
  t.step(2,true);
  catchBall();catchBall();catchBall();
  expect(t.active).toBe(-1);
  expect(t.completed).toBe(0);
});

it('requires both channels before a special and two adjacent opposing strokes before a central return',()=>{
  const report=vi.fn();
  const t=new RepairTrials({repair:0,restored:1},report);
  t.rehearse(2);
  t.cross('right');
  t.settle('front',true,0);
  t.cross('left');
  t.settle('front',false,0);
  expect(t.active).toBe(2);
  t.settle('front',true,0);
  expect(t.active).toBe(0);
  t.rehearse(3);
  t.step(1,true);
  group(t,'right');
  t.step(3,false);
  group(t,'left');
  t.settle('front',false,0);
  expect(t.active).toBe(3);
  t.step(4,true);
  group(t,'right');
  t.settle('front',false,1.5);
  t.settle('front',true,0);
  expect(t.active).toBe(3);
  t.settle('front',false,0.4);
  expect(report.mock.calls).toEqual([['practice',2],['practice',3]]);
  expect(t.completed).toBe(0);
  t.reset(false);
  t.rehearse(0);
  expect(t.active).toBe(-1);
});
