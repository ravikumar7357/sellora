/* OUR OWN TEST (never touched by the sync): THIS BROWSER'S KEPT COPY OF A CACHE (sales/brand-analytics.js baCache, baIdbDo), 23 Dec 2026.
 * A browser can leave its own store unanswered, with no error: a page must then read the backend, not stand on its loading screen for good.
 *   1. the store answers: the kept copy is shown first, a newer answer is kept
 *   2. the store never answers: the backend's answer after BA_IDB_MS, and the reads after it do not wait again
 *   3. it answers after all: kept copies are used again; what was to be kept, and the clearing at sign-out, still happen
 *   4. Reported Returns (sales/returns.js) waits for its copy, as it did before the limit: an upload is added to what the page holds, so a slow
 *      store and an unread shared copy together must never leave it with nothing
 *   node tests/kept-copy-test.js. In a real browser: sellora-ads-first-chrome-test.js, its last part. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 400) : '')); } };
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', 'brand-analytics.js'), 'utf8');
const from = src.indexOf('const BA_MEM = new Map()'), to = src.indexOf('/* ---- the Analytics screen ---- */');
const code = src.slice(from, to).replace(/const BA_IDB_MS = 2000;/, 'const BA_IDB_MS = 60;');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// A browser's store that answers, or holds everything until let() is called.
function browser(kept, answers) {
  const data = new Map(Object.entries(kept)), held = [], later = fn => { if (answers) setTimeout(fn, 1); else held.push(fn); };
  const req = work => { const r = {}; later(() => { r.result = work(); if (r.onsuccess) r.onsuccess(); }); return r; };
  const store = { get: k => req(() => data.get(k)), put: (v, k) => req(() => { data.set(k, v); }), clear: () => req(() => data.clear()) };
  return { data, indexedDB: { open: () => req(() => ({ transaction: () => ({ objectStore: () => store }) })) }, let() { answers = true; held.splice(0).forEach(f => f()); } };
}
function page(b, backend) {
  const asked = [], els = {};
  const ctx = vm.createContext({ indexedDB: b.indexedDB, setTimeout, clearTimeout, Promise, Map, Set, Date, JSON, console, auth: { currentUser: { uid: 'u1' } }, window: { dispatchEvent() {} }, CustomEvent: function (t, o) { this.detail = o.detail; },
    document: { getElementById: () => ({}), body: { appendChild() {} } }, $: id => els[id] || (els[id] = { addEventListener(t, f) { this.on = f; } }),
    baCallNet: async p => { asked.push(p.cache); const d = { ok: true, data: backend(p.cache) }; return { data: d, text: JSON.stringify(d) }; } });
  vm.runInContext(code, ctx);
  return { ctx, asked, els, get: n => vm.runInContext(`baCache(${JSON.stringify(n)})`, ctx), stuck: () => vm.runInContext('BA_IDB_STUCK', ctx) };
}
const copy = (v, ago) => ({ t: Date.now() - (ago || 0), text: JSON.stringify({ ok: true, data: v }) });

(async () => {
  console.log('== the store answers ==');
  {
    const b = browser({ 'u1|a': copy('old'), 'u1|c': copy('two days old', 48 * 3600e3) }, true), P = page(b, () => 'new');
    ok('the kept copy first', (await P.get('a')).data === 'old');
    await sleep(30);
    ok('…the backend asked behind it, and its newer answer kept', P.asked.join() === 'a' && /new/.test(b.data.get('u1|a').text));
    ok('a copy too old, or none: the backend\'s', (await P.get('c')).data === 'new' && (await P.get('d')).data === 'new');
    ok('one read a visit', (await P.get('a')).data === 'new' && P.asked.join() === 'a,c,d', P.asked);
  }
  console.log('== the store never answers ==');
  {
    const b = browser({ 'u1|a': copy('old') }, false), P = page(b, n => 'new ' + n);
    let t = Date.now();
    const first = await Promise.race([Promise.all([P.get('a'), P.get('b')]), sleep(3000).then(() => null)]);
    ok('the backend\'s answers all the same, after one short wait', !!first && first.map(x => x.data).join() === 'new a,new b' && Date.now() - t >= 50 && Date.now() - t < 1500, [first, Date.now() - t]);
    t = Date.now();
    ok('…and the next read does not wait again', (await P.get('c')).data === 'new c' && Date.now() - t < 50 && P.stuck() === true, Date.now() - t);
    b.let();
    await sleep(60);
    ok('it answers after all: what came meanwhile is kept, and kept copies are used again', P.stuck() === false && ['a', 'b', 'c'].every(n => b.data.has('u1|' + n)) && /new a/.test(b.data.get('u1|a').text), [...b.data.keys()]);
  }
  {
    const b = browser({ 'u1|a': copy('old') }, false), P = page(b, n => 'new ' + n);
    P.els.logoutBtn.on();
    b.let();
    await sleep(60);
    ok('signing out while it does not answer: the kept copies go as soon as it does', b.data.size === 0, [...b.data.keys()]);
  }
  console.log('== Reported Returns ==');
  {
    const row = i => ({ d: '2026-11-0' + i, s: 'S-' + i, a: 'A', q: 1, r: 'DEFECTIVE', c: '', x: '', o: 'o' + i, l: 'L' + i });
    const six = [1, 2, 3, 4, 5, 6].map(row), u = { SP: { brand: 'SP', uploadedAt: 5, of: 1, trail: [], meta: {}, rows: six } };
    const b = browser({ 'u1|rs-uploads': { t: Date.now(), u } }, false), P = page(b, () => 'x'), C = P.ctx, docs = {}, ret = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', 'returns.js'), 'utf8');
    const stub = () => new Proxy(function () {}, { get: (t, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => '' : stub()), apply: () => stub() });
    Object.assign(C, { ME: { email: 'asha.verma@example.com' }, sqIsTest: () => false, db: {}, doc: (d, c, id) => c + '/' + id, setDoc: async (r, v) => { docs[r] = v; }, deleteDoc: async () => {},
      getDocs: async () => { throw new Error('The network is down'); }, query: () => ({}), collection: () => ({}), where: () => ({}), readErrWhy: e => e.message, saveErrWords: e => e.message, baCall: async () => ({ ok: false }),
      rbParseTable: t => { const l = t.split('\n').map(x => x.split('\t')); return { head: l[0], rows: l.slice(1) }; } });
    for (let i = 0; i < 80; i++) {
      try { vm.runInContext(`(() => { ${ret}\n;globalThis.R = { RS, rsLoad, rsUpload, rsMerge, rsTest }; })()`, C); break; } catch (e) { const m = /^(\w+) is not defined/.exec(e.message); if (!m) throw e; C[m[1]] = stub(); }
    }
    const load = C.R.rsLoad(false, () => {});
    await sleep(200);                                      // well over the limit: the store has not answered
    ok('the store is slow: the page waits for its copy, it does not go on with nothing', !C.R.RS.loaded && !C.R.RS.uploads.SP);
    b.let();                                               // …it answers now; the shared copy cannot be read
    await load;
    ok('…then it holds the older returns, although the shared copy could not be read', !!C.R.RS.uploads.SP && C.R.RS.uploads.SP.rows.length === 6 && !!C.R.RS.err, [C.R.RS.err]);
    await sleep(20);
    ok('…and this browser\'s copy still has them', b.data.get('u1|rs-uploads').u.SP.rows.length === 6);
    const file = 'return-date\torder-id\tsku\tasin\tquantity\treason\tlicense-plate-number\n2026-11-09T10:00:00+00:00\to9\tS-9\tA\t1\tDEFECTIVE\tL9';
    const said = await C.R.rsUpload('SP', file, 'returns.txt');
    const put = Object.entries(docs).filter(([k]) => /^history\/returns_SP_\d+_0$/.test(k)).map(([, v]) => v);
    ok('…so an upload adds to them: seven, never only the file\'s one', put.length === 1 && put[0].rows.length === 7, [said, docs]);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
