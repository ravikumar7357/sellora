/* OUR OWN TEST (never touched by the sync): NO LONG FREEZE with a BIG ACCOUNT (25 Dec 2026), in a real browser (headless Chrome), on the
 * shared stand-ins (tests/sellora-ads-harness.js) made as long as a big seller's (tests/sellora-ads-big-account.js: 1,000 campaigns,
 * 18,000 search terms, 34,000 phrases blocked at Amazon). tests/sellora-ads-speed-chrome-test.js counts requests and rows on a small
 * account, so it never met what takes long only with a big one: until 25 Dec 2026 the Overview compared every search term with every
 * blocked phrase of its brand, and nothing on the page could be pressed for seconds.
 * A freeze is one piece of work during which the page can neither draw nor answer a press (the browser's own "long task" entries).
 *   OVERVIEW  opened from the Dashboard, and as the first page after the sign-in: complete, and no freeze over its limit;
 *   PAGES     the other Advertising pages that read the search terms: the same, with a wider limit;
 *   ANSWERS   the page still knows which search terms are blocked already;
 *   no error on any page. Nothing is clicked that saves; every outside address is blocked.
 * The limits are wide on purpose, GitHub's machines are not all equally quick. On 25 Dec 2026 the Overview's longest freeze there was
 * 6.0 to 9.4 s before and 0.5 to 0.8 s after; the slowest other page (N-Gram Analysis) 1.3 to 2.4 s. The times of a run are its
 * MEASURED lines (scripts/run-tests.js puts them on the CI run).
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-big-account-chrome-test.js */
'use strict';
const { canRun, start, sleep, ADS_PAGES, CACHE, PRODUCTS, WEEKS } = require('./sellora-ads-harness.js');
const { grow } = require('./sellora-ads-big-account.js');

const LIMIT = 3000, LIMIT_PAGES = 5000;   // milliseconds

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 600) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const made = grow(CACHE, PRODUCTS);
// The weekly store as it is kept (20 documents), both brands' targets, and one item on the review list.
const STORE = { 'audit/weekly': { weeks: WEEKS, at: 'x', chunks: 20, n: 1200 }, 'audit/costs': { c: {}, at: '' },
  'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 30, fallbackBe: 45 },
  'adsActions/one': { v: 1, brand: 'SP', kind: 'bid', status: 'review', at: Date.now() - 864e5, up: 1, term: 'table runner', cid: 'c1', ag: 'a1', bid: { from: 0.9, to: 0.8 } } };
for (let i = 0; i < 20; i++) STORE['weeklyrows/' + i] = { r: {} };
['SP', 'CPC'].forEach(b => Object.keys(CACHE.weekly.rows[b]).forEach((a, i) => {
  const w = CACHE.weekly.rows[b][a], s = CACHE.adsAsin.d[b][a] || {};
  STORE['weeklyrows/' + i % 20].r[a] = { brand: b, weeks: Object.fromEntries(Object.keys(w).map(k => [k, { units: w[k][0], revenue: w[k][1], spend: (s[k] || [0])[0] }])) };
}));

// In the page, before anything of it runs: every long task, with its start and its length in ms.
const WATCH = `window.__long = []; try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__long.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true }); } catch (e) { window.__long = null; }`;
const secs = ms => (ms / 1000).toFixed(1) + ' s';

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, MODE, LOG } = H;
  MODE.store = STORE;
  MODE.lists = true;
  await H.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
  // until nothing long ran and nothing was asked for in the last 1.5 seconds (30 s at most)
  const quiet = async () => { let n = '', t = Date.now(); const t0 = t; while (Date.now() - t0 < 30000) { const m = LOG.length + '|' + await ev('window.__long.length + "|" + window.__FB.reads.length'); if (m !== n) { n = m; t = Date.now(); } else if (Date.now() - t > 1500) break; await sleep(100); } };
  const READY = `(() => { const p = document.getElementById('paneTrends'), h = document.getElementById('tHealth'); return !p.classList.contains('hide') && !p.querySelector('.adl') && !!document.querySelector('#tCamp .adx-crow')
    && !!h.textContent && !/still loading|running the checks/i.test(h.textContent) && !document.querySelector('#tStake .adh-skel'); })()`;
  // What the page did since `from` (its own clock): the longest freeze, how many over half a second, and all of them together.
  const freezes = async from => { const l = JSON.parse(await ev('JSON.stringify(window.__long)')).filter(x => x[0] + x[1] >= from).map(x => x[1]); return { most: Math.max(0, ...l), half: l.filter(x => x > 500).length, all: l.reduce((t, x) => t + x, 0) }; };
  const say = (what, f, ms) => console.log(`  MEASURED ${what} (made-up big account): the longest freeze ${secs(f.most)}, ${f.half} over half a second, ${secs(f.all)} of long work in all${ms ? `, complete after ${secs(ms)}` : ''}`);

  console.log(`== OVERVIEW: ${made.SP.terms + made.CPC.terms} search terms, ${made.SP.blocked + made.CPC.blocked} blocked phrases ==`);
  await H.fresh();
  for (const first of [false, true]) {
    await H.send('Page.navigate', { url: 'about:blank' });
    await sleep(300);
    await H.send('Page.navigate', { url: H.BASE + (first ? '/#trends' : '/#dash') });
    await H.signedIn();
    let from = 0;
    if (!first) { await quiet(); from = await ev(`(() => { location.hash = '#trends'; return performance.now(); })()`); }
    const t0 = Date.now();
    await until(READY, 90000, 'the Overview complete');
    const ms = Date.now() - t0;
    await quiet();
    ok('the browser tells how long each piece of work took', await ev('Array.isArray(window.__long) && window.__long.length > 0'));
    const f = await freezes(from);
    say('Overview ' + (first ? 'opened first after sign-in' : 'opened from the Dashboard'), f, ms);
    ok(`${first ? 'first after sign-in' : 'from the Dashboard'}: no freeze over ${secs(LIMIT)}`, f.most <= LIMIT, f);
  }

  console.log('\n== ANSWERS ==');
  const had = JSON.parse(await Hm(`JSON.stringify((M => { const l = M.rows.filter(r => staTermNegated(r.brand, r, M.rlOpen) === 'Negative at Amazon'); return { rows: M.rows.length, blocked: l.length, brands: [...new Set(l.map(r => r.brand))].sort().join() }; })(staModel('ALL')))`));
  ok('every search term has its verdict, and those already blocked at Amazon are known, for both brands', had.rows > 18000 && had.blocked > 500 && had.blocked < had.rows / 2 && had.brands === 'CPC,SP', had);

  console.log('\n== PAGES ==');
  for (const t of ['today', 'st', 'ngram', 'plc', 'camp', 'ppcn', 'cbuild', 'invguard']) {
    const [, pane, name] = ADS_PAGES.concat([['camp', 'paneCamp', 'Campaigns']]).find(p => p[0] === t);
    const from = await ev(`(() => { location.hash = '#${t}'; return performance.now(); })()`), t0 = Date.now();
    await until(`!document.getElementById('${pane}').classList.contains('hide') && !document.querySelector('#${pane} .adl')`, 90000, name + ' open');
    const ms = Date.now() - t0;
    await quiet();
    const f = await freezes(from);
    say(name, f, ms);
    ok(`${name}: no freeze over ${secs(LIMIT_PAGES)}`, f.most <= LIMIT_PAGES, f);
  }
  ok('no error on any page', !H.errs.length, H.errs.slice(0, 4).join(' | '));
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); }).finally(() => {
  if (H) H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
