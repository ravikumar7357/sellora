/* OUR OWN TEST: reads made before sign-in has read the backend's address (16 Dec 2026).
 * Sign-in builds the menu, and the menu opens a screen, BEFORE the backend's address and key (Firestore config/api) are read:
 * that screen's first backend reads failed with "Backend not configured". Search Term Analysis then marked its optional reads
 * (IDs, bids, negatives · 7-day settled · last 7 days) done anyway and never read them again. Checked here, over the real files:
 *   1. a backend read waits for the address (sales/brand-analytics.js: baApiWait in baCallNet), at most 15 s;
 *   2. the race itself: sign-in (core/auth.js) and the screen its menu opens, in one scope as on the page;
 *   3. Search Term Analysis's optional reads are done only when read: tried again like the three nightly caches (2, 4, 6, 8 s);
 *   4. one way of waiting: every cache read goes through baCallNet's wait, and no second one is left anywhere.
 *   node tests/sellora-load-order-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { setup } = require('./ppc-history-test.js');
const SRC = path.join(__dirname, '..', 'src', 'app');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); } };
const tick = () => new Promise(r => setImmediate(r));
const deferred = () => { let res; const p = new Promise(r => { res = r; }); return { p, res }; };
const AT = '2026-12-17 06:00';
const ADDRESS = { url: 'https://backend.example/exec', key: 'k1' };

/* ---------- 1. baCallNet waits for the address ---------- */
const BA = fs.readFileSync(path.join(SRC, 'sales', 'brand-analytics.js'), 'utf8');
const NET = BA.slice(BA.indexOf('async function baApiWait'), BA.indexOf('const BA_MEM = new Map()'));
// Timers by hand: each 50 ms step of the wait is one entry; step() runs the waiting ones.
function clock() {
  const q = [];
  let ms = 0;
  return { q, ms: () => ms, setTimeout: (f, t) => { q.push(f); ms += t; return q.length; },
    step: async () => { q.splice(0).forEach(f => f()); await tick(); } };
}
// Runs the clock until p is settled (at most 400 steps); its answer as { d } or { e }.
async function settle(p, T) {
  let out = null;
  const q = p.then(d => { out = { d }; }, e => { out = { e: e.message }; });
  for (let i = 0; i < 400 && !out; i++) await T.step();
  await q;
  return out;
}
const fetchTo = asked => async url => { asked.push(String(url)); return { status: 200, text: async () => JSON.stringify({ ok: true, data: { at: AT, d: {} } }) }; };
// The real baApiWait + baCallNet over a stub fetch and the clock; set() changes what sign-in would have read.
function net(o) {
  const asked = [], T = clock();
  const C = new Function('o', 'fetch', 'setTimeout', 'URL',
    'let API = o.api || null, API_ERR = o.apiErr || \'\';\n' + NET
    + '\n;return { baCallNet, set: x => { if (\'api\' in x) API = x.api; if (\'apiErr\' in x) API_ERR = x.apiErr; } };')(o, fetchTo(asked), T.setTimeout, URL);
  return Object.assign(C, { asked, T });
}

/* ---------- 2. sign-in (core/auth.js) and the screen its menu opens, sharing API / API_ERR as on the page ---------- */
const AUTH = fs.readFileSync(path.join(SRC, 'core', 'auth.js'), 'utf8');
// o: { tabs, cfg: 'ok' | 'missing' | 'denied', cfgWait (a promise the config read waits on) }.
function signIn(o) {
  const els = {};
  const cl = () => { const s = new Set(); return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c), toggle: (c, on) => ((on === undefined ? !s.has(c) : on) ? s.add(c) : s.delete(c)) }; };
  const $ = id => els[id] || (els[id] = { id, classList: cl(), style: {}, textContent: '', value: '', addEventListener() {} });
  const seen = { screenRead: null };
  const asked = [], T = clock();
  let cb = null, C = null;
  const ME = { email: 'asha@example.com', admin: false, tabs: [] };
  const stub = {
    $, ME, auth: {}, db: {}, TAB_HASH: '', location: { reload() {} },
    signInWithEmailAndPassword() {}, signOut() {}, sendEmailVerification() {}, onAuthStateChanged: (a, f) => { cb = f; },
    loadMyPerms: async () => { ME.tabs = (o.tabs || []).slice(); },
    // the menu opens a screen at once: it asks the backend (the real baCallNet, same scope) before the address is read
    applyPerms: () => { if (ME.tabs.length && !seen.screenRead) seen.screenRead = C.baCallNet({ cache: 'srchTerm' }); },
    doc: (d, c, id) => ({ path: c + '/' + id }),
    getDoc: async () => {
      if (o.cfgWait) await o.cfgWait;
      if (o.cfg === 'denied') throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
      return o.cfg === 'missing' ? { exists: () => false, data: () => ({}) } : { exists: () => true, data: () => ({ url: ADDRESS.url, key: ADDRESS.key, writeKey: '' }) };
    },
    showMsg: t => { seen.msg = t; }, loadSettings: async () => {},
    fetch: fetchTo(asked), setTimeout: T.setTimeout, URL, API: null, API_ERR: '',
  };
  C = new Function(...Object.keys(stub), AUTH + '\n' + NET + '\n;return { baCallNet, api: () => API, apiErr: () => API_ERR };')(...Object.values(stub));
  return { run: () => cb({ email: ME.email, emailVerified: true, providerData: [{ providerId: 'password' }] }), C, seen, asked, T };
}

/* ---------- 3. Search Term Analysis over the shared stub page (tests/ppc-history-test.js) ---------- */
const CACHES = {
  srchTerm: { at: AT, d: {} }, targeting: { at: AT, d: {} }, adGroup: { at: AT, d: {} },
  adEntities: { at: AT, d: {} }, stSettled: { at: AT, d: {} }, stRecent: { at: AT, d: {} }, tgtSettled: { at: AT, d: {} }, tgtRecent: { at: AT, d: {} },
};
// The five optional reads the page names "IDs, bids, negatives · 7-day settled reports · last 7 days".
const FIVE = ['adEntities', 'stSettled', 'stRecent', 'tgtSettled', 'tgtRecent'];
const FAILED = 'The backend sent something that is not data: (HTTP 502)';
// st: { n: cache → times asked, fail: cache → how many first asks fail (Infinity: always), waits: [[ms, note]] }
function page(st) {
  const S = setup({ names: ['ST', 'ensureSt', 'staLoad', 'staLoadSure', 'staSrcState'], ctx: {
    baCall: async q => {
      const k = q.cache;
      st.n[k] = (st.n[k] || 0) + 1;
      if (st.fail[k] && st.n[k] <= st.fail[k]) throw new Error(FAILED);
      if (CACHES[k] && !(st.none || []).includes(k)) return { ok: true, data: JSON.parse(JSON.stringify(CACHES[k])) };
      throw new Error('nothing cached');
    },
    // a retry wait runs at once; what the page says while it waits is kept
    setTimeout: (f, ms) => { if (ms >= 2000) st.waits.push([ms, S.C.staSrcState().html]); Promise.resolve().then(f); return 0; },
  } });
  return S;
}

(async () => {
  console.log('== 1. a backend read waits for the address (baApiWait) ==');
  {
    const N = net({});
    const p = N.baCallNet({ cache: 'srchTerm' });
    await N.T.step();
    await N.T.step();
    ok('asked before the address is known: it waits — nothing sent, no error yet', N.asked.length === 0 && N.T.q.length === 1);
    N.set({ api: ADDRESS });
    const out = await settle(p, N.T);
    ok('…the address arrives: the read goes on and answers', out.d && out.d.ok === true && N.asked.length === 1 && /cache=srchTerm/.test(N.asked[0]) && /key=k1/.test(N.asked[0]), JSON.stringify(out));
  }
  {
    const N = net({});
    const p = N.baCallNet({ cache: 'srchTerm' });
    await N.T.step();
    N.set({ apiErr: 'the reason sign-in gives' });
    const out = await settle(p, N.T);
    ok('…the address could not be read: the read stops waiting and fails with that reason, nothing sent', /^Backend not configured — the reason sign-in gives$/.test(out.e || '') && !N.asked.length, JSON.stringify(out));
  }
  {
    const N = net({});
    const out = await settle(N.baCallNet({ cache: 'srchTerm' }), N.T);
    ok('the address never arrives: it gives up after 15 s (300 × 50 ms): "Backend not configured — its address could not be read"', N.T.ms() === 15000 && out.e === 'Backend not configured — its address could not be read' && !N.asked.length, JSON.stringify([N.T.ms(), out]));
  }
  {
    const N = net({ api: ADDRESS });
    await N.baCallNet({ cache: 'daily' });
    ok('the address known already: asked at once, no wait', N.asked.length === 1 && N.T.ms() === 0);
    const M = net({ apiErr: 'the reason sign-in gives' });
    const out = await M.baCallNet({ cache: 'daily' }).then(d => ({ d }), e => ({ e: e.message }));
    ok('its read failed already: no wait, the reason at once', M.T.ms() === 0 && /the reason sign-in gives/.test(out.e || ''), JSON.stringify(out));
  }

  console.log('== 2. the race: sign-in and the screen its menu opens ==');
  {
    const cfg = deferred();
    const A = signIn({ tabs: ['st'], cfg: 'ok', cfgWait: cfg.p });
    const run = A.run();
    await A.T.step();
    await A.T.step();
    ok('the menu opens a screen before the address is read: its first read waits (nothing sent, no error)', !!A.seen.screenRead && A.asked.length === 0 && A.T.q.length === 1);
    cfg.res();
    await run;
    const got = await settle(A.seen.screenRead, A.T);
    ok('…sign-in reads the address: that read goes on and answers (the 16 Dec "could not be read" race)', got.d && got.d.ok === true && A.asked.length === 1 && /key=k1/.test(A.asked[0]), JSON.stringify(got));
  }
  {
    const A = signIn({ tabs: ['st'], cfg: 'denied' });
    await A.run();
    const got = await settle(A.seen.screenRead, A.T);
    ok('the address refused (permission): the waiting read fails with sign-in\'s reason, without waiting 15 s', /^Backend not configured — /.test(got.e || '') && got.e.endsWith(A.C.apiErr()) && A.T.ms() < 15000, JSON.stringify([got, A.T.ms()]));
    ok('…in words, with no internal names: "this account may not read the backend\'s address; ask your Sellora admin …"',
      /^Backend not configured — this account may not read the backend's address; ask your Sellora admin/.test(got.e || '') && !/config\/api|perms\//.test(got.e) && !/config\/api|perms\//.test(A.seen.msg || ''), JSON.stringify([got, A.seen.msg]));
  }
  {
    const A = signIn({ tabs: ['st'], cfg: 'missing' });
    await A.run();
    const got = await settle(A.seen.screenRead, A.T);
    ok('no address saved: the waiting read fails with sign-in\'s reason', /^Backend not configured — /.test(got.e || '') && got.e.endsWith(A.C.apiErr()) && !!A.C.apiErr(), JSON.stringify(got));
    ok('…in words, with no internal names: "its address is not saved yet; ask your Sellora admin"',
      /its address is not saved yet; ask your Sellora admin/.test(got.e || '') && !/config\/api|Firestore/.test(got.e + ' ' + (A.seen.msg || '')), JSON.stringify([got, A.seen.msg]));
  }

  console.log('== 3. Search Term Analysis: the optional reads are done only when read ==');
  {
    // The five fail twice, then answer.
    const fail = {}; FIVE.forEach(k => { fail[k] = 2; });
    const st = { n: {}, fail, waits: [] };
    const A = page(st);
    A.$('paneSt').classList.remove('hide');
    await A.C.ensureSt();
    const ST = A.C.ST;
    ok('they are tried again by themselves until read: done, nothing left "could not be read"', ST.loaded && ST.extra && ST.extraErr === '' && !/could not be read/.test(A.C.staSrcState().html), A.C.staSrcState().html);
    ok('…three tries, waiting 2 s then 4 s (as the three nightly caches: 21 Nov)', FIVE.every(k => st.n[k] === 3) && st.waits.map(w => w[0]).join(',') === '2000,4000', JSON.stringify([st.n, st.waits.map(w => w[0])]));
    const said = (st.waits[0] || [])[1] || '';
    ok('…while waiting, the sources line says which could not be read', /IDs, bids, negatives: could not be read/.test(said) && /7-day settled reports: could not be read/.test(said) && /last 7 days: could not be read/.test(said), said || 'no wait');
    ok('…the three nightly caches are read once, not again with them', st.n.srchTerm === 1 && st.n.targeting === 1 && st.n.adGroup === 1, JSON.stringify(st.n));
  }
  {
    // One read, the old way (a single staLoad): before the fix it said done; now it is not, and says why.
    const fail = {}; FIVE.forEach(k => { fail[k] = 1; });
    const st = { n: {}, fail, waits: [] };
    const A = page(st);
    await A.C.staLoad();
    ok('a failed optional read is NOT marked done (the 16 Dec bug), and says why', A.C.ST.loaded && !A.C.ST.extra && A.C.ST.extraErr === FAILED, JSON.stringify([A.C.ST.extra, A.C.ST.extraErr]));
    await A.C.staLoad();
    ok('…so the next load reads them again — and then they are done', FIVE.every(k => st.n[k] === 2) && A.C.ST.extra === true && st.n.srchTerm === 1, JSON.stringify(st.n));
  }
  {
    // They keep failing: five tries, then the page has the three (drawn) and says the five could not be read.
    const fail = {}; FIVE.forEach(k => { fail[k] = Infinity; });
    const st = { n: {}, fail, waits: [] };
    const A = page(st);
    A.$('paneSt').classList.remove('hide');
    await A.C.ensureSt();
    ok('a lasting failure: five tries over about 20 s, then the three are kept and drawn', st.n.adEntities === 5 && st.waits.reduce((t, w) => t + w[0], 0) === 20000 && A.C.ST.loaded && !A.C.ST.extra, JSON.stringify(st.n));
    ok('…the sources line says "could not be read", the reason in its tip', /✗ IDs, bids, negatives: could not be read/.test(A.C.staSrcState().html) && A.C.staSrcState().block === true && /HTTP 502/.test(A.C.staSrcState().html));
    st.fail = {};
    await A.C.staLoadSure();
    ok('…the next load reads them again, and they are done', A.C.ST.extra === true && !/could not be read/.test(A.C.staSrcState().html) && st.n.adEntities === 6);
  }
  {
    // Not written yet ("nothing cached") is not a failure: done at the first try, no waiting.
    const st = { n: {}, fail: {}, waits: [], none: FIVE.slice() };
    const A = page(st);
    await A.C.staLoadSure();
    ok('"not switched on yet" (nothing cached) is not a failure: done at once, no retry', A.C.ST.extra === true && !st.waits.length && /not switched on yet/.test(A.C.staSrcState().html), A.C.staSrcState().html);
  }

  console.log('== 4. one way of waiting for the address ==');
  {
    const ST_SRC = fs.readFileSync(path.join(SRC, 'ads', 'search-terms.js'), 'utf8'), NUM = fs.readFileSync(path.join(SRC, 'ads', 'ads-numbers.js'), 'utf8');
    ok('every cache read goes through it: baCall → baCache → baCallNet, which waits first',
      /if \(keys\.length === 1 && keys\[0\] === 'cache'\) return baCache\(/.test(BA) && /function baCache\([\s\S]{0,900}await baCallNet\(\{ cache: name \}, true\)/.test(BA)
      && /async function baCallNet\(params, keepText\) \{\s+await baApiWait\(\);/.test(BA));
    ok('…Search Term Analysis\'s reads and the Overview\'s "Data as of" bar read through baCall', /await baCall\(\{ cache: name \}\)/.test(ST_SRC) && /baCall\(\{ cache: name \}\)/.test(NUM));
    const files = [];
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(x => x.isDirectory() ? walk(path.join(d, x.name)) : /\.js$/.test(x.name) && files.push(path.join(d, x.name)));
    walk(SRC);
    const second = files.filter(f => /\bAPI_READ\b|\bapiWait\(|\bADS_ASOF_WAITS\b/.test(fs.readFileSync(f, 'utf8'))).map(f => path.relative(SRC, f));
    ok('no second way of waiting is left (API_READ, apiWait, a retry loop for the "Data as of" bar)', !second.length, second.join(', '));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('ERROR', e && e.stack); process.exit(1); });
