/* INVENTORY AGE, "Refresh both brands" (24 Dec 2026): Amazon's stock report is shared for 30 minutes (backend: modules/inventory/share.ts).
 * The real Refresh handler and saveAgeCache, cut out of src/app/inventory/inventory-age.js and run against a stub page:
 *   the snapshot wears the time Amazon was asked, on the page and as saved; a shared report is named in the message line; an answer
 *   without a time (old Apps Script) is stamped now, as before; a brand that fails is said, and the other one still lands;
 *   new figures that could not be saved stay on the page, and it says so; a kept snapshot that could not be read is told apart from none (2 Jan 2027);
 *   every SKU is saved while there is room, and when some do not fit the page knows how many (2 Jan 2027);
 *   a report with no rows is never drawn or saved: the last good figures and their time stay, and the page says why (2 Jan 2027).
 * And the other four pages: Listing Health, Forecast and Parent Performance get their report through pollReport and save it with
 * saveStockDoc (core/stock-doc.js); Variation Insights keeps it in memory (vinsStockFresh). Each wears the time Amazon was asked.
 *   node tests/sellora-stock-report-test.js */
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra === undefined ? '' : ' — ' + JSON.stringify(extra))); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'inventory', 'inventory-age.js'), 'utf8').replace(/\r\n/g, '\n');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); if (a < 0 || b < 0) throw new Error('not found: ' + from); return src.slice(a, b); };
const code = cut('// A kept snapshot that could not be read', '// Called when the tab opens') + cut('/* ----- Refresh (both brands) ----- */', '// Toolbar events');

/** One press of Refresh. create: what the backend answers to age:create, per brand (an Error = the call fails); had: the snapshots on
 *  the page before it; done: what age:poll answers for a brand in place of a report with one SKU. */
async function press(create, { had = {}, done = {}, save = null, unread = {} } = {}) {
  const S = { saved: {}, msg: null, draws: 0, polls: [], go: { disabled: false, textContent: 'Refresh both brands', innerHTML: '' } };
  const AGE = { SP: null, CPC: null, ...had };
  const env = {
    AGE, AGE_LOADED: false, BRAND_NAME: { SP: 'Ridhi', CPC: 'CPC' }, db: {},
    $: () => S.go, doc: (db, c, id) => c + '/' + id, serverTimestamp: () => 'SERVER TIME',
    setDoc: async (ref, data) => { S.was = S.draws; if (save) throw save; S.saved[ref] = data; },
    saveErrWhy: e => e.message, pkUnreadWhy: e => e.message, getDoc: async ref => { throw new Error('not asked here: ' + ref); },
    ageMsg: (t, bad) => { S.msg = { t, bad: !!bad }; }, renderAge: () => { S.draws++; },
    setTimeout: f => f(),                                                             // no waiting between two polls
    baCall: async q => {
      if (q.age === 'create') { const a = create[q.brand]; if (a instanceof Error) throw a; return a; }
      S.polls.push(q.brand + ' ' + q.id);
      if (done[q.brand]) return done[q.brand];
      return { status: 'done', ageCols: ['inv-age-0-to-90-days'], rows: [{ sku: q.brand + '-1', available: 5, age: { 'inv-age-0-to-90-days': 5 } }] };
    },
  };
  S.unread = new Function(...Object.keys(env), code + '\nreturn AGE_UNREAD;')(...Object.values(env));
  Object.assign(S.unread, unread);
  const t0 = Date.now();
  await S.go.onclick();
  return { ...S, AGE, t0, t1: Date.now() };
}
const near = (r, d) => d instanceof Date && d.getTime() >= r.t0 && d.getTime() <= r.t1;

(async () => {
  const at = '2026-12-24T06:40:00.000Z', at2 = '2026-12-24T06:41:00.000Z';
  const hm = iso => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  let r = await press({ SP: { ok: true, reportId: 'R1', brand: 'SP', at }, CPC: { ok: true, reportId: 'R2', brand: 'CPC', at: at2 } });
  ok('a new report: each brand wears the time Amazon was asked', r.AGE.SP.at.toISOString() === at && r.AGE.CPC.at.toISOString() === at2);
  ok('…saved with that same time', r.saved['age/SP'].at.toISOString() === at && r.saved['age/CPC'].at.toISOString() === at2);
  ok('…each brand\'s own report was read, and drawn', r.polls.join() === 'SP R1,CPC R2' && r.draws === 2, r.polls);
  ok('…nothing to say, and the button is back', r.msg.t === '' && !r.msg.bad && !r.go.disabled && r.go.textContent === 'Refresh both brands', r.msg);

  r = await press({ SP: { ok: true, reportId: 'R1', brand: 'SP', at, shared: true }, CPC: { ok: true, reportId: 'R2', brand: 'CPC', at: at2 } });
  ok('a shared report: the message names its time and its brand only, not in red', r.msg.t.includes(`the report of ${hm(at)} (Ridhi).`) && !/CPC/.test(r.msg.t) && !r.msg.bad, r.msg);
  ok('…and the page shows that time', r.AGE.SP.at.toISOString() === at);
  r = await press({ SP: { ok: true, reportId: 'R1', at, shared: true }, CPC: { ok: true, reportId: 'R2', at: at2, shared: true } });
  ok('both shared: both times', r.msg.t.includes(`${hm(at)} (Ridhi) and ${hm(at2)} (CPC)`), r.msg);

  r = await press({ SP: { ok: true, reportId: 'R1', brand: 'SP' }, CPC: { ok: true, reportId: 'R2', brand: 'CPC', at: 'soon' } });
  ok('no time, or one that is no time: now, and saved with the server\'s time, as before', near(r, r.AGE.SP.at) && near(r, r.AGE.CPC.at) && r.saved['age/SP'].at === 'SERVER TIME' && r.saved['age/CPC'].at === 'SERVER TIME');

  r = await press({ SP: new Error('no answer'), CPC: { ok: true, reportId: 'R2', at: at2, shared: true } });
  ok('one brand fails: said in red, with the other one\'s shared report', r.msg.bad && r.msg.t.startsWith('Ridhi: no answer') && r.msg.t.includes(`${hm(at2)} (CPC)`) && r.AGE.SP === null && !!r.AGE.CPC, r.msg);
  r = await press({ SP: { ok: false, error: 'SP-API 429 QuotaExceeded' }, CPC: { ok: true, reportId: 'R2', at: at2 } });
  ok('Amazon\'s quota used up: the same words as before', r.msg.bad && r.msg.t.startsWith('Amazon’s report quota is used up'), r.msg);

  /* ---- a report with no rows (2 Jan 2027) ---- */
  const both = { SP: { ok: true, reportId: 'R1', at }, CPC: { ok: true, reportId: 'R2', at: at2 } };
  const good = () => ({ cols: ['inv-age-0-to-90-days'], rows: [{ sku: 'OLD-1', available: 9, age: { 'inv-age-0-to-90-days': 9 } }], at: new Date('2026-12-20T08:30:00.000Z') });
  const day = d => d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  // the two answers the backend gives with no rows: an empty file, and an error page read as a file (backend/test/inventory-4.test.ts)
  const EMPTY = { ok: true, status: 'done', rows: [], ageCols: [], total: 0 };
  const ERRPAGE = { ok: true, status: 'done', rows: [], ageCols: [], storageCol: '', availCol: '', inbCols: [], headers: ['<?xml version="1.0"?>'], total: 0 };
  for (const [what, none] of [['an empty report', EMPTY], ['a download that failed', ERRPAGE]]) {
    const was = good();
    r = await press(both, { had: { SP: was }, done: { SP: none } });
    ok(`${what}: the last good figures and their time stay on the page`, r.AGE.SP === was && was.rows.length === 1 && was.at.toISOString() === '2026-12-20T08:30:00.000Z', r.AGE.SP);
    ok('…and nothing is saved over them', !('age/SP' in r.saved), r.saved);
    ok('…the page says why in red, with the day of the figures that stay', r.msg.bad && r.msg.t === `Ridhi: Amazon sent a report with no stock in it, so the figures of ${day(was.at)} stay. Try again in a few minutes.`, r.msg);
    ok('…the other brand\'s good report is drawn and saved as always, and the button is back', r.AGE.CPC.rows.length === 1 && r.saved['age/CPC'].rows.length === 1 && r.draws === 1 && !r.go.disabled);
  }
  r = await press(both, { done: { CPC: EMPTY } });
  ok('no figures before it: still no snapshot, nothing saved, and the page says so', r.AGE.CPC === null && !('age/CPC' in r.saved) && r.msg.t === 'CPC: Amazon sent a report with no stock in it, so nothing was saved. Try again in a few minutes.', r.msg);
  r = await press(both, { had: { SP: { cols: [], rows: [], at: new Date() } }, done: { SP: EMPTY } });
  ok('an empty snapshot saved before this rule is not called figures', /so nothing was saved/.test(r.msg.t), r.msg);
  r = await press(both, { had: { SP: { ...good(), at: null } }, done: { SP: EMPTY } });
  ok('figures whose time is not known: they stay, without a day', /so the figures you had stay\./.test(r.msg.t) && r.AGE.SP.rows.length === 1, r.msg);
  r = await press({ SP: { ok: true, reportId: 'R1', at, shared: true }, CPC: { ok: true, reportId: 'R2', at: at2 } }, { had: { SP: good() }, done: { SP: EMPTY } });
  ok('an empty report that was shared is not announced as the report on the page', !/Someone had just asked/.test(r.msg.t), r.msg);
  r = await press(both, { had: { SP: good(), CPC: good() } });
  ok('a good report still replaces the old figures, on the page and as saved', r.AGE.SP.rows[0].sku === 'SP-1' && r.saved['age/SP'].rows[0].s === 'SP-1' && r.AGE.SP.at.toISOString() === at && r.msg.t === '', r.msg);

  /* ---- new figures that could not be saved ---- */
  r = await press(both, { had: { SP: good() }, save: new Error('the connection is gone') });
  ok('a save that fails: the new figures are on the page all the same, drawn before the save', r.AGE.SP.rows[0].sku === 'SP-1' && r.AGE.CPC.rows[0].sku === 'CPC-1' && r.draws === 2 && r.was === 2, [r.draws, r.was]);
  ok('…and the page says in red that they were not saved, and why, for each brand', r.msg.bad && /^Ridhi: the new figures are on this screen but were not saved, so the next visit shows the ones before \(the connection is gone\)/.test(r.msg.t) && /CPC: the new figures/.test(r.msg.t), r.msg);
  r = await press(both, { unread: { SP: new Error('x'), CPC: new Error('x') } });
  ok('a fresh report ends "could not be read" for its brand', !Object.keys(r.unread).length, Object.keys(r.unread));

  /* ---- the kept snapshots: none, or not read ---- */
  const read = async (docs, had = {}, only) => {
    const AGE = { SP: null, CPC: null, ...had }, asked = [];
    const env = { AGE, AGE_LOADED: false, BRAND_NAME: { SP: 'Ridhi', CPC: 'CPC' }, db: {}, doc: (db, c, id) => id, renderAge: () => {}, pkAloud: () => '', pkUnreadWhy: e => (e.code === 'permission-denied' ? '' : 'the connection is gone'),
      getDoc: async b => { asked.push(b); const d = docs[b]; if (d instanceof Error) throw d; return { exists: () => !!d, data: () => d }; } };
    const X = new Function(...Object.keys(env), cut('// A kept snapshot that could not be read', '// Write one brand') + '\nreturn { AGE_UNREAD, loadAgeCache, ageLost, ageAgain, loaded: () => AGE_LOADED };')(...Object.values(env));
    await X.loadAgeCache(only);
    return Object.assign(X, { AGE, asked });
  };
  const DOC = { cols: ['inv-age-0-to-90-days'], rows: [{ s: 'A', i: 'B0A', p: 'B0P', n: 'x', v: 3, g: 1, a: [3] }] };
  let q = await read({ SP: null, CPC: DOC });
  ok('none saved yet is no failure; the other brand is in', !q.ageLost('ALL').length && q.AGE.SP === null && q.AGE.CPC.rows[0].available === 3 && q.loaded());
  const docs = { SP: new Error('offline'), CPC: DOC };
  q = await read(docs);
  ok('a read that failed is named, with why, for the brands on screen only', JSON.stringify(q.ageLost('ALL')) === JSON.stringify([{ what: "Ridhi's last stock report", why: 'the connection is gone' }]) && q.ageLost('SP').length === 1 && !q.ageLost('CPC').length, q.ageLost('ALL'));
  docs.SP = DOC;
  await q.ageAgain();
  ok('…Try again asks for that brand alone, and it is in', q.asked.join() === 'SP,CPC,SP' && q.AGE.SP.rows.length === 1 && !q.ageLost('ALL').length, q.asked);
  q = await read({ SP: Object.assign(new Error('no'), { code: 'permission-denied' }), CPC: DOC });
  ok('…no right to read it: said so, not "no snapshot"', q.ageLost('ALL')[0].why === 'your account is not allowed to read it');
  q = await read({ SP: new Error('offline'), CPC: DOC }, { SP: good() });
  ok('…figures already on the page stay, and nothing is called lost', q.AGE.SP.rows.length === 1 && !q.ageLost('ALL').length);

  /* ---- every SKU is saved ---- */
  const many = (n, k) => Array.from({ length: n }, (_, i) => ({ sku: 'RIDHI-TABLECLOTH-' + String(i).padStart(5, '0'), asin: 'B0' + String(i).padStart(8, '0'), parent: 'B0PARENT' + (i % 90),
    product: 'RIDHI Hand Block Print Tablecloth, number ' + i, available: 5, storage: 1.25, age: Object.fromEntries(Array.from({ length: k }, (_, c) => ['c' + c, c ? 0 : n - i])) }));
  const COL = k => Array.from({ length: k }, (_, c) => 'c' + c), sum = L => L.reduce((t, x) => t + x.v, 0);
  r = await press(both, { done: { SP: { status: 'done', ageCols: COL(12), rows: many(3200, 12), total: 3200 } } });
  let kept = r.saved['age/SP'];
  ok('3,200 SKUs: every one is saved, with its name, so the totals after a reload are those of the Refresh', kept.rows.length === 3200 && kept.rows.every(x => x.n) && !('all' in kept) && sum(kept.rows) === 16000 && r.AGE.SP.left === 0, kept.rows.length);
  const size = d => Buffer.byteLength(JSON.stringify(d.rows));
  r = await press(both, { done: { SP: { status: 'done', ageCols: COL(12), rows: many(4600, 12), total: 4600 } } });
  kept = r.saved['age/SP'];
  ok('4,600: still every SKU; the names of the last ones are left out to make room', kept.rows.length === 4600 && kept.rows[0].n && !kept.rows[4599].n && !('all' in kept), [kept.rows.length, size(kept)]);
  r = await press(both, { done: { SP: { status: 'done', ageCols: COL(12), rows: many(9000, 12), total: 9000 } } });
  kept = r.saved['age/SP'];
  ok('9,000: as many as fit, those with the most units, and the document says how many there were', kept.rows.length > 4600 && kept.rows.length < 9000 && kept.rows[0].a[0] === 9000 && kept.all === 9000 && r.AGE.SP.rows.length === 9000 && r.AGE.SP.left === 0, [kept.rows.length, kept.all]);
  q = await read({ SP: kept, CPC: DOC });
  ok('…read back: the page knows how many are missing', q.AGE.SP.left === 9000 - kept.rows.length && q.AGE.CPC.left === 0, q.AGE.SP.left);
  r = await press(both, { done: { SP: { status: 'done', ageCols: COL(2), rows: many(3000, 2), total: 3100 } } });
  ok('a backend that sent fewer than the report has (Apps Script: 3,000): the page knows, and keeps the number', r.AGE.SP.left === 100 && r.saved['age/SP'].all === 3100 && r.saved['age/SP'].rows.length === 3000, [r.AGE.SP.left, r.saved['age/SP'].all]);

  /* ---- the other four pages ---- */
  const APP = path.join(__dirname, '..', 'src', 'app'), file = f => fs.readFileSync(path.join(APP, f), 'utf8').replace(/\r\n/g, '\n');
  const part = (t, from, to) => { const a = t.indexOf(from), b = t.indexOf(to, a); if (a < 0 || b < 0) throw new Error('not found: ' + from); return t.slice(a, b); };
  const LH = file('listing/listing-health-data.js'), VD = file('sales/variation-data.js'), PLR = file('sales/parent-listing-review.js');
  const now = d => Math.abs(Date.now() - Date.parse(d)) < 5000;

  // pollReport and core/stock-doc.js, run for real together
  const saveOne = async (created, onNew) => {
    const S = { saved: {}, mem: {} };
    const env = {
      window: onNew ? { SELLORA_BACKEND: { newBackendUrl: 'https://x', default: 'new' } } : {}, BRAND_NAME: { SP: 'Ridhi' }, db: {}, doc: (db, c, id) => c + '/' + id,
      serverTimestamp: () => 'SERVER TIME', setDoc: async (ref, data) => { S.saved[ref] = data; }, VI: { data: { stock: {} } }, foRsPut: (b, v) => { S.mem[b] = v; },
      setTimeout: f => f(), baCall: async q => (q.age === 'create' ? created : { ok: true, status: 'done', availCol: 'available', rows: [{ sku: 'A', available: 5, inb: [0, 2, 0] }] }),
    };
    const run = new Function(...Object.keys(env), file('core/stock-doc.js') + part(LH, 'async function pollReport(', '// Refresh both brands')
      + `; return async () => { const r = await pollReport({ age: 'create', brand: 'SP' }, { age: 'poll', brand: 'SP' }); await saveStockDoc('SP', { A: 5 }, stockInMap(r.rows), r.askedAt); return r; };`)(...Object.values(env));
    S.r = await run();
    return S;
  };
  let s = await saveOne({ ok: true, reportId: 'R1', at, shared: true });
  ok('pollReport hands on when Amazon was asked, the report itself untouched', s.r.askedAt === at && s.r.rows.length === 1 && s.r.availCol === 'available' && s.r.status === 'done');
  ok('saveStockDoc: saved with that time, and so is the copy the pages read', s.saved['stock/SP'].at.toISOString() === at && s.mem.SP.at === at, [s.saved, s.mem]);
  ok('…the figures as before: the map, how many, what is on the way', JSON.stringify(s.saved['stock/SP'].m) === '{"A":5}' && s.saved['stock/SP'].n === 1 && JSON.stringify(s.saved['stock/SP'].in) === '{"A":[0,2,0]}');
  s = await saveOne({ ok: true, reportId: 'R1', at, shared: true }, true);
  ok('on new Sellora\'s backend nothing is written, and the copy on the page has that time', !Object.keys(s.saved).length && s.mem.SP.at === at);
  for (const c of [{ reportId: 'R1' }, { reportId: 'R1', at: 'soon' }]) {
    s = await saveOne(c);
    ok(`${c.at ? 'a time that is no time' : 'no time'}: the server's time saved and now on the page, as before`, s.saved['stock/SP'].at === 'SERVER TIME' && now(s.mem.SP.at), [s.saved, s.mem]);
  }

  // Variation Insights' "fresh stock"
  const fresh = async created => {
    const L = { brands: ['SP', 'CPC'], stock: {}, stockAt: {}, src: {} };
    const env = { VINS: { L }, VINS_BRAND: {}, vinsTell: () => {}, vinsSleep: async () => {}, vinsErr: e => e.message,
      baCallNet: async q => (q.age === 'create' ? created[q.brand] : { status: 'done', total: 1, rows: [{ sku: q.brand + '-1', available: 7 }] }) };
    await new Function(...Object.keys(env), part(file('core/stock-doc.js'), 'function stockAskedAt(', "/* NEW SELLORA'S") + part(VD, 'function vinsStockFresh() {', '/* =====') + '; return vinsStockFresh();')(...Object.values(env));
    return { L, F: env.VINS.fresh };
  };
  let v = await fresh({ SP: { reportId: 'R1', at, shared: true }, CPC: { reportId: 'R2', at: at2 } });
  ok('Variation Insights: each brand wears the time Amazon was asked for its own report', v.F.state === 'done' && v.L.stockAt.SP === at && v.L.stockAt.CPC === at2 && v.L.src.stockSP.at === at && v.L.stock.CPC['CPC-1'] === 7, [v.F, v.L]);
  v = await fresh({ SP: { reportId: 'R1' }, CPC: { reportId: 'R2' } });
  ok('…no time from the backend: now, as before', now(v.L.stockAt.SP) && now(v.L.stockAt.CPC), v.L.stockAt);

  // the callers hand the time over (the Forecast's own run: forecast-test.js, part 17)
  ok('Listing Health and Parent Performance hand the report\'s time to saveStockDoc', [LH, PLR].every(t => (t.match(/saveStockDoc\(brand, map, /g) || []).length === 1 && t.includes('saveStockDoc(brand, map, stockInMap(report.rows), report.askedAt)')));
  ok('…and Parent Performance shows it for Variation Insights\' stock too', PLR.includes('VINS.L.stockAt[brand] = (stockAskedAt(report.askedAt) || new Date()).toISOString();'));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
