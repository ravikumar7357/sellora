/* OUR OWN TEST (never touched by the sync): last night's figures are saved BEHIND the page (24 Dec 2026), over the real files in
 * tests/ads-audit-test.js's sandbox, with made-up products and a stand-in database that holds every save until the test lets it go.
 *   node tests/ads-weekly-save-test.js
 * The first opening of the day folds last night's figures into the weekly store and saves the whole of it, one document per 60 products,
 * audit/weekly last. Product Performance used to stand on its loading screen until the last one was in (ads/ppc-organic.js wKeep).
 * What it checks:
 *   1. the page is drawn while NOT ONE document is written yet, with the same words and figures as after the save; Inventory Guard's and
 *      PPC & Organic's call (wNightly) comes back as early, with the same answer;
 *   2. what is saved: every product once, in the same order, audit/weekly last with the stamps; nothing new: nothing saved;
 *   3. a save holds ONE moment: figures that change while it is on its way (Refresh) are not mixed in, their own save comes after it, whole;
 *   4. the tab closed after any number of documents: the next opening ends with the very store the whole save would have left;
 *   5. two people (or two tabs) at the same time, their saves and reads mixed in 60 ways: the same store again;
 *   6. a save refused, at once or half way: the page stands, nobody is told anything new, the next save goes through;
 *   7. leaving while it saves: the browser asks; not before it, not after it, and not when nothing is saved. */
'use strict';
const { ads } = require('./ads-audit-test.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra) || '').slice(0, 700) : '')); } };
const turn = async n => { for (let i = 0; i < (n || 6); i++) await new Promise(r => setImmediate(r)); };
const copy = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const NOW = '2026-12-24T14:00:00Z', TODAY = '2026-12-24';
const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const WEEKS = Array.from({ length: 26 }, (_, i) => add('2026-12-20', -7 * (25 - i)));
const rnd = seed => { let s = seed >>> 0 || 1; return n => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor(s / 4294967296 * n); }; };

/* ---------- a made-up account ---------- */
// { docs: the store as the night before left it, caches: last night's five } — n products, the last `more` of them new since last night
function account(seed, n, more) {
  const R = rnd(seed), P = Array.from({ length: n + more }, (_, i) => ({ a: 'B0' + String(seed % 100).padStart(2, '0') + String(i).padStart(6, '0'), b: R(3) ? 'SP' : 'CPC' })), old = P.slice(0, n);
  const money = () => R(900000) / 100;
  const rows = {};
  old.forEach(p => { rows[p.a] = { brand: p.b, weeks: Object.fromEntries(WEEKS.slice(0, 25).filter(() => R(9)).map(w => [w, { u: R(90), rev: money(), clicks: R(400), spend: money() / 9, adOrders: R(20), adSales: money() / 3, sessions: R(900), pv: R(1200), bbv: R(800) }])) }; });
  const docs = { 'audit/weekly': { chunks: Math.ceil(n / 60) || 1, n, weeks: WEEKS.slice(0, 25), at: '2026-12-23 05:12', adAt: '2026-12-23 06:02', nAt: { weekly: '2026-12-23 05:12', adsAsin: '2026-12-23 06:02', sessions: '2026-12-23 07:20' }, doneWeeks: { ['SP|' + WEEKS[3]]: 1 }, pending: [], adDone: { 'SP|a|b': 1 }, check: null, by: 'night@example.com', saved: 'before' },
    'audit/weeklylog': { entries: [{ date: '2026-12-01', asin: P[0].a, type: 'Price', what: 'made up' }] } };
  for (let i = 0; i * 60 < n; i++) docs['weeklyrows/' + i] = { r: Object.fromEntries(old.slice(i * 60, i * 60 + 60).map(p => [p.a, rows[p.a]])) };
  const by = (keys, f, some) => { const d = { SP: {}, CPC: {} }; P.forEach(p => { if (some && !R(some)) return; const o = {}; keys.forEach(k => { if (R(8)) o[k] = f(); }); if (Object.keys(o).length) d[p.b][p.a] = o; }); return d; };
  const days = Array.from({ length: 45 }, (_, i) => add(TODAY, i - 45)), ad = () => [R(9000), R(300), money() / 9, R(20), money() / 3];
  // (one week of Ridhi did not pass the night's cross-check: it stays as it was)
  const caches = { weekly: { at: '2026-12-24 05:12', check: { bad: seed % 2 ? [{ brand: 'SP', wk: WEEKS[20] }] : [] }, rows: by(WEEKS, () => [R(90), money()]) }, adsAsin: { at: '2026-12-24 06:02', d: by(WEEKS.slice(9), ad, 5) },
    sessions: { at: '2026-12-24 07:20', d: by(WEEKS.slice(12, 25), () => (R(2) ? [R(900), R(1200), R(800)] : [R(900), R(1200)])) }, dailyAsin: { at: '2026-12-24 05:12', from: days[0], d: by(days, () => [R(12), money() / 7]) }, adsAsinDay: { at: '2026-12-24 06:02', d: by(days, ad, 5) } };
  return { P, docs, caches };
}

/* ---------- the stand-in database: every save waits in `held` until go() lets it through (o.open: they go through by themselves) ---------- */
function database(docs, o) {
  o = o || {};
  const store = copy(docs), D = { store, held: [], log: [], asked: [], refuse: null, open: !!o.open };
  const snap = p => { const v = copy(store[p]); return { id: p.split('/').pop(), exists: () => v !== undefined, data: () => v }; };
  D.go = async n => { for (let i = 0; i < (n === undefined ? Infinity : n) && D.held.length; i++) { D.held.shift()(); await turn(2); } };
  // the page's own names for it; who: whose page (in the log); read: waits a moment before a read is answered (5.)
  D.names = (who, read) => ({
    db: {}, doc: (_, ...p) => p.join('/'), collection: (_, ...p) => p.join('/'), serverTimestamp: () => 'now',
    getDoc: async p => { D.asked.push(p); if (read) await read(); return snap(p); },
    getDocs: async c => { D.asked.push(c + '/*'); if (read) await read(); const list = Object.keys(store).filter(p => p.startsWith(c + '/')).map(snap); return { docs: list, forEach: f => list.forEach(f) }; },
    setDoc: async (p, v) => {
      const text = JSON.stringify(v);                       // as it goes out over the line: the moment of the call
      if (!D.open) await new Promise(r => { D.held.push(r); });
      if (D.gone && D.gone.has(who)) return new Promise(() => {});   // that tab was closed
      if (D.refuse && D.refuse(p)) throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
      store[p] = JSON.parse(text);
      D.log.push({ who, p, text });
    },
  });
  return D;
}

/* ---------- a page ---------- */
function open(D, caches, o) {
  o = o || {};
  const leave = new Set(), C = ads({ now: o.now || NOW, baCall: async q => { if (o.read) await o.read(); if (!q || !caches[q.cache]) throw new Error('nothing cached'); return { ok: true, data: copy(caches[q.cache]) }; },
    vals: { wBrand: 'ALL', wView: 'asin', wMetric: 'sales', wWeeks: '13', wFilter: '', wScope: '2' },
    globals: Object.assign({ H_LOADED: true, TAB_NOW: 'ppcn', ME: { email: (o.who || 'a') + '@example.com', admin: true, tabs: ['ppcn', 'weekly'], brands: [] },
      window: { addEventListener: (t, f) => { if (t === 'beforeunload') leave.add(f); }, removeEventListener: (t, f) => { if (t === 'beforeunload') leave.delete(f); }, getSelection: () => '', scrollTo() {}, innerHeight: 900 } }, D.names(o.who || 'a', o.read), o.globals) });
  const json = x => JSON.parse(C.run(`JSON.stringify(${x})`) || 'null');
  return { C, run: C.run, json, pane: () => String(C.els.panePpcn ? C.els.panePpcn.innerHTML : ''),
    // would the browser ask before the tab is closed?
    asks: () => { let n = 0; leave.forEach(f => { const e = { preventDefault() { n++; } }; f(e); }); return n > 0; } };
}
const loaded = X => /class="px-tw/.test(X.pane()) && !/Loading the PPC figures/.test(X.pane()) && X.run('!pxWaiting()');
const rowsOf = store => Object.keys(store).filter(p => /^weeklyrows\//.test(p)).sort((a, b) => a.split('/')[1] - b.split('/')[1]).slice(0, store['audit/weekly'].chunks).map(p => store[p].r);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// The store without who saved it and when, and without the order of a product's weeks and of a week's figures: a second folding of the same night
// can write them in another order (a figure is taken out and put back), which means nothing. The products and the documents keep theirs.
const flat = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().map(k => [k, flat(v[k])]) : v);
const kept = store => { const s = copy(store); delete s['audit/weekly'].by; delete s['audit/weekly'].saved; return JSON.stringify(Object.keys(s).sort().map(k => [k, s[k].r ? Object.entries(s[k].r).map(([a, r]) => [a, flat(r)]) : flat(s[k])])); };
const alike = (a, b) => JSON.stringify(flat(a)) === JSON.stringify(flat(b));

module.exports = { account, database, open, turn, copy, kept, WEEKS, rnd };
if (require.main === module) (async () => {
  process.exitCode = 1;                                       // a page that never opens ends this process early: that is a failure too
  const A = account(7, 230, 25);                              // 255 products: 5 documents (4 the night before)
  let whole = '';                                             // the store a save that ran to its end leaves
  console.log('== 1. the page first, the save after ==');
  {
    const D = database(A.docs), X = open(D, A.caches);
    const opening = X.run('ensurePpcn()');
    await turn(60);
    ok('the page is drawn, its loading screen gone, and not one document is written yet', loaded(X) && D.log.length === 0 && D.held.length === 1, { loaded: loaded(X), written: D.log.length, waiting: D.held.length });
    ok('…its opening is over (nothing still waits for the save)', await Promise.race([opening.then(() => true), turn(5).then(() => false)]));
    const first = X.pane(), mem = X.run('JSON.stringify([WEEKLY, WDAY])');
    await D.go();
    X.run('pxRender()');
    ok('…every word and figure on it is the one it has once the save is over', X.pane() === first && first.length > 5000 && X.run('JSON.stringify([WEEKLY, WDAY])') === mem, first.length);
    ok('the figures are last night\'s, not the stored ones of the night before', X.run('WEEKLY.nAt.weekly') === '2026-12-24 05:12' && X.run('Object.keys(WDAY.rows).length') > 200);

    console.log('== 2. what is saved ==');
    const order = D.log.map(x => x.p), all = Object.assign({}, ...rowsOf(D.store)), m = D.store['audit/weekly'];
    ok('255 products in 5 documents, one after the other, audit/weekly last', order.join() === 'weeklyrows/0,weeklyrows/1,weeklyrows/2,weeklyrows/3,weeklyrows/4,audit/weekly', order);
    ok('…every product once, the very figures the page holds, in the same order', Object.keys(all).length === 255 && rowsOf(D.store).reduce((n, r) => n + Object.keys(r).length, 0) === 255 && same(all, X.json('WEEKLY.rows')));
    ok('…60 products a document, the rest in the last', rowsOf(D.store).map(r => Object.keys(r).length).join() === '60,60,60,60,15');
    ok('…audit/weekly: its fields, the count, the stamps of the three caches, who and when', Object.keys(m).join() === 'chunks,n,weeks,at,adAt,nAt,doneWeeks,pending,adDone,check,by,saved' && m.chunks === 5 && m.n === 255
      && same(m.nAt, { weekly: '2026-12-24 05:12', adsAsin: '2026-12-24 06:02', sessions: '2026-12-24 07:20' }) && m.at === '2026-12-24 05:12' && m.adAt === '2026-12-24 06:02' && m.by === 'a@example.com' && m.saved === 'now', m);
    whole = kept(D.store);
    const Y = open(D, A.caches, { who: 'b' });
    await Y.run('ensurePpcn()');
    await turn(20);
    ok('the next opening finds the night already in: nothing is saved again, the same page', D.log.length === 6 && !D.held.length && loaded(Y) && !Y.asks() && same(Y.json('[WEEKLY.rows, WDAY]'), X.json('[WEEKLY.rows, WDAY]')));

    for (const [name, code, done] of [['Inventory Guard\'s call', 'wNightly()', r => r === '2026-12-24 05:12'], ['PPC & Organic (the old view)', 'ensureWeekly()', (r, Z) => Z.C.els.wMsg.textContent === 'Up to date — nightly run of 2026-12-24 05:12.']]) {
      const E = database(A.docs), Z = open(E, A.caches, { globals: { TAB_NOW: 'weekly' } });
      await Z.run('loadWeekly()');
      const r = await Promise.race([Z.run(code), turn(60).then(() => 'still waiting')]);
      ok(`${name}: back before the first document is written, with the same answer and figures`, E.log.length === 0 && done(r, Z) && same(Z.json('[WEEKLY, WDAY]'), JSON.parse(mem)), [r, E.log.length]);
      await E.go();
      ok('…and the same store after it', kept(E.store) === whole);
    }
  }

  console.log('== 3. a save holds one moment ==');
  {
    const D = database(A.docs), X = open(D, A.caches);
    await X.run('ensurePpcn()');
    await turn(5);
    const at = X.run('JSON.stringify(WEEKLY.rows)');
    await D.go(2);
    // Refresh, meanwhile: every product's sales are replaced and the store saved
    X.run(`Object.values(WEEKLY.rows).forEach(r => Object.values(r.weeks).forEach(c => { c.rev = 1; c.u = 1; })); WEEKLY.at = 'refreshed'; globalThis.again = saveWeekly()`);
    await turn(5);
    ok('Refresh while it saves: its own save waits its turn', D.held.length === 1 && D.log.length === 2);
    await D.go(4);
    ok('…the first one is whole and holds the figures of its own moment, none of the new ones', D.log.length === 6 && D.log[5].p === 'audit/weekly' && JSON.stringify(Object.assign({}, ...D.log.slice(0, 5).map(x => JSON.parse(x.text).r))) === at && JSON.parse(D.log[5].text).at === '2026-12-24 05:12');
    await D.go();
    await X.run('again');
    ok('…then the new one, whole: the store ends with the newest figures', D.log.length === 12 && D.store['audit/weekly'].at === 'refreshed' && same(Object.assign({}, ...rowsOf(D.store)), X.json('WEEKLY.rows')) && /"rev":1,/.test(JSON.stringify(D.store['weeklyrows/0'])));
  }

  console.log('== 4. the tab closed before the save is over ==');
  {
    const bad = [], mixed = [];
    for (let k = 0; k <= 6; k++) {
      const D = database(A.docs), X = open(D, A.caches);
      await X.run('ensurePpcn()');
      await D.go(k);
      D.gone = new Set(['a']);
      await D.go();
      if (k < 6 && !same(D.store['audit/weekly'], A.docs['audit/weekly'])) mixed.push(k);
      const Y = open(D, A.caches, { who: 'b' });
      await Y.run('ensurePpcn()');
      await D.go();
      if (kept(D.store) !== whole || !loaded(Y) || Y.pane() !== X.pane() || !alike(Y.json('({ r: WEEKLY.rows, n: WEEKLY.nAt, d: WDAY })'), X.json('({ r: WEEKLY.rows, n: WEEKLY.nAt, d: WDAY })'))) bad.push(k);
    }
    ok('after 0, 1, 2, 3, 4 or 5 of the 6 documents, the stored stamps are still the old ones', !mixed.length, mixed);
    ok('…so the next opening folds the night in again: the same page and the very store the whole save leaves', !bad.length, bad);
  }

  console.log('== 5. two at the same time ==');
  {
    const bad = [], B = account(8, 130, 12), one = database(B.docs, { open: true }), Z = open(one, B.caches);   // 142 products: 3 documents
    await Z.run('ensurePpcn()');
    await Z.run('saveWeekly()');
    for (let s = 1; s <= 60; s++) {
      const R = rnd(s * 977), D = database(B.docs), waits = [];
      const read = () => new Promise(r => { waits.push(r); });
      const X = open(D, B.caches, { read }), Y = open(D, B.caches, { who: 'b', read });
      const start = R(40);                                    // the second one opens this many steps later
      let y = null;
      const x = X.run('ensurePpcn()');
      for (let i = 0; i < 4000; i++) {
        if (i === start) y = Y.run('ensurePpcn()');
        await turn(1);
        const all = [...waits.map((f, n) => [waits, n]), ...D.held.map((f, n) => [D.held, n])];
        if (!all.length) { if (y) { await turn(4); if (!waits.length && !D.held.length) break; } continue; }
        const [list, n] = all[R(all.length)];
        list.splice(n, 1)[0]();
      }
      await Promise.all([x, y]);
      if (kept(D.store) !== kept(one.store) || !loaded(X) || !loaded(Y) || X.pane() !== Y.pane() || X.pane() !== Z.pane()) bad.push(s);
    }
    ok('60 ways of mixing their reads and saves: both see the same page, and the store is the one a single opening leaves', !bad.length, bad);
  }

  console.log('== 6. a save that is refused ==');
  {
    const lost = [];
    const note = e => lost.push(String(e));
    process.on('unhandledRejection', note);
    for (const [name, no, n] of [['at once (an account that may only read)', () => true, 0], ['half way', p => p === 'weeklyrows/2', 2]]) {
      const D = database(A.docs), X = open(D, A.caches);
      D.refuse = no;
      await X.run('ensurePpcn()');
      const first = X.pane();
      await D.go();
      await turn(10);
      X.run('pxRender()');
      ok(`${name}: the page stands as it was, no word about it, and nothing more is written`, loaded(X) && X.pane() === first && !/not saved|permission/i.test(first) && D.log.length === n && !X.asks(), D.log.length);
      ok('…the stored stamps are the old ones: the next opening does it again', same(D.store['audit/weekly'], A.docs['audit/weekly']));
      D.refuse = null;
      D.open = true;
      await X.run('saveWeekly()');
      ok('…a save after it goes through, whole', kept(D.store) === whole);
      D.refuse = () => true;
      ok('…and one that somebody waits for (Refresh) still hears of a refusal', await X.run('saveWeekly()').then(() => false, e => e.code === 'permission-denied'));
    }
    await turn(10);
    process.off('unhandledRejection', note);
    ok('no error is left unhandled', !lost.length, lost);
  }

  console.log('== 7. leaving while it saves ==');
  {
    const D = database(A.docs), X = open(D, A.caches);
    ok('before anything is saved the browser does not ask', !X.asks());
    await X.run('ensurePpcn()');
    ok('while it saves, it does', X.asks());
    await D.go(5);
    ok('…until the last document', X.asks());
    await D.go();
    await turn(5);
    ok('…and not any more once it is over', !X.asks() && D.log.length === 6);
    D.open = true;
    const wait = X.run('saveWeekly()');
    ok('a save that a person waits for (Refresh) is as before: the browser does not ask', !X.asks());
    await wait;
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
