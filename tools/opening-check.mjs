// Reproduce a starting bed on the real table without starting a browser.
// A single additional orange is fed through the magazine in the two-orange case.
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
  const { DEFAULT_TUNING, EXPERIMENT_CONFIG } = await load('config/experiment');
  const dt = EXPERIMENT_CONFIG.physics.fixedStepSeconds;
  const row = openingRow(842);
  for (const rack of row.slice(1)) {
    const catches = [];
    const sim = new TableSimulation(DEFAULT_TUNING,'sphere',false,event=>{
      if (event.type === 'settled' && event.miniGame === 'balance' && event.outlet === 'front')
        catches.push(+event.simulationSeconds.toFixed(2));
    });
    try {
      sim.loadOpening(rack);
      assert.equal(sim.towerCredits,0);
      sim.autoInterval=2; // Original round-eight reference speed.
      sim.startAutoFeed(()=>({count:6,shape:'sphere'}));
      if (!rack.tower) sim.enqueueMiniGameBall('balance');
      for (let i=0;i<180/dt;i++) {
        sim.step(dt);
        if (sim.towerCredits === 150 || catches.length === 3) break;
      }
      console.log({seat:row.indexOf(rack)+1,seconds:+sim.seconds.toFixed(2),catches,towerCredits:sim.towerCredits,escape:sim.recovered});
      assert.equal(sim.recovered,0);
      assert.equal(sim.towerCredits,rack.tower ? 150 : 0);
      assert.equal(catches.length,rack.tower ? 0 : 3);
    } finally { sim.dispose(); }
  }
} finally { await vite.close(); }
