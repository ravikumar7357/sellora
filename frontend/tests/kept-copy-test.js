/* OUR OWN TEST (never touched by the sync): THIS BROWSER'S KEPT COPY OF A CACHE (sales/brand-analytics.js baCache, baIdbDo), 23 Dec 2026.
 * A browser can leave its own store unanswered, with no error: a page must then read the backend, not stand on its loading screen for good.
 *   1. the store answers: the kept copy is shown first, a newer answer is kept
 *   2. the store never answers: the backend's answer after BA_IDB_MS, and the reads after it do not wait again
 *   3. it answers after all: kept copies are used again; what was to be kept, and the clearing at sign-out, still happen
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
  return { asked, els, get: n => vm.runInContext(`baCache(${JSON.stringify(n)})`, ctx), stuck: () => vm.runInContext('BA_IDB_STUCK', ctx) };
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
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
