// node tools/forge.mjs [game count] [first seed]
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import RAPIER from '@dimforge/rapier3d-compat';

const n = Number(process.argv[2] ?? 128), first = Number(process.argv[3] ?? 0);
assert(Number.isSafeInteger(n) && n > 0 && Number.isSafeInteger(first) && first >= 0);
const vite = await createServer({
  configFile: false, server: { middlewareMode: true, watch: null, ws: false, hmr: false },
  optimizeDeps: { noDiscovery: true },
});
try {
  await RAPIER.init();
  const { Forge, wells } = await vite.ssrLoadModule('/src/jpc/Forge.ts');
  const times = [], bins = wells.map(() => 0), failures = [], cases = {};
  let multi = 0, prize = 0, longest = 0, max = 0, collisions = 0;
  for (let seed = first; seed < first + n; seed++) {
    const f = new Forge(seed);
    let peak = 0;
    try {
      while (!f.finished && !f.stalled) {
        f.step();
        peak = Math.max(peak, f.airborne);
      }
      const hits = f.landings;
      assert.equal(hits.length, new Set(hits).size);
      if (!f.finished) {
        failures.push({ seed, hits, remaining: f.airborne, pos: f.position(0) });
        continue;
      }
      const { shots, total, jackpot } = f.score;
      cases[shots + '-' + jackpot] ??= { seed, hits, total };
      assert.equal(hits.length, shots);
      assert.equal(total, hits.reduce((sum, i) => sum + wells[i].award, 0));
      prize += total;
      if (peak > 1) {
        multi++;
        cases.overlap ??= { seed, hits, peak };
      }
      if (f.collisions) collisions++;
      if (f.seconds > max) { max = f.seconds; longest = seed; }
      times.push(f.seconds);
      for (const slot of hits) bins[slot]++;
    } finally { f.dispose(); }
  }
  times.sort((a, b) => a - b);
  console.log(JSON.stringify({
    n, bins, multi, prize: prize / times.length, collisions,
    times: [times[0], times[Math.floor(times.length / 2)], times[Math.floor(times.length * 0.95)], times.at(-1)],
    longest, cases, stalled: failures.length, failures: failures.slice(0, 4),
  }));
  if (failures.length) process.exitCode = 1;
} finally { await vite.close(); }
