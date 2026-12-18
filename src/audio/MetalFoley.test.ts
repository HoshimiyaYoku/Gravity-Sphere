import {expect,it} from 'vitest';
import {synthMetal} from './MetalFoley';

it.each(['tap','lip','tray','strike','shower'] as const)('renders bounded, repeatable %s impacts with short tails',kind=>{
  const a=synthMetal(kind,0),b=synthMetal(kind,1);
  expect(a[250]).toBe(synthMetal(kind,0)[250]);
  expect(a.some((v,i)=>v!==b[i])).toBe(true);
  expect(a.every(x=>Number.isFinite(x)&&Math.abs(x)<1)).toBe(true);
  expect(Math.abs(a.at(-1)!)).toBeLessThan(0.01);
});
