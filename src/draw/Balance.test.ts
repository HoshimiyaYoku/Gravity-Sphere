import { expect, it } from 'vitest';
import {balancePose} from './Balance';

it('balances all three moments and sweeps each label for one sixth of a cycle',()=>{
  const dwell=Array<number>(6).fill(0);
  for(let i=0;i<720;i++){
    const {index,angle,weights}=balancePose((i+0.5)*Math.PI/360);
    expect(weights.reduce((a,b)=>a+b,0)+4.7*Math.tan(angle)).toBeCloseTo(0,10);
    dwell[index]=dwell[index]!+1;
  }
  expect(dwell).toEqual([120,120,120,120,120,120]);
});
