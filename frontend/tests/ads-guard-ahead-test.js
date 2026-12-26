/* OUR OWN TEST (never touched by the sync): Inventory Guard and the Deal Calendar read together what does not hang together (24 Dec 2026, Speed;
 * ads/inv-guard.js ensureInvGuard, ads/deal-calendar.js ensureDeals), over the real files in tests/ads-audit-test.js's sandbox, on a made-up
 * account whose every read is held until the test answers it.
 *   node tests/ads-guard-ahead-test.js
 * Both pages used to read their stores one after the other. What it checks:
 *   1. Inventory Guard: the Deal Calendar and Inventory Age are asked for as it opens, Search Term Analysis's reports beside the weekly store; the
 *      review list and the lists are read once, and again when the page is opened from one that had read them before;
 *   2. the reads answered in 60 different orders: the same page, the same model, the same saves; the ticks of its loading screen only go up;
 *   3. a store that fails is named in the same words, in its own place, and the others are there; a list that could not be read is tried again;
 *   4. a weekly store that another page is reading at that moment is waited for, never folded into and saved half read;
 *   5. the Deal Calendar: four stores asked for at once, the trends after them; in 40 orders the same page. */
'use strict';
const { ads } = require('./ads-audit-test.js');
const { account, database, turn, copy, kept, rnd } = require('./ads-weekly-save-test.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra) || '').slice(0, 700) : '')); } };
const FILES = ['ads/deal-calendar.js', 'ads/planner.js', 'ads/completed-deals.js', 'ads/hda.js', 'sales/sales-insight.js', 'inventory/inventory-age.js', 'ads/inv-guard.js'];

/* ---------- the account: ads-weekly-save-test.js's products and nights, and the stores of the other pages ---------- */
const A = account(11, 200, 10), at = '2026-12-24 05:30', of = b => A.P.filter(p => p.b === b), both = f => ({ SP: f('SP'), CPC: f('CPC') });
const R0 = rnd(5), S = { SP: of('SP'), CPC: of('CPC') }, sku = (b, i) => `${b}-${i}`;
const agRows = both(b => S[b].slice(0, 60).map((p, i) => ({ ag: `${b}g${i % 20}`, cid: `${b}c${i % 10}`, a: p.a, sku: sku(b, i), i: R0(4) ? R0(4000) : 0, c: R0(90), sp: R0(9000) / 100, o: R0(9), s: R0(30000) / 100, st: ['E', 'E', 'E', 'a', 'c'][R0(5)] })));
const names = both(b => Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`${b}c${i}`, `${b} - Made up ${i}`])));
const kws = both(b => Array.from({ length: 20 }, (_, i) => ({ t: `made up word ${i}`, mt: 'EXACT', ag: `${b}g${i}`, cid: `${b}c${i % 10}`, c: 40, sp: 20, o: 3, s: 90, i: 900 })));
const CACHES = Object.assign({}, A.caches, {
  adGroup: { at, d: both(b => ({ rows: agRows[b], names: names[b], groups: {}, parent: {} })) },
  srchTerm: { at, d: both(b => ({ rows: kws[b].map(k => Object.assign({ kw: k.t }, k)), names: names[b] })) },
  targeting: { at, d: both(b => ({ rows: kws[b], names: names[b] })) },
  adEntities: { at, d: both(b => ({ kw: kws[b].map((k, i) => [`${b}k${i}`, k.ag, k.cid, k.t, 'EXACT', 0.9, 'ENABLED', 0]), tg: [], neg: [], cp: Object.fromEntries(Object.entries(names[b]).map(([c, n], i) => [c, [n, i % 4 ? 'ENABLED' : 'PAUSED', 20, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101']])),
    ag: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`${b}g${i}`, [`${b}c${i % 10}`, `Group ${i}`, 0.75, 'ENABLED']])) })) },
});
['stSettled', 'stRecent'].forEach(n => { CACHES[n] = CACHES.srchTerm; });
['tgtSettled', 'tgtRecent'].forEach(n => { CACHES[n] = CACHES.targeting; });
const DOCS = Object.assign({}, A.docs, {
  'stock/SP': { m: Object.fromEntries(S.SP.map((p, i) => [sku('SP', i), i % 5 ? R0(400) : 0])), rsv: Object.fromEntries(S.SP.map((p, i) => [sku('SP', i), [i % 7 ? 0 : 60, 0]])), at: '2026-12-24T12:00:00Z' },
  'stock/CPC': { m: Object.fromEntries(S.CPC.map((p, i) => [sku('CPC', i), R0(300)])), rsv: {}, at: '2026-12-24T12:00:00Z' },
  'age/SP': { cols: ['0-90', '181-270'], rows: S.SP.slice(0, 40).map((p, i) => ({ s: sku('SP', i), i: p.a, p: p.a, n: 'x', v: 5, a: [3, 2] })) }, 'age/CPC': { cols: ['0-90'], rows: [] },
  'audit/deals': { at: 'x', chunks: 2, events: { 'Made-up Prime Day': { start: '2026-12-27', end: '2026-12-29' } }, plan: { [S.SP[1].a + '|2026-12-27']: { start: '2026-12-27', end: '2026-12-29', name: 'BD' } }, entries: [{ asin: S.SP[2].a }], imgs: {}, hda: [], hdaMin: 0 },
  'dealrows/0': { r: [{ asin: S.SP[3].a, schedule: '', type: 'BD' }] }, 'dealrows/1': { r: [{ asin: S.CPC[3].a, schedule: '', type: 'BD' }] },
  'audit/trends': { at: '2026-12-24 05:00', SP: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`2026-12-${String(i + 4).padStart(2, '0')}`, [900 + i, 40, 38, 9000, 300, 120, 12, 400]])), CPC: {} },
  'adsSettings/SP': { brandTerms: ['ridhi'], fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 25, fallbackBe: 40 }, 'config/adsApply': { on: false },
  'adsActions/one': { v: 1, brand: 'SP', kind: 'bid', status: 'review', at: Date.parse('2026-12-23T10:00:00Z'), up: 1, term: 'made up word 1', cid: 'SPc1', ag: 'SPg1', bid: { from: 0.9, to: 0.8 }, key: 'one' },
});
const health = b => ({ rows: S[b].map((p, i) => ({ asin: p.a, sku: sku(b, i), parent: p.a, title: `Made-up runner ${p.a}`, stock: 40, status: 'Active' })), parentNames: {} });

/* ---------- a page whose reads are all held (as in tests/ads-products-ahead-test.js) ---------- */
function page(o) {
  o = o || {};
  const D = database(Object.assign({}, DOCS, o.docs || {}), { open: true }), ask = [], held = [], mem = new Map(), ticks = [];
  const wait = what => new Promise(r => { ask.push(what); held.push([what, r]); });
  const baCall = q => {
    if (mem.has(q.cache)) return mem.get(q.cache);
    const p = (async () => { await wait(q.cache); if (!CACHES[q.cache]) throw new Error('nothing cached'); return { ok: true, data: copy(CACHES[q.cache]) }; })();
    mem.set(q.cache, p);
    p.catch(() => mem.delete(q.cache));
    return p;
  };
  const dbn = D.names('a'), slow = f => async p => { await wait(String(p && p.path ? p.path : p)); if (o.refuse && o.refuse(String(p), ask.filter(x => x === String(p)).length)) throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); return f(p); };
  const C = ads({ now: '2026-12-24T14:00:00Z', baCall, files: FILES, vals: { igBrand: 'ALL', dBrand: 'ALL', dFilter: '', dWeeks: '8', dPlanFilter: '', dDoneWeeks: '0', dHdaMin: '0' },
    globals: Object.assign({ TAB_NOW: o.tab || 'invguard', ME: { email: 'a@example.com', admin: true, tabs: [], brands: [] }, myBrands: () => ['SP', 'CPC'],
      window: { addEventListener() {}, removeEventListener() {}, getSelection: () => '', innerHeight: 900 } }, dbn, { getDoc: slow(dbn.getDoc), getDocs: slow(dbn.getDocs), stockSnap: b => slow(dbn.getDoc)('stock/' + b), parentName: (b, a) => ((C.PNAME[b] || {})[a] || {}).v || '' },
      { H_LOADED: false, HEALTH: { SP: { rows: [] }, CPC: { rows: [] } }, BSR: { SP: {}, CPC: {} }, BSR_WEEKS: { SP: [], CPC: [] }, BSR_LOADED: false, PNAME: {}, PNAME_LOADED: false, listRead() {}, listMustBeRead() {},
        adsLoadOn: (t, x) => { if (t === (o.tab || 'invguard')) ticks.push((x.steps || []).filter(s => s.s === 'done').length); }, adsLoadShown: () => true, adsLoadOff() {}, adsLoadSteps: (l, n) => l.map((t, i) => ({ t, s: i < n ? 'done' : i === n ? 'now' : 'wait' })) }, o.globals) });
  C.loadHealthCache = async () => { await wait('Listing Health'); C.HEALTH.SP = health('SP'); C.HEALTH.CPC = health('CPC'); C.H_LOADED = true; };
  C.loadParentNames = async () => { if (C.PNAME_LOADED) return; await wait('Product names'); C.PNAME = { SP: { [S.SP[1].a]: { v: 'Typed by hand' } }, CPC: {} }; C.PNAME_LOADED = true; };
  C.loadBsrCache = async () => { await wait('BSR'); C.BSR = both(b => ({ '2026-12-20': Object.fromEntries(S[b].slice(0, 30).map((p, i) => [p.a, { r: 900 + i }])) })); C.BSR_WEEKS = { SP: ['2026-12-20'], CPC: ['2026-12-20'] }; C.BSR_LOADED = true; };
  ['paneInvguard', 'paneDeals'].forEach(id => C.run(`$('${id}').classList.remove('hide')`));
  const answer = async pick => { for (let i = 0; i < 400; i++) { await turn(2); if (!held.length) { await turn(12); if (!held.length) return; } held.splice(pick ? pick(held.length) : 0, 1)[0][1](); } };
  const json = x => JSON.parse(C.run(`JSON.stringify(${x}, (k, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v))`) || 'null');
  return { C, D, ask, held, ticks, answer, json, run: C.run, html: id => String(C.els[id] ? C.els[id].innerHTML : '') };
}
const IG_BAD = `(IG.bad || []).map(([what, e]) => what + ': ' + e.message).join('; ')`;      // what a step could not read, in order
const flat = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().map(k => [k, flat(v[k])]) : Array.isArray(v) ? v.map(flat) : v);
const guardOf = X => JSON.stringify([X.html('igMain'), X.html('igAsOf'), X.run(IG_BAD), ...['SP', 'CPC'].map(b => flat(X.json(`(({ products, cards, boxes, forecast, lost }) => ({ products, cards, boxes, forecast, lost }))(igModel(igSources(), '${b}'))`))), flat(X.json('[WEEKLY.rows, WEEKLY.nAt, WDAY, D_EVENTS, D_PLAN, AGE, STS.SP, STS.CPC, ST_RL.items, TREND, VI.data.stock]'))]);
const guard = async (X, pick) => { X.run('ensureInvGuard()'); const p = X.run('IG.loading'); await X.answer(pick); await p; await turn(20); X.run('renderInvGuard()'); };
const n = (l, x) => l.filter(y => y === x).length;

(async () => {
  process.exitCode = 1;                                       // a page that never opens ends this process early: that is a failure too
  console.log('== 1. Inventory Guard: what is asked for, and when ==');
  const Z = page();
  Z.run('ensureInvGuard()');
  const over = Z.run('IG.loading');
  await turn(6);
  ok('as it opens: Listing Health, the Deal Calendar and Inventory Age', ['Listing Health', 'audit/deals', 'age/SP'].every(x => Z.ask.includes(x)), Z.ask);
  ok('…not yet: the weekly store or Search Term Analysis\'s reports (the stock goes first)', !Z.ask.includes('adGroup') && !Z.ask.includes('audit/weekly'), Z.ask);
  // Listing Health and the stock's own reads answered: then the rest goes out together
  while (Z.run('IG.step') < 2) { await turn(2); const i = Z.held.findIndex(x => !/^(audit\/deals|dealrows|age)/.test(x[0])); Z.held.splice(i, 1)[0][1](); await turn(4); }
  await turn(6);
  ok('…once the stock is in: the weekly store and Search Term Analysis\'s eight reports at once', ['srchTerm', 'targeting', 'adGroup', 'adEntities', 'stSettled', 'stRecent', 'tgtSettled', 'tgtRecent'].every(x => Z.ask.includes(x)) && Z.held.some(x => x[0] === 'audit/weekly'), Z.held.map(x => x[0]));
  await Z.answer();
  await over;
  await turn(20);
  Z.run('renderInvGuard()');
  ok('the review list and each brand\'s lists are read once', n(Z.ask, 'adsActions') === 1 && n(Z.ask, 'adsSettings/SP') === 1 && n(Z.ask, 'adsSettings/CPC') === 1, Z.ask);
  const first = guardOf(Z);
  ok('the page is there: products out of stock with running ads, no error', Z.html('igMain').length > 2000 && Z.run('IG.loaded') === true && Z.run(IG_BAD) === '' && Z.json(`igModel(igSources(), 'SP').boxes`).oos > 0, [Z.json(`igModel(igSources(), 'SP').boxes`), Z.run('IG.err')]);
  {
    const Y = page(), t = Y.run('staLoad()');                 // Search Term Analysis was open before
    await Y.answer();
    await t;
    await turn(10);
    Y.run('__now += 60000');
    const k = Y.ask.length;
    await guard(Y);
    const later = Y.ask.slice(k);
    ok('opened from a page that had read them a minute ago: both are read again, once', n(later, 'adsActions') === 1 && n(later, 'adsSettings/SP') === 1 && !later.includes('adGroup'), later);
  }

  console.log('== 2. the answers in any order ==');
  let bad = null;
  for (let seed = 1; seed <= 60 && !bad; seed++) {
    const R = rnd(seed), Y = page();
    await guard(Y, m => R(m));
    const no = [guardOf(Y) === first ? '' : 'the page or its figures', kept(Y.D.store) === kept(Z.D.store) ? '' : 'the saves', Y.ticks.every((v, i) => !i || v >= Y.ticks[i - 1]) && Math.max(...Y.ticks) >= 9 ? '' : 'the ticks ' + Y.ticks].filter(Boolean);
    if (no.length) bad = [seed, no];
  }
  ok('60 orders: the same page and figures, the same saves, ticks that only go up', !bad, bad);

  console.log('== 3. a store that fails ==');
  {
    const Y = page();
    Y.C.loadDeals = async () => { throw new Error('made up'); };
    Y.C.loadAgeCache = async () => { throw new Error('made up too'); };
    await guard(Y);
    ok('named in its own words and order, the rest is there', Y.run(IG_BAD) === 'the Deal Calendar: made up; Inventory Age: made up too' && Y.run('IG.loaded') === false && Y.json(`igModel(igSources(), 'SP').boxes`).oos > 0, Y.run(IG_BAD));
    const W = page({ refuse: (p, k) => p === 'adsActions' && k === 1 });
    await guard(W);
    ok('a review list that could not be read is tried again, and is there', n(W.ask, 'adsActions') === 2 && W.run('ST_RL.where') === 'fs' && W.run('ST_RL.items.length') === 1, [n(W.ask, 'adsActions'), W.run('ST_RL.where')]);
    const V = page({ refuse: (p, k) => p === 'adsSettings/SP' && k === 1 });
    await guard(V);
    ok('…and so are the lists', V.run('STS.where') === 'fs' && V.run('STS.SP.fallbackTgt') === 30, [V.run('STS.where'), V.ask.filter(x => /adsSettings/.test(x))]);
  }

  console.log('== 4. the weekly store, read by another page at that moment ==');
  {
    const Y = page({ globals: { H_LOADED: true, HEALTH: both(health) } }), other = Y.run('loadWeekly()');
    await turn(2);
    Y.held.splice(Y.held.findIndex(x => x[0] === 'audit/weekly'), 1)[0][1]();
    await turn(4);
    ok('(under way: no product is there yet)', Y.run('!!W_READING && !Object.keys(WEEKLY.rows).length'));
    Y.run('ensureInvGuard()');
    const p = Y.run('IG.loading'), mine = Y.held.splice(Y.held.findIndex(x => x[0] === 'weeklyrows'), 1)[0];
    for (let i = 0; i < 200; i++) { await turn(3); if (!Y.held.length) { await turn(12); if (!Y.held.length) break; } Y.held.shift()[1](); }   // everything else first
    mine[1]();
    await Y.answer();
    await Promise.all([other, p]);
    await turn(20);
    Y.run('renderInvGuard()');
    ok('…waited for: the same store saved, not one with only the night in it', kept(Y.D.store) === kept(Z.D.store), Y.json('Object.keys(WEEKLY.rows).length'));
  }

  console.log('== 5. the Deal Calendar ==');
  const dealsOf = X => JSON.stringify([X.html('dPlanTable'), X.html('dDoneTable'), X.html('dHdaTable'), X.html('dEventsTable'), flat(X.json('[DEALS, D_ENTRIES, D_EVENTS, D_PLAN, D_HDA, TREND]'))]);
  const deals = async (X, pick) => { const p = X.run('ensureDeals()'); await X.answer(pick); await p; await turn(10); };
  const Q = page({ tab: 'deals' }), q = Q.run('ensureDeals()');
  await turn(6);
  ok('the names, Listing Health, the BSR snapshot and the deals are asked for at once; the trends after them', ['Product names', 'Listing Health', 'BSR', 'audit/deals'].every(x => Q.ask.includes(x)) && !Q.ask.includes('audit/trends'), Q.ask);
  await Q.answer();
  await q;
  await turn(10);
  const calm = dealsOf(Q);
  ok('the page is there, each store read once', Q.html('dPlanTable').length > 500 && ['Product names', 'Listing Health', 'BSR', 'audit/deals', 'audit/trends', 'dealrows/0'].every(x => n(Q.ask, x) === 1), [Q.html('dPlanTable').length, Q.ask]);
  bad = null;
  for (let seed = 1; seed <= 40 && !bad; seed++) { const R = rnd(seed), Y = page({ tab: 'deals' }); await deals(Y, m => R(m)); if (dealsOf(Y) !== calm || !Y.ticks.every((v, i) => !i || v >= Y.ticks[i - 1])) bad = [seed, Y.ticks]; }
  ok('40 orders: the same page and figures', !bad, bad);
  const k = Q.ask.length;
  await deals(Q);
  ok('opened again: nothing is read again', Q.ask.length === k && dealsOf(Q) === calm, Q.ask.slice(k));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
