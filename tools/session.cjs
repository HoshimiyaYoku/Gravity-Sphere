// Run against a local production preview with Playwright Core and installed Chrome.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const seconds = Number(process.argv[2] || 1800);
const batch = Number(process.argv[3] || 6);
const preset = process.argv[4] || '240';
const hall = /^hall:(\d{1,10}):([123])$/.exec(preset);
const opening = hall ? preset : Number(preset);
assert(hall ? Number(hall[1]) <= 0xffffffff : [240,1000].includes(opening),
  'opening must be 240, 1000 or hall:<uint32>:<1-3>');

async function run(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('crash', () => errors.push('renderer crash'));
  const query = hall ? 'hall=' + hall[1] + '&seat=' + hall[2] : 'opening=' + opening;
  await page.goto('http://127.0.0.1:4287/?' + query);
  const count = hall
    ? parseInt(await page.locator('[data-seat="' + hall[2] + '"][aria-pressed=true] b').innerText(),10)
    : opening;
  await page.waitForFunction(n => Number(document.querySelector('#active-balls').textContent) === n, count);
  await page.selectOption('#feed-count', String(batch));
  await page.evaluate(() => {
    window.playEvents = [];
    // A short reveal or a whole rapid draw can fall between five-second samples.
    const start = performance.now();
    window.drawEvents = [];
    window.qualificationEvents = [];
    let lastQualification = '';
    const gold = document.querySelector('#qualification-state');
    new MutationObserver(() => {
      const status = gold.textContent;
      if (status === lastQualification) return;
      lastQualification = status;
      window.qualificationEvents.push({ ms: Math.round(performance.now() - start), status });
    }).observe(gold, {childList:true});
    new MutationObserver(changes => {
      for (const change of changes) for (const el of change.addedNodes) {
        window.drawEvents.push({ ms: Math.round(performance.now() - start), status: el.textContent });
      }
    }).observe(document.querySelector('#jpc-status'), {childList:true});
    new MutationObserver(changes => {
      for (const change of changes) for (const el of change.addedNodes) {
        if (!el.textContent.includes('ball-')) window.playEvents.push(el.textContent);
      }
    }).observe(document.querySelector('#event-log'), {childList:true});
  });
  await page.click('#auto-feed');
  const start = Date.now();
  let lastSpent = 0, lastLaunch = start;
  do {
    await page.waitForTimeout(5000);
    const sample = await page.evaluate(() => {
      const el = id => document.getElementById(id);
      const txt = id => el(id)?.textContent;
      const count = id => Number(txt('account-' + id));
      const balance = Number(txt('tower-account').replace(/[^0-9]/g, ''));
      const auto = el('auto-feed');
      const account = JSON.parse(localStorage.getItem('gravity-sphere:ball-account-v2') || '{}');
      const { purpleLimit, purpleMisses, purpleDraws, purpleHits, pityEarned, pityDue, sparks, pendingJpc } = account;
      const snapshot = { fps: +txt('fps'), active: +txt('active-balls'), side: txt('side-rate'),
        spent: count('spent'), returned: count('returned'), awards: count('awards'), balance,
        topUps: count('top-ups'), net: count('net'), pending: txt('pending-status'),
        purpleLimit, purpleMisses, purpleDraws, purpleHits, pityEarned, pityDue, sparks, pendingJpc,
        orange: txt('weight'), ignition: txt('ignition'),
        ember: txt('recovery-ember'), star: txt('recovery-star'),
        stats: txt('debug-stats'), repair: txt('repair-status'), draw: txt('jpc-status'), interval: txt('auto-interval'),
        heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576),
        lost: el('scene').getContext('webgl2').isContextLost(), events: window.playEvents.splice(0),
        qualificationEvents:window.qualificationEvents.splice(0), drawEvents: window.drawEvents.splice(0) };
      if (balance < 24) el('account-top-up').click();
      if (auto.getAttribute('aria-pressed') !== 'true') auto.click();
      return snapshot;
    });
    const now = Date.now();
    console.log(JSON.stringify({s:(now-start)/1000, opening, batch, ...sample, errors}));
    assert.deepEqual(errors, []);
    assert(!sample.lost);
    assert(sample.purpleMisses < sample.purpleLimit);
    assert(sample.pityDue <= sample.pityEarned);
    assert(sample.purpleHits + sample.pityEarned * sample.purpleLimit + sample.purpleMisses <= sample.purpleDraws);
    assert.equal(sample.net, sample.returned + sample.awards - sample.spent);
    assert.equal(sample.balance, 300 + sample.topUps + sample.net);
    if (sample.spent > lastSpent) lastLaunch = now;
    assert(now - lastLaunch < 60000, 'no player launches for 60 seconds');
    lastSpent = sample.spent;
  } while (Date.now() - start < seconds * 1000);
}
(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true, args:['--mute-audio']});
  try { await run(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
