// Real Rapier table only. No wallet, adaptive delay, random draws or new JPC events.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile:false, server:{middlewareMode:true,ws:false,hmr:false,watch:null},
  optimizeDeps:{noDiscovery:true},
});
try {
  const load = name => vite.ssrLoadModule('/src/' + name + '.ts');
  const { default:physics } = await import('@dimforge/rapier3d-compat');
  await physics.init();
  const { TableSimulation } = await load('experiment/TableSimulation');
  const { openingRow } = await load('experiment/OpeningRack');
  const { DeckPlay, STAMP_AWARD } = await load('experiment/DeckPlay');
  const { RepairTrials } = await load('experiment/RepairTrials');
  const { DEFAULT_TUNING, EXPERIMENT_CONFIG } = await load('config/experiment');
  const dt = EXPERIMENT_CONFIG.physics.fixedStepSeconds;
  const spill = process.argv.includes('--spill');
  for (const id of [240,842,1000]) {
    let paid=0, supplies=0;
    const trials=[], special=[], marks=[];
    const sim=new TableSimulation(DEFAULT_TUNING,'sphere',id===240,event=>{
      if (event.miniGame || event.qualified) {
        special.push([Math.round(sim.seconds),event.miniGame ?? 'gold',event.outlet]);
      }
    },true,()=>paid++);
    try {
      if (id===1000) sim.startDenseTable();
      if (id===842) sim.loadOpening(openingRow(842)[2]);
      const deck=sim.deck=new DeckPlay(sim.world,{
        features:{spill,stamp:true,trials:true},
        trials:new RepairTrials({repair:0,restored:1},(_,i)=>trials.push([Math.round(sim.seconds),i])),
        notify:event=>{
          if (event!=='left' && event!=='right') marks.push([Math.round(sim.seconds),event]);
        },
      });
      sim.onRewardLaunch=(_total,_sent,kind)=>{ if (!kind) supplies++; };
      sim.startAutoFeed(()=>({count:6,shape:'sphere'}));
      for (let i=1;i<=200/dt;i++) {
        if (i===9/dt) sim.enqueueMiniGameBall('wheel');
        if (i===12/dt) sim.requestQualification();
        sim.step(dt);
      }
      const report={id,spill,paid,hits:deck.hits,misses:deck.misses,expired:deck.expired,marks:[...marks],supplies,trials:[...trials],special:[...special],
        released:[deck.left.triggeredReleases,deck.right.triggeredReleases],
        front:sim.ordinaryFront,side:sim.ordinarySide,active:sim.pieces.size,escaped:sim.recovered};
      const after=[];
      for (let i=0;i<60/dt;i++) {
        if (i%600===0) {
          const remaining=[...sim.pieces.values()].filter(p=>p.miniGame || p.qualified);
          if (!remaining.length) break;
          for(const p of remaining) {
            const {x,y,z}=p.body.translation();
            after.push([Math.round(sim.seconds),p.miniGame ?? 'gold',...[x,y,z].map(v=>+v.toFixed(2))]);
          }
        }
        sim.step(dt);
      }
      console.log(JSON.stringify({...report,after,late:special.slice(report.special.length)}));
      assert.equal(sim.recovered,0);
      assert(special.every(([, ,outlet])=>outlet==='front'));
      assert.equal(supplies+sim.rewardQueued,deck.hits*STAMP_AWARD);
      assert(report.released.every(n=>spill?n>0:n===0));
      assert.deepEqual(trials.map(([,index])=>index),[0,1,2,3]);
    } finally { sim.dispose(); }
  }
} finally { await vite.close(); }
