// Read tools/session.cjs JSONL. The page only records events and physical results.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const round = n => Math.round(n * 10) / 10;

function intervals(times, end) {
  const gaps = times.slice(1).map((t, i) => round(t - times[i]));
  const spans = [round(times[0] ?? end), ...gaps, round(end - (times.at(-1) ?? 0))];
  return { times, gaps, longestSilence: Math.max(...spans) };
}

function summarize(samples) {
  const last = samples.at(-1);
  assert(last && last.s >= 60, 'need at least one minute of samples');
  const opening = samples.find(row => row.s >= 60);
  const draws = samples.flatMap(row => row.drawEvents);
  const starts = label => draws.filter(e => e.status === label + ' · 上轨发球').map(e => round(e.ms / 1000));
  const events = samples.flatMap(row => row.events.map(label => [round(row.s), label]));
  const times = pattern => events.filter(([, label]) => pattern.test(label)).map(([s]) => s);
  const fps = samples.map(row => row.fps).sort((a,b) => a-b);
  // A catch includes its table clock in the label. The 5 s bucket may
  // close after a subsequent draw already started.
  const catches = pattern => events.filter(([,label])=>pattern.test(label)).map(([s,label])=>{
    const stamped = /^(\d+(?:\.\d+)?)s\s/.exec(label);
    return stamped ? round(Number(stamped[1])) : s;
  });
  const gold = catches(/JPC 资格球 · 正面出球/);
  const orange = catches(/配重球 · 正面出球/);
  const jp = starts('遗迹航向');
  const balance = starts('配重机关盘');
  const navigation = events.filter(([,label]) => label.startsWith('JPC 实体球穿孔')).map(([s,label])=>[s,label.split('类型锁定 ')[1]]);
  const mechanisms = events.filter(([,label]) => label.startsWith('配重机关盘 · '));
  let high = 0, highAt = 0, drawdown = 0, peak = 0, bottom = 0;
  let underwater = 0, worstMinute = Infinity, windowIndex = 0;
  const minute = [];
  let prior = { s: 0, spent: 0, returned: 0, awards: 0, net: 0 };
  for (const row of samples) {
    assert(row.s > 0 && row.opening === last.opening && !row.lost && !row.errors.length);
    assert.equal(row.net, row.returned + row.awards - row.spent);
    assert.equal(row.balance, 300 + row.topUps + row.net);
    assert(row.purpleHits + row.pityEarned * row.purpleLimit + row.purpleMisses <= row.purpleDraws);
    if (row.net < high && high - row.net > drawdown) {
      drawdown = high - row.net; peak = highAt; bottom = row.s;
    }
    if (row.net < high) underwater = Math.max(underwater, row.s - highAt);
    else { high = row.net; highAt = row.s; }
    if (row.s >= 60) {
      while (samples[windowIndex]?.s <= row.s - 60) windowIndex++;
      worstMinute = Math.min(worstMinute, row.net - (samples[windowIndex-1]?.net ?? 0));
    }
    if (row.s >= 60 * (minute.length + 1) || row === last) {
      minute.push([round(row.s),row.spent-prior.spent,row.returned-prior.returned,row.awards-prior.awards,row.net-prior.net,row.net]);
      prior = row;
    }
  }
  const openingNet = opening.net;
  let streak = 0, losingMinutes = 0;
  for (const [, , , , delta] of minute.slice(0, Math.floor(last.s/60))) {
    streak = delta < 0 ? streak+1 : 0;
    losingMinutes = Math.max(streak,losingMinutes);
  }
  const firstTopUp = samples.findIndex(row=>row.topUps > 0);
  const firstRequest = samples[firstTopUp-1];
  const water = draws.filter(e => /^(星泉瀑布|潮汐迷宫)( ×2)? · (蓝球 0\/5|第 1 轮)/.test(e.status))
    .map(e => [round(e.ms/1000), e.status.split(' · ')[0]]);
  return {
    opening:last.opening, batch:last.batch, seconds:round(last.s), samples:samples.length,
    spent:last.spent, returned:last.returned, tower:last.awards, net:last.net, balance:last.balance, topUps:last.topUps,
    firstTopUp:firstRequest ? round(firstRequest.s) : null, openingNet, laterNet:last.net-openingNet,
    loss:{losingMinutes,maxDrawdown:drawdown, peakAt:round(peak), troughAt:round(bottom), longestBelowPeak:round(underwater), worstMinute},
    purple:{draws:last.purpleDraws, hits:last.purpleHits, pity:last.pityEarned, unfinished:last.purpleMisses},
    ignition:times(/^星仪奖格 · 点火/),
    goldQueue:times(/金色资格球已在星核舱排队/),
    goldTable:samples.flatMap(row=>row.qualificationEvents ?? []).filter(e=>e.status.includes('已从上层入台')).map(e=>round(e.ms/1000)),
    gold:intervals(gold,last.s), jp:intervals(jp,last.s), navigation,
    orange:intervals(orange,last.s), balanceDraw:intervals(balance,last.s), mechanisms, water,
    awards:events.filter(([,label])=>/点火 .*金色资格球|保底金球|星仪奖格 · (塔|配重球)|星炉.*上轨待发|瀑布.*上轨待发|迷宫.*上轨待发/.test(label)),
    end:{draw:last.draw,pending:last.pending,side:last.side,stats:last.stats,ember:last.ember,star:last.star},
    performance:{fpsMin:fps[0],fpsMedian:fps[Math.floor(fps.length/2)],peakHeapMiB:Math.max(...samples.map(s=>s.heapMB))},
    columns:['second','spent','returned','tower','delta','net'], minute,
  };
}
// Retain accounting samples and event streams. Repeated end-of-session labels
// are needed only on the final row. The first line describes the table.
function compact(samples) {
  const fields = ('s opening batch fps spent returned awards balance topUps net purpleLimit purpleMisses ' +
    'purpleDraws purpleHits pityEarned heapMB lost errors events drawEvents').split(' ');
  if (samples[0].qualificationEvents) fields.push('qualificationEvents');
  const { draw, pending, side, stats, ember, star } = samples.at(-1);
  const lines = [JSON.stringify({ fields, end: { draw, pending, side, stats, ember, star } })];
  for (const row of samples) lines.push(JSON.stringify(fields.map(key => row[key])));
  return lines.join('\n')+'\n';
}

function parse(input) {
  const rows = input.trim().split('\n').map(line=>JSON.parse(line));
  if (!rows[0].fields) return rows;
  const {fields,end} = rows.shift();
  const samples = rows.map(row=>Object.fromEntries(fields.map((key,i)=>[key,row[i]])));
  Object.assign(samples.at(-1),end);
  return samples;
}

if (require.main === module) {
  const files = process.argv.slice(2);
  const pack = files[0] === '--compact';
  if (pack) { files.shift(); assert.equal(files.length,1); }
  const samples = files.map(file => parse(fs.readFileSync(file, 'utf8')));
  if (pack) process.stdout.write(compact(samples[0]));
  else console.log(JSON.stringify(samples.map(summarize), null, 2));
}
module.exports = { summarize, intervals, compact, parse };
