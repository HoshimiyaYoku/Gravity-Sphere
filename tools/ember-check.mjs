// pnpm exec node tools/ember-check.mjs 128
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import RAPIER from '@dimforge/rapier3d-compat';

const n = Number(process.argv[2] ?? 128);
const assist = process.argv.includes('--assist');
assert(Number.isSafeInteger(n) && n > 0);
const vite = await createServer({
  configFile: false, server: { middlewareMode:true, watch:null, ws:false, hmr:false },
  optimizeDeps: { noDiscovery:true },
});
try {
  await RAPIER.init();
  const { EmberDrop }=await vite.ssrLoadModule('/src/jpc/EmberDrop.ts');
  const { EmberChase }=await vite.ssrLoadModule('/src/jpc/EmberChase.ts');
  const cases={},bins=Array(24).fill(0),times=[],sessions=[],stuck=[];
  let jp=0,extra=0,paid=0;
  for(let game=0;game<n;game++) {
    const chase=new EmberChase(assist);
    const slots=[],seeds=[];
    let elapsed=0;
    while(!chase.finished) {
      // Pair the first seven seeds with the previous benchmark, reserve a fresh one for a rescue.
      const serial=slots.length<7?3+game*7+slots.length:0x40000000+game;
      const seed=Math.imul(serial,0x9e3779b1)>>>0;
      seeds.push(seed);
      const drop=new EmberDrop(seed,chase);
      try {
        let i;
        while(i===undefined && drop.seconds<60) i=drop.step();
        if(i===undefined) { stuck.push({game,seeds,slots}); break; }
        bins[i]++;
        slots.push(i);
        times.push(drop.seconds);
        elapsed+=drop.seconds;
        if(chase.land(i)==='+1') extra++;
      } finally { drop.dispose(); }
    }
    if (!chase.finished) continue;
    assert(slots.length>=3 && slots.length<=(assist?8:7));
    sessions.push(elapsed+(slots.length-1)*1.65);
    const amount=chase.bank+(chase.won?1200:0);
    jp+=Number(chase.won);
    paid+=amount;
    cases[chase.won?'jackpot':'supply']??={seeds,slots,amount};
    if(chase.spent.size) cases.extra??={seeds,slots,amount};
  }
  function stats(a) {
    a.sort((a,b)=>a-b);
    return [0,.5,.95,1].map(x=>a[Math.round(x*(a.length-1))]);
  }
  console.log(JSON.stringify({n,assist,jp,extra,average:paid/sessions.length,bins,balls:times.length,
    dropSeconds:stats(times),sessionSeconds:stats(sessions),cases,stuck}));
  assert.equal(stuck.length,0);
} finally { await vite.close(); }
