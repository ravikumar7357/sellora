/* OUR OWN TEST (never touched by the sync): last night's figures are saved BEFORE anybody opens a page (25 Dec 2026): what the server's timer `weeksave` makes
 * with the page's own code (scripts/night-weekly.js), held against what a page saves. Over the made-up account, database and page of
 * ads-weekly-save-test.js, unchanged. When the timer runs, and how it writes, is backend/test/vishesh-week-save.test.ts.
 *   SAME      started as the backend starts it: the very store the first page of the day would leave; nothing newer, nothing to save
 *   AFTER     pages opened after it: the same words and figures, and not one save; also when a page's own read of the products fails
 *   MIXED     a page and the timer at the same time, their reads and saves mixed in 90 ways: no older week lost, and the same store in the end
 *   CUT OFF   the save ended after any number of documents, or one of them never got there: the next look, or the next page, leaves the same store
 *   ALONE     a store that is not whole is left alone, and so is one whose reports are older or empty
 *   LOOKED    a figure, week or product that came out changed without a new report for it: found, each of them
 * Nothing is sent anywhere.
 *   node tests/ads-week-save-test.js */
'use strict';
const path = require('path'), { pathToFileURL } = require('url');
const { account, database, open, turn, copy, kept, WEEKS, rnd } = require('./ads-weekly-save-test.js');
const { weeklyRun, weeklyWrong, REPORTS } = require('../scripts/night-weekly.js');
const FRONT = path.join(__dirname, '..'), NOW = Date.parse('2026-12-24T14:00:00Z');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra) || '').slice(0, 700) : '')); } };
const text = x => (x === undefined ? null : JSON.stringify(x));

/* ---------- the backend's side, small: it reads the store, has the sums made, reads again, saves (audit/weekly last) ---------- */
const read = async names => { const m = await names.getDoc('audit/weekly'), rows = []; (await names.getDocs('weeklyrows')).forEach(d => rows.push({ id: d.id, data: d.data() })); return { meta: m.data(), rows }; };
const answer = (s, caches) => async (what, name) => (what === 'cache' ? text(caches[name]) : what === 'doc' ? text(s.meta) : text(s.rows));
/** → 'saved', 'nothing', or 'waits' (somebody was saving). o: { read: a test's own gate, run } */
async function server(D, caches, o) {
  o = o || {};
  const names = D.names('server', o.read), s = await read(names), r = await (o.run || (ans => weeklyRun({ front: FRONT, now: () => NOW, ask: ans })))(answer(s, caches));
  if (!r.meta) return 'nothing';
  if (o.read) await o.read();
  if (JSON.stringify(await read(names)) !== JSON.stringify(s)) return 'waits';
  for (const [i, p] of r.parts.entries()) await names.setDoc('weeklyrows/' + i, p);
  if (((await names.getDoc('audit/weekly')).data() || {}).saved !== (s.meta || {}).saved) return 'waits';
  await names.setDoc('audit/weekly', r.meta);
  return 'saved';
}
const visit = async (D, caches, o, code) => { const X = open(D, caches, o); await X.run(code || 'ensurePpcn()'); await turn(20); return X; };
const products = store => Object.assign({}, ...Array.from({ length: store['audit/weekly'].chunks }, (_, i) => (store['weeklyrows/' + i] || { r: {} }).r));
/** Older ads figures (weeks before the ones a report still has) that are gone or changed. The account's ads report starts at the tenth week. */
function lost(was, is) { const a = products(was), b = products(is); let n = 0; for (const [p, r] of Object.entries(a)) for (const [w, c] of Object.entries(r.weeks)) if (w < WEEKS[9]) for (const f of REPORTS.adsAsin) if (f in c && (((b[p] || {}).weeks || {})[w] || {})[f] !== c[f]) n++; return n; }

if (require.main === module) (async () => {
  process.exitCode = 1;                                       // a run that never ends the sums ends this process early: that is a failure too
  const A = account(7, 230, 25), one = database(A.docs, { open: true }), first = await visit(one, A.caches), whole = kept(one.store), pane = first.pane();
  const after = async () => { const D = database(A.docs, { open: true }); await server(D, A.caches); D.log.length = 0; return D; };

  console.log('== SAME: as the backend starts it ==');
  {
    const { runWeekly, pageDir } = await import(pathToFileURL(path.join(FRONT, '..', 'backend', 'src', 'modules', 'ads', 'timers', 'page-run.ts')));
    const run = ans => runWeekly({ dir: pageDir(), answer: ans }), D = database(A.docs, { open: true }), r = [];
    // started as the backend starts it, it goes by the real clock, and the weeks on show move on every Sunday: the page it is held against is opened
    // today too, once before and once after it (a week may begin in between). Every other part here has the made-up account's own day.
    const today = async () => { const T = database(A.docs, { open: true }); await visit(T, A.caches, { now: new Date().toISOString() }); return kept(T.store); }, before = await today();
    const did = await server(D, A.caches, { run: async ans => { r.push(await run(ans)); return r[0]; } });
    ok('the store it saves is the one the first page of the day leaves, to the last figure', did === 'saved' && [before, await today()].includes(kept(D.store)) && lost(A.docs, D.store) === 0, did);
    ok('255 products (25 new) in 5 documents, audit/weekly last', r[0].was === 230 && r[0].n === 255 && D.log.map(x => x.p).join() === 'weeklyrows/0,weeklyrows/1,weeklyrows/2,weeklyrows/3,weeklyrows/4,audit/weekly', D.log.map(x => x.p));
    const m = D.store['audit/weekly'], p = one.store['audit/weekly'];
    ok('…with the stamps of the three reports, saved by no person, everything else as the page writes it', JSON.stringify(m.nAt) === JSON.stringify(r[0].from) && m.by === 'server' && Object.keys(m).join() === Object.keys(p).join() && /^\d{4}-\d\d-\d\dT.*Z$/.test(m.saved), m);
    ok('it reads the store and the three reports, nothing else', r[0].asked.slice().sort().join() === 'cache adsAsin,cache sessions,cache weekly,doc audit/weekly,list weeklyrows', r[0].asked);
    ok('the next look finds nothing newer: nothing to save', (await server(D, A.caches, { run })) === 'nothing' && D.log.length === 6);
    const e = await run(async () => { throw new Error('the database is away'); }).then(() => '', x => x.message);
    ok('a read that fails is said, and nothing comes back', /the database is away/.test(e), e);
  }

  console.log('== AFTER: the pages of that day ==');
  {
    const D = await after(), X = await visit(D, A.caches);
    ok('Product Performance: every word and figure as if a page had saved the night, and not one save', X.pane() === pane && pane.length > 5000 && D.log.length === 0 && !X.asks(), [X.pane().length, D.log.length]);
    const Y = await visit(D, A.caches, { who: 'b', globals: { TAB_NOW: 'weekly' } }, 'loadWeekly().then(() => ensureWeekly())');
    ok('PPC & Organic, Inventory Guard: the same figures, not one save', D.log.length === 0 && Y.run('JSON.stringify([WEEKLY.rows, WDAY])') === first.run('JSON.stringify([WEEKLY.rows, WDAY])'));
    for (const [name, bad] of [['the products do not come', p => p.startsWith('weeklyrows')], ['one part of them does not come', p => p === 'weeklyrows/*' || p === 'weeklyrows/2']]) {
      const E = await after(), n = E.names('a'), no = p => { if (bad(p)) throw Object.assign(new Error('Failed to get document because the client is offline.'), { code: 'unavailable' }); }, was = kept(E.store);
      await visit(E, A.caches, { globals: { getDoc: async p => { no(p); return n.getDoc(p); }, getDocs: async c => { no(c + '/*'); return n.getDocs(c); } } });
      ok(`a page where ${name}: it saves nothing, the store stays`, E.log.length === 0 && kept(E.store) === was);
    }
    // the night after: only what is new
    const C = copy(A.caches); C.sessions.at = '2026-12-25 07:20'; Object.values(C.sessions.d.SP)[0][WEEKS[20]] = [777, 888, 999];
    const F = await after(), G = database(F.store, { open: true });
    await visit(F, C); const did = await server(G, C);
    ok('one report of the next night: again the store a page leaves', did === 'saved' && kept(F.store) === kept(G.store) && JSON.stringify(G.store).includes('"sessions":777'));
  }

  console.log('== MIXED: a page and the timer at the same time ==');
  {
    const B = account(8, 130, 12), ref = database(B.docs, { open: true }); await visit(ref, B.caches); const want = kept(ref.store), t = { runs: 0, lost: 0, other: 0, waited: 0, failed: 0 };
    for (let s = 1; s <= 90; s++) {
      const R = rnd(s * 977 + 13), D = database(B.docs), waits = [], gate = () => new Promise(r => { waits.push(r); }), at = R(60), runs = [];
      const todo = [[0, 'page'], [at, 'server']].concat(s % 3 ? [] : [[R(60), 'page']]).map(x => (s % 2 ? x : [x[1] === 'server' ? 0 : R(60), x[1]])).sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < 5000; i++) {
        while (todo.length && todo[0][0] <= i) { const w = todo.shift()[1]; runs.push((w === 'server' ? server(D, B.caches, { read: gate }).then(x => { if (x === 'waits') t.waited++; }) : visit(D, B.caches, { who: 'p' + i, read: gate })).catch(() => { t.failed++; })); }
        await turn(1);
        const n = waits.length + D.held.length;
        if (!n) { if (todo.length) continue; await turn(5); if (!waits.length && !D.held.length) break; continue; }
        const k = R(n); (k < waits.length ? waits.splice(k, 1) : D.held.splice(k - waits.length, 1))[0]();
      }
      await Promise.all(runs);
      D.open = true; await server(D, B.caches); await visit(D, B.caches);           // the next look, the next page
      t.runs++; if (lost(B.docs, D.store)) t.lost++; if (kept(D.store) !== want) t.other++;
    }
    ok('mixed in 90 ways: no older week lost, and always the same store in the end', t.runs === 90 && !t.lost && !t.other && !t.failed, t);
    ok('…in some of them somebody was saving, and the timer stood back', t.waited > 5, t);
  }

  console.log('== CUT OFF: the save ended half way ==');
  for (let k = 0; k <= 5; k++) {
    const res = [];
    for (const next of ['timer', 'page']) {
      const D = database(A.docs); D.gone = new Set(); const s = server(D, A.caches);
      for (let i = 0; i < 400 && !(D.log.length === k && D.held.length); i++) { await turn(1); if (D.log.length < k) await D.go(1); }
      D.gone.add('server'); await D.go(); D.gone.clear(); s.catch(() => {});
      const old = D.log.length === k && D.store['audit/weekly'].nAt.weekly === '2026-12-23 05:12';
      D.open = true; if (next === 'timer') await server(D, A.caches); else await visit(D, A.caches);
      res.push(old && kept(D.store) === whole);
    }
    ok(`after ${k} of 6 documents: the old stamps stand; the next look, or the next page, leaves the whole store`, res.join() === 'true,true', res);
  }

  for (let k = 0; k < 5; k++) {                               // one document never filed: the timer puts the old audit/weekly back (week-save.ts)
    const res = [], p = 'weeklyrows/' + k, was = A.docs[p];
    for (const next of ['timer', 'page']) {
      const D = await after(); D.store['audit/weekly'] = copy(A.docs['audit/weekly']); if (was) D.store[p] = copy(was); else delete D.store[p];
      if (next === 'timer') await server(D, A.caches); else await visit(D, A.caches);
      res.push(kept(D.store) === whole);
    }
    ok(`${p} never got there: the next look, or the next page, leaves the whole store`, res.join() === 'true,true', res);
  }

  console.log('== ALONE: a store it must not save over ==');
  {
    const tryIt = async (docs, caches) => { const D = database(docs, { open: true }), was = JSON.stringify(D.store), r = await server(D, caches || A.caches).catch(e => e.message); return [r, D.log.length === 0 && JSON.stringify(D.store) === was]; };
    const but = f => { const s = copy(A.docs); f(s); return s; }, night = f => { const c = copy(A.caches); f(c); return c; };
    for (const [name, docs, says] of [['one part is missing', but(s => { delete s['weeklyrows/1']; }), /weeklyrows\/1 of 4 is not there/], ['a part lost some products', but(s => { const r = s['weeklyrows/1'].r; Object.keys(r).slice(0, 3).forEach(k => delete r[k]); }), /holds 227 products and should hold 230/],
      ['there is no store', but(s => { Object.keys(s).forEach(k => delete s[k]); }), /no weekly store yet/]]) { const [r, left] = await tryIt(docs); ok(name + ': it says so and saves nothing', says.test(r) && left, r); }
    const D = await after();
    for (const [name, c] of [['the reports of an older night come back', night(x => { x.weekly.at = '2026-12-22 05:12'; x.adsAsin.at = '2026-12-23 06:02'; delete x.sessions; Object.values(x.weekly.rows.SP).forEach(r => Object.keys(r).forEach(w => { r[w] = [1, 1]; })); })],
      ['new reports without a figure in them', night(x => { x.sessions = { at: '2026-12-25 07:20', d: {} }; x.adsAsin = { at: '2026-12-25 06:02', d: { SP: {}, CPC: {} } }; })]]) { const [r, left] = await tryIt(D.store, c); ok(name + ': nothing is saved', r === 'nothing' && left, r); }
    const wait = [{ id: 'r1', brand: 'SP', from: WEEKS[3], to: WEEKS[4] }], E = database(but(s => { s['audit/weekly'].pending = wait; }), { open: true });
    ok('ads reports that a page still waits for stay on their list', (await server(E, A.caches)) === 'saved' && JSON.stringify(E.store['audit/weekly'].pending) === JSON.stringify(wait), E.store['audit/weekly'].pending);
    // the page's code asks for something new: said, not guessed at
    const { page } = require('../scripts/night-run.js'), { MAY } = require('../scripts/night-weekly.js'), P = page({ front: FRONT, now: () => NOW, may: MAY, ask: async () => null });
    await P.run('getDoc(doc(db, \'audit\', \'costs\')).catch(() => null)').catch(() => null);
    ok('a document outside its list is not even asked for', P.failed.size + P.missing.length > 0, [[...P.failed.values()], P.missing]);
  }

  console.log('== LOOKED: what came out, held against what was there ==');
  {
    const D = await after(), was = { meta: A.docs['audit/weekly'], rows: products(A.docs) }, is = () => copy({ meta: D.store['audit/weekly'], rows: products(D.store) }), news = { weekly: A.caches.weekly, adsAsin: A.caches.adsAsin, sessions: A.caches.sessions };
    ok('a night as it should be: nothing wrong', weeklyWrong(was, is(), news) === '', weeklyWrong(was, is(), news));
    const some = (f, w) => Object.keys(was.rows).find(a => ((was.rows[a].weeks[w] || {})[f]) !== undefined), a1 = some('clicks', WEEKS[2]), a2 = some('u', WEEKS[20]), old = WEEKS[2];
    // (account 7: Ridhi's week 21 did not pass the night's cross-check, so its sales stay)
    const sp = Object.keys(was.rows).find(a => was.rows[a].brand === 'SP' && (was.rows[a].weeks[WEEKS[20]] || {}).u !== undefined);
    for (const [name, says, f] of [
      ['a product gone', /product is gone/, x => { delete x.rows[a1]; }], ['a week gone', /week is gone/, x => { delete x.rows[a1].weeks[old]; }], ['an older ads figure gone', /figure changed .* clicks/, x => { delete x.rows[a1].weeks[old].clicks; }],
      ['…one changed', /figure changed .* spend/, x => { x.rows[some('spend', old)].weeks[old].spend = 0.01; }], ['…one that was never there', /figure changed .* extra/, x => { x.rows[a2].weeks[WEEKS[20]].extra = 1; }],
      ['sales of a week that did not pass the cross-check', /figure changed .* u$/, x => { x.rows[sp].weeks[WEEKS[20]].u += 1; }], ['a product of another brand', /changed its brand/, x => { x.rows[a1].brand = x.rows[a1].brand === 'SP' ? 'CPC' : 'SP'; }],
      ['the count wrong', /count of products/, x => { x.meta.n--; }], ['a stamp wrong', /stamp of adsAsin/, x => { x.meta.nAt.adsAsin = '2026-12-23 06:02'; }], ['the list of ads reports changed', /changed its adDone/, x => { x.meta.adDone = {}; }], ['a collected week unmarked', /no longer marked/, x => { x.meta.doneWeeks = {}; }],
    ]) { const x = is(); f(x); const w = weeklyWrong(was, x, news); ok(name + ': found', says.test(w), w); }
    const quiet = is(); quiet.meta.nAt.sessions = was.meta.nAt.sessions;
    ok('sessions that changed though their report is not a new one: found', /figure changed .* (sessions|pv|bbv)/.test(weeklyWrong(was, quiet, { ...news, sessions: null })));
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAIL the test itself stopped: ' + (e && e.stack)); process.exit(1); });
