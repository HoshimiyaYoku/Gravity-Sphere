// node tools/waterfall.mjs [number of full games] [first seed]
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { createServer } from 'vite';

const count = Number(process.argv[2] ?? 256);
const first = Number(process.argv[3] ?? 0);
assert(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(first) && first >= 0);
const vite = await createServer({
  configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  await RAPIER.init();
  const { Waterfall, FALLS, beginWaterfall, waterfallScore } = await vite.ssrLoadModule('/src/draw/Waterfall.ts');
  const blue = FALLS.values.map(() => 0);
  const gold = FALLS.factors.map(() => 0);
  const times = [], payouts = [], failures = [], examples = [];
  let peak;
  for (let seed = first; seed < first + count; seed++) {
    const live = new Waterfall(seed, beginWaterfall(0.5));
    try {
      while (!live.finished && live.seconds < FALLS.retryAfter) live.step();
      if (!live.finished) {
        failures.push({ seed, slots: live.state.blueSlots, left: Array.from({length: 6}, (_, i) => live.position(i)).filter(Boolean) });
        continue;
      }
      const { blueSlots, goldSlot } = live.state;
      assert.equal(blueSlots.length, FALLS.sources.length);
      assert.equal(live.released, FALLS.sources.length + 1);
      blueSlots.forEach(slot => blue[slot]++);
      gold[goldSlot]++;
      examples[goldSlot] ??= seed;
      times.push(live.seconds);
      const { total } = waterfallScore(live.state);
      assert.equal(total, blueSlots.reduce((n, i) => n + FALLS.values[i], 0) * FALLS.factors[goldSlot]);
      payouts.push(total);
      if (!peak || total > peak.total) peak = { seed, blueSlots, goldSlot, total };
    } finally { live.dispose(); }
  }
  const stats = a => {
    a.sort((x, y) => x - y);
    return [0, 0.5, 0.95, 1].map(q => a[Math.floor(q * (a.length - 1))]?.toFixed(2));
  };
  console.log(JSON.stringify({ first, count, blue, gold, examples, seconds: stats(times), payouts: stats(payouts),
    peak, mean: payouts.reduce((n, v) => n + v, 0) / payouts.length, top: payouts.filter(x => x >= 200).length,
    failures: failures.length, stuck: failures.slice(0, 4) }));
  assert.equal(failures.length, 0);
} finally { await vite.close(); }
