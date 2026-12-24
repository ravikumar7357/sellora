/* OUR OWN TEST (never touched by the sync): Product Performance asks for everything it reads as it opens (24 Dec 2026, Speed; ads/ppc-new.js pxAhead),
 * over the real files in tests/ads-weekly-save-test.js's made-up accounts and stand-in database.
 *   node tests/ads-products-ahead-test.js
 * Its reads used to go out one after the other, each when the one before was in. What it checks:
 *   1. at the first opening of the day all twelve nightly reports, Listing Health and the weekly store are asked for before the first answer is in, and
 *      no report is asked for twice; a second opening right after it asks for nothing again;
 *   2. the reads answered in 40 different orders: the same page, word for word, the same figures held, the same store saved;
 *   3. a report that fails the first time is asked for again where it is used; one that always fails leaves the page as it always did;
 *   4. a weekly store that another page is reading at that moment is waited for, never folded into and saved half read. */
'use strict';
const { account, database, open, turn, copy, kept, rnd } = require('./ads-weekly-save-test.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra) || '').slice(0, 700) : '')); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const REPORTS = ['v2_weekly', 'v2_dailyAsin', 'v2_adsAsin', 'v2_adsAsinDay', 'daily', 'matchBiz', 'matchAds', 'weekly', 'adsAsin', 'sessions', 'dailyAsin', 'adsAsinDay'];

const A = account(7, 230, 25), at = '2026-12-24 05:30';
// the seven reports the save test does without: orders and ad units (the second worker's), the brands' days, Amazon's own days
const N = Object.assign({}, A.caches, {
  v2_weekly: { at, rows: Object.fromEntries(Object.entries(A.caches.weekly.rows).map(([b, x]) => [b, Object.fromEntries(Object.entries(x).map(([a, w]) => [a, Object.fromEntries(Object.entries(w).map(([k, v]) => [k, [v[0], v[1], Math.ceil(v[0] * 0.9)]]))]))])) },
  v2_dailyAsin: { at, from: A.caches.dailyAsin.from, d: Object.fromEntries(Object.entries(A.caches.dailyAsin.d).map(([b, x]) => [b, Object.fromEntries(Object.entries(x).map(([a, w]) => [a, Object.fromEntries(Object.entries(w).map(([k, v]) => [k, [v[0], v[1], v[0]]]))]))])) },
  v2_adsAsin: { at, d: Object.fromEntries(Object.entries(A.caches.adsAsin.d).map(([b, x]) => [b, Object.fromEntries(Object.entries(x).map(([a, w]) => [a, Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v.concat(v[3] + 1)]))]))])) },
  v2_adsAsinDay: { at, d: Object.fromEntries(Object.entries(A.caches.adsAsinDay.d).map(([b, x]) => [b, Object.fromEntries(Object.entries(x).map(([a, w]) => [a, Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v.concat(v[3] + 1)]))]))])) },
  daily: { at, d: { SP: { '2026-12-22': [900, 40, 38], '2026-12-23': [950, 41, 39] }, CPC: { '2026-12-22': [300, 14, 14], '2026-12-23': [310, 15, 15] } } },
  matchBiz: { at, d: { SP: { '2026-12-22': [905, 40, 41, 700, 900] }, CPC: { '2026-12-22': [302, 14, 14, 200, 260] } } },
  matchAds: { at, d: { SP: { '2026-12-22': { sp: [9000, 300, 120, 12, 400] } }, CPC: { '2026-12-22': { sp: [4000, 90, 40, 4, 90] } } } },
});
const health = b => ({ rows: A.P.filter(p => p.b === b).map((p, i) => ({ asin: p.a, sku: `${b}-${i}`, parent: p.a.slice(0, 8) + 'PA', title: `Made-up runner ${p.a}`, stock: 40, status: 'Active' })) });

/* A page whose reads are all held: ask: what was asked for, in order; let(name): one answered. Answers are kept as the real baCall keeps them
 * (sales/brand-analytics.js: one answer a report and visit, a failed one forgotten), but a report asked for twice while it is kept is counted. */
function page(D, o) {
  o = o || {};
  const ask = [], held = [], mem = new Map(), calls = {}, times = {};
  const wait = what => new Promise(r => { ask.push(what); held.push([what, r]); });
  const baCall = q => {
    calls[q.cache] = (calls[q.cache] || 0) + 1;
    if (mem.has(q.cache)) return mem.get(q.cache);
    const p = (async () => { await wait(q.cache); times[q.cache] = (times[q.cache] || 0) + 1; if (!N[q.cache] || (o.bad && o.bad(q.cache, times[q.cache]))) throw new Error('could not be read'); return { ok: true, data: copy(N[q.cache]) }; })();
    mem.set(q.cache, p);
    p.catch(() => mem.delete(q.cache));
    return p;
  };
  const X = open(D, {}, { read: () => wait('a document'), globals: Object.assign({ baCall, H_LOADED: false, HEALTH: { SP: { rows: [] }, CPC: { rows: [] } } }, o.globals) });
  X.C.loadHealthCache = async () => { await wait('Listing Health'); X.C.HEALTH.SP = health('SP'); X.C.HEALTH.CPC = health('CPC'); X.C.H_LOADED = true; };
  // every read answered, one at a time, the next one picked by `pick` (the first asked for when left out)
  const answer = async (pick, max) => { for (let i = 0; i < (max || 400); i++) { await turn(2); if (!held.length) { await turn(12); if (!held.length) return; } held.splice(pick ? pick(held.length) : 0, 1)[0][1](); } };
  return { X, ask, held, calls, times, answer };
}
const HOLDS = '[WEEKLY.rows, WEEKLY.nAt, WEEKLY.weeks, WDAY, (({ run, ...x }) => x)(PXN), T_MATCH]';
const flat = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().map(k => [k, flat(v[k])]) : Array.isArray(v) ? v.map(flat) : v);

(async () => {
  process.exitCode = 1;                                       // a page that never opens ends this process early: that is a failure too
  console.log('== 1. everything is asked for as the page opens ==');
  const D0 = database(A.docs, { open: true }), Z = page(D0);
  const opening = Z.X.run('ensurePpcn()');
  await turn(6);
  ok('before one answer is in: the twelve nightly reports, Listing Health and the weekly store are asked for', REPORTS.every(n => Z.ask.includes(n)) && Z.ask.includes('Listing Health') && D0.asked.includes('audit/weekly'), [Z.ask, D0.asked]);
  ok('…its loading screen meanwhile, no figures', /Loading the PPC figures/.test(Z.X.pane()));
  await Z.answer();
  await opening;
  await turn(20);
  ok('each report went to the backend once', REPORTS.every(n => Z.times[n] === 1), Z.times);
  const first = Z.X.pane(), holds = JSON.stringify(flat(Z.X.json(HOLDS))), store = kept(D0.store);
  ok('the page is there with last night\'s figures', first.length > 5000 && Z.X.run('WEEKLY.nAt.weekly') === '2026-12-24 05:12' && Z.X.run('!pxWaiting()'), first.length);
  const n1 = Object.assign({}, Z.calls);
  const again = Z.X.run('ensurePpcn()');
  await Z.answer();
  await again;
  ok('opened again a moment later: no report is asked for', same(n1, Z.calls), Z.calls);

  console.log('== 2. the answers in any order ==');
  let bad = null;
  for (let seed = 1; seed <= 40 && !bad; seed++) {
    const R = rnd(seed), D = database(A.docs, { open: true }), Y = page(D), o = Y.X.run('ensurePpcn()');
    await Y.answer(n => R(n));
    await o;
    await turn(20);
    Y.X.run('pxRender()');
    const no = [Y.X.pane() === first ? '' : 'the page', JSON.stringify(flat(Y.X.json(HOLDS))) === holds ? '' : 'the figures held', kept(D.store) === store ? '' : 'the store', REPORTS.every(n => Y.times[n] === 1) ? '' : 'asked twice'].filter(Boolean);
    if (no.length) bad = [seed, no];
  }
  Z.X.run('pxRender()');
  ok('40 orders: the same page, the same figures held, the same store saved', !bad && Z.X.pane() === first, bad);

  console.log('== 3. a report that fails ==');
  {
    const D = database(A.docs, { open: true }), Y = page(D, { bad: (n, t) => t === 1 && ['adsAsin', 'dailyAsin', 'v2_weekly'].includes(n) }), o = Y.X.run('ensurePpcn()');
    await Y.answer();
    await o;
    await turn(20);
    Y.X.run('pxRender()');
    ok('fails once: asked for again where it is used, and nothing is missing', Y.times.adsAsin === 2 && Y.times.dailyAsin === 2 && Y.times.v2_weekly === 2 && Y.X.pane() === first && kept(D.store) === store, Y.times);
    const E = database(A.docs, { open: true }), W = page(E, { bad: n => n === 'adsAsin' }), w = W.X.run('ensurePpcn()');
    await W.answer();
    await w;
    await turn(20);
    ok('fails every time: the page opens with the ad figures it has stored, and does not mark the night as in', W.X.pane().length > 5000 && W.X.run('WEEKLY.nAt.adsAsin') === '2026-12-23 06:02' && W.X.run('WEEKLY.nAt.weekly') === '2026-12-24 05:12', W.X.json('WEEKLY.nAt'));
  }

  console.log('== 4. the weekly store, read by another page at that moment ==');
  {
    const D = database(A.docs, { open: true }), Y = page(D);
    const other = Y.X.run('loadWeekly()');
    // its first document is in (the weeks), its products are not
    await turn(2);
    Y.held.splice(Y.held.findIndex(x => x[0] === 'a document'), 1)[0][1]();
    await turn(4);
    ok('(under way: no product is there yet)', Y.X.run('!!W_READING && !Object.keys(WEEKLY.rows).length'));
    const o = Y.X.run('ensurePpcn()');
    // everything else first, the products last
    await Y.answer(n => { const i = Y.held.findIndex(x => x[0] !== 'a document'); return i < 0 ? n - 1 : i; });
    await Promise.all([other, o]);
    await turn(20);
    ok('…waited for: the same store saved, not one with only the night in it', kept(D.store) === store && Y.X.pane() === first, Object.keys(D.store).length);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
