const assert = require('node:assert/strict');
const { test } = require('node:test');
const { intervals, summarize, compact, parse } = require('./session-report.cjs');

test('silent time includes the ends, while gaps require two entries', () => {
  assert.deepEqual(intervals([], 60), {times:[], gaps:[], longestSilence:60});
  assert.deepEqual(intervals([5, 35], 90), {times:[5,35], gaps:[30], longestSilence:55});
});

test('counts actual entries separately from queued or demonstrated rewards and from balance', () => {
  const data = [10, 5, -25, -5, 15, 12, 4, -4].map((net,i)=>({
    opening:240, batch:6, s: 15*(i+1), net, spent:40*(i+1), returned:40*(i+1)+net,
    awards:0, balance:300+net, topUps:0, purpleHits:0, pityEarned:0, purpleLimit:12, purpleDraws:0,
    purpleMisses:0, lost:false, errors:[], fps:60, heapMB:16, events:[], drawEvents:[],
  }));
  data.forEach(row=>{row.qualificationEvents=[];});
  data[0].qualificationEvents.push({ms:9900,status:'金色资格球在星核舱排队。'},{ms:11100,status:'金色资格球已从上层入台。'});
  data[0].events.push('炉芯送出配重球 · 推到正面激活','13.50s  配重球 · 正面出球');
  data[1].events.push('28.0s  JPC 资格球 · 正面出球');
  data[2].drawEvents.push({ms:30045,status:'遗迹航向 · 上轨发球'},{ms:32000,status:'遗迹航向 · 滑入弧碗'});
  data[3].events.push('JPC 实体球穿孔 · 类型锁定 星轨 JP');
  const r=summarize(data);
  assert.deepEqual(summarize(parse(compact(data))), r);
  assert.equal(r.loss.losingMinutes,1);
  assert.equal(r.balance,296);
  assert.equal(r.openingNet,-5);
  assert.equal(r.laterNet,1);
  assert.equal(r.loss.maxDrawdown,35);
  assert.equal(r.loss.peakAt,15);
  assert.equal(r.loss.troughAt,45);
  assert.deepEqual(r.orange.times,[13.5]);
  assert.deepEqual(r.balanceDraw.times,[]);
  assert.deepEqual(r.jp.times,[30]);
  assert.deepEqual(r.navigation,[[60,'星轨 JP']]);
  assert.deepEqual(r.goldTable,[11.1]);
  assert.deepEqual(r.gold.times,[28]);
});
