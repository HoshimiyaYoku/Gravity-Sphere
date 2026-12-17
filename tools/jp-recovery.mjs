// Isolated Rapier run. No rendering, credit ledger, bonus draws or scripted exits.
// node tools/jp-recovery.mjs [240|1000] [ember|mixed|star] [slot rear Z] [tower payout]
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { createServer } from 'vite';

const opening = Number(process.argv[2] ?? 240);
const mode = process.argv[3] ?? 'ember';
const value = Number(process.argv[5] ?? 3000);
assert([240, 1000].includes(opening));
assert(['ember', 'mixed', 'star'].includes(mode));
assert(Number.isInteger(value) && value >= 375 && value <= 3000);
const vite = await createServer({
  configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  await RAPIER.init();
  const { DEFAULT_TUNING, EXPERIMENT_CONFIG: config } = await vite.ssrLoadModule('/src/config/experiment.ts');
  const { sideOpening } = config.table;
  // Set the geometry before tableLayout derives the walls, guides and sensors.
  if (process.argv[4]) {
    const z = Number(process.argv[4]);
    assert(z >= 3.5 && z <= 5.5);
    sideOpening.rearZ = z;
  }
  const { EMBER_JACKPOT } = await vite.ssrLoadModule('/src/draw/JpTypeDraw.ts');
  const { TableSimulation } = await vite.ssrLoadModule('/src/experiment/TableSimulation.ts');
  const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', opening === 240, undefined, true);
  sim.autoInterval=2; // Legacy paired-rail reference speed.
  const advance = seconds => {
    for (let i = 0; i < seconds / config.physics.fixedStepSeconds; i++) sim.step(config.physics.fixedStepSeconds);
  };
  const play = () => sim.startAutoFeed(() => ({ count: 6, shape: 'sphere' }));
  try {
    if (opening === 1000) sim.startDenseTable();
    else play();
    sim.running = true;
    advance(opening === 240 ? 120 : 60);
    sim.stopAutoFeed();
    advance(2);
    const beforeFront = sim.ordinaryFront, beforeSide = sim.ordinarySide;
    const jp = mode === 'star' ? sim.recovery.star : sim.recovery.ember;
    const report = () => {
      const { awarded, released, front, side, escaped, pending, onTable, rate } = jp;
      let live = 0;
      for (const piece of sim.pieces.values()) if (piece.jackpot === jp) live += piece.towerValue ?? 1;
      for (const reward of sim.towers.values()) if (reward.kind === 'jackpot') live += reward.payout;
      assert.equal(live, onTable);
      assert.equal(awarded, front + side + live + escaped + pending);
      assert.equal(sim.recovered, 0);
      console.log(JSON.stringify({ opening, mode, rearZ: sideOpening.rearZ, seconds: Math.round(sim.seconds),
        awarded, released, pending, front, side, onTable, escaped, percent: Number((100 * rate).toFixed(2)),
        ordinaryFront: sim.ordinaryFront - beforeFront, ordinarySide: sim.ordinarySide - beforeSide }));
    };
    if (mode === 'star') {
      sim.requestTower({ kind: 'jackpot', shape: 'cylinder', payout: value });
      play();
      advance(90);
    } else {
      if (mode === 'mixed') play();
      sim.enqueueRewardBalls(EMBER_JACKPOT, 'ember');
      for (let t = 0; sim.rewardQueued && t < 480; t++) advance(1);
      assert.equal(sim.rewardQueued, 0);
      advance(18);
    }
    assert.equal(jp.pending, 0);
    report();
    play();
    advance(60);
    report();
  } finally { sim.dispose(); }
} finally { await vite.close(); }
