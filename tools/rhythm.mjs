// Replay historical account deltas to inspect band duration, not to predict winnings.
// node tools/rhythm.mjs [number of RNG seeds per opening]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const count = Number(process.argv[2] ?? 1000);
assert(Number.isSafeInteger(count) && count > 0);
const [header, ...body] = readFileSync(new URL('../docs/ECONOMY_SAMPLES.csv', import.meta.url), 'utf8').trim().split(/\r?\n/);
const columns = header.split(',');
const samples = body.map(line => Object.fromEntries(line.split(',').map((value, i) => [columns[i], Number(value)])));
const vite = await createServer({
  configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { SessionRhythm } = await vite.ssrLoadModule('/src/draw/SessionRhythm.ts');
  const { SeededRandom } = await vite.ssrLoadModule('/src/core/SeededRandom.ts');
  const { CORE_COST, SHOTS_PER_POINT } = await vite.ssrLoadModule('/src/core/BallAccount.ts');
  for (const opening of [240, 1000]) {
    const rows = samples.filter(item => item.opening === opening);
    assert.equal(rows.length, 360);
    const shots = rows.at(-1).spent;
    const total = { low: 0, base: 0, high: 0 };
    let both = 0;
    for (let seed = 0; seed < count; seed++) {
      const rng = new SeededRandom(seed);
      const session = new SessionRhythm(() => rng.next());
      const seen = new Set();
      let prev = { spent: 0, net: 0 };
      for (const row of rows) {
        // Five-second samples do not report exact launch times or ordinary tower count.
        const outstanding = row.queuedRewards >= 100 || row.emberLive >= 100 || row.starLive >= 100;
        for (let i = prev.spent + 1; i <= row.spent; i++) {
          const t = (i - prev.spent) / (row.spent - prev.spent);
          session.launch(Math.round(prev.net + t * (row.net - prev.net)), outstanding);
          total[session.band]++;
          seen.add(session.band);
        }
        prev = row;
      }
      if (seen.has('high') && seen.has('low')) both++;
    }
    assert.equal(total.low + total.base + total.high, count * shots);
    const share = n => Math.round(1000 * n / (count * shots)) / 10;
    console.log({ opening, shots, count, both, storyRestorations: Math.floor(shots / (CORE_COST * SHOTS_PER_POINT)),
      lowPct: share(total.low), basePct: share(total.base), highPct: share(total.high) });
  }
} finally {
  await vite.close();
}
