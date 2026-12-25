/* OUR OWN TEST HELPER (not a test): what the Variation Insights Chrome tests add to tests/sellora-variation-harness.js (whose own figures stay as
 * they are, the other suites use them): the per-day ads of the last 60 days, the parents (Listing Health's rows), one typed launch date, and a
 * switch that makes every read fail. Shared by sellora-variation-chrome-test.js and sellora-variation-states-chrome-test.js. */
'use strict';
const { P, YEST, TODAY, add, start, sleep, canRun } = require('./sellora-variation-harness.js');
const DAYS = Array.from({ length: 60 }, (_, i) => add(YEST, i - 59));
// one day of Sponsored Products: [impressions, clicks, spend, orders, sales]; Red wastes its spend
const AD = { 'TC-RED-6090': [140, 7, 7, 1, 8], 'TC-RED-70R': [280, 14, 14, 1, 15], 'TC-SAGE-6090': [70, 3, 3, 1, 30], 'TC-BLUE-6090': [70, 3, 3, 1, 30], 'TC-IVORY-6090': [70, 3, 3, 1, 30], 'CPC-NAVY-18': [110, 6, 10, 1, 40] };
const byB = fn => Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(P.filter(p => p[0] === b).map(p => [p[2], fn(p)]).filter(x => x[1]))]));
const adsAsinDay = { at: new Date(Date.now() - 2 * 3600e3).toISOString(), from: DAYS[0], d: byB(p => (AD[p[1]] ? Object.fromEntries(DAYS.map(d => [d, AD[p[1]]])) : null)) };
const PARENT = p => 'P' + p[0] + p[5].replace(/\W/g, '').slice(0, 7).toUpperCase();
const NAMES = { PSPSQUARET: 'Square Tablecloth, all colours' };
const MODE = { fail: false };
const docs = {};
['SP', 'CPC'].forEach(b => {
  const ps = P.filter(p => p[0] === b);
  docs['health/' + b] = { chunks: 1, at: { seconds: Math.floor(Date.now() / 1000) - 3 * 3600 }, parentNames: Object.fromEntries(ps.map(p => [PARENT(p), NAMES[PARENT(p)] || p[5]])) };
  docs['healthrows/' + b + '_0'] = { r: ps.map(p => ({ s: p[1], i: p[2], p: PARENT(p), n: p[3] + ' ' + p[4], q: 10, st: 'Active', od: '2025-03-01' })) };
});
docs['auditlaunch/SP'] = { p: { PSPROUNDTA: { launch: add(TODAY, -40) } } };       // the Round Tablecloth parent is 40 days old: "New"
const backend = q => {
  if (MODE.fail && (q.cache || q.sales || q.ads)) return { ok: false, error: 'stand-in backend: down for this check' };
  return q.cache === 'adsAsinDay' ? { ok: true, data: adsAsinDay } : undefined;
};
const startVins = o => start(Object.assign({ docs, backend }, o));

/* the page's own formats, written again here: money $371.0K / $9,300, percent with one decimal, a change with its sign */
const usd = v => { const a = Math.abs(v); return a >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : a >= 1e4 ? '$' + (v / 1e3).toFixed(1) + 'K' : '$' + Math.round(v).toLocaleString('en-US'); };
const pc = v => (v * 100).toFixed(1) + '%';

/** PASS / FAIL lines and the end of a suite. Without Chrome: SKIP and exit 0, except in CI, where it is required. */
function check() {
  let pass = 0, fail = 0;
  const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 500) : '')); } };
  const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
  const why = canRun();
  if (why) {
    if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI\n\n0 passed, 1 failed'); process.exit(1); }
    console.log('  SKIP the real-browser check: ' + why + '\n\n0 passed, 0 failed (skipped)');
    process.exit(0);
  }
  const broke = e => { fail++; console.log('  FAIL ' + (e && e.stack || e)); };
  const done = H => { if (H) H.stop(); console.log(`\n${pass} passed, ${fail} failed`); setTimeout(() => process.exit(fail ? 1 : 0), 300); };
  return { ok, eq, broke, done };
}
/** What the suites do on the page (H: a started harness). */
function tools(H) {
  const { send, ev, until, txt, click, signedIn, BASE } = H;
  const drawn = () => until(`!!document.querySelector('#vinsBody .sdx-card') && !document.querySelector('#vinsBody .vins-skel')`, 20000, 'a section drawn');
  const sec = async id => { await click(`#vinsSide [data-v="sec|${id}"]`); await drawn(); await sleep(60); };
  const choose = (sel, v) => ev(`(() => { const s = document.querySelector('#vinsPane [data-vsel="${sel}"]'); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const all = (sel, f) => ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(${f || "e => e.textContent.replace(/\\\\s+/g, ' ').trim()"})`);
  const say = () => txt('#vinsSay'), hash = () => ev('decodeURIComponent(location.hash)');
  const tiles = () => ev(`Object.fromEntries([...document.querySelectorAll('#vinsBody .vins-kpi')].map(t => [t.querySelector('.sdx-kpi-l').textContent, { v: t.querySelector('.sdx-kpi-v').textContent, chip: (t.querySelector('.sdx-delta') || {}).textContent || '', cls: (t.querySelector('.sdx-delta') || { className: '' }).className.replace('sdx-delta ', ''), why: (t.querySelector('.vins-na') || {}).title || '', vs: t.querySelector('.sdx-kpi-s').textContent }]))`);
  const still = () => sleep(1500);          // the numbers have finished counting up
  const chip = (now, was) => { const c = now / was - 1; return Math.abs(c) < 0.0005 ? '0.0%' : (c > 0 ? '▲ ' : '▼ ') + pc(Math.abs(c)); };
  const norm = s => s.replace(/\s+/g, ' ').replace(/([▲▼]) ?/, '$1 ').trim();
  const visit = async url => { await send('Page.navigate', { url: 'about:blank' }); await sleep(120); await send('Page.navigate', { url: BASE + url }); await signedIn(); await drawn(); await sleep(200); };
  return { drawn, sec, choose, all, say, hash, tiles, still, chip, norm, visit };
}
module.exports = { check, tools, startVins, MODE, AD, DAYS, PARENT, usd, pc };
