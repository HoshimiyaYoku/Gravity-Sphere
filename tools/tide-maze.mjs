// node tools/tide-maze.mjs [seed count] [first seed]
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { createServer } from 'vite';

const count = Number(process.argv[2] ?? 512);
const first = Number(process.argv[3] ?? 0);
assert(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(first) && first >= 0);
const vite = await createServer({
  configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  await RAPIER.init();
  const { TIDE, TideMaze } = await vite.ssrLoadModule('/src/draw/TideMaze.ts');
  const slots = TIDE.payouts[1].map(() => 0);
  const times = [];
  const missed = [];
  const examples = [];
  for (let n = 0; n < count; n++) {
    const seed = first + n;
    const board = new TideMaze(seed);
    try {
      while (board.slot === undefined && board.seconds < 45) board.step();
      const slot = board.slot;
      if (slot === undefined) {
        missed.push({ seed, point: board.position });
        continue;
      }
      const { x, y } = board.position;
      assert(y <= TIDE.catchY && x >= TIDE.boundaries[slot] && x < TIDE.boundaries[slot + 1]);
      slots[slot]++;
      examples[slot] ??= seed;
      times.push(board.seconds);
    } finally { board.dispose(); }
  }
  times.sort((a, b) => a - b);
  const seconds = [0, 0.5, 0.95, 1].map(q => times[Math.floor(q * (times.length - 1))]?.toFixed(2));
  console.log(JSON.stringify({ first, count, slots, examples, seconds, missed: missed.slice(0, 10), failures: missed.length }));
  assert.equal(missed.length, 0);
} finally { await vite.close(); }
