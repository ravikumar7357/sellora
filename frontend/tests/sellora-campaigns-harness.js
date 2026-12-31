/* OUR OWN TEST HELPER (not a test itself: run-tests.js runs *-test.js only). The stand-ins behind the real-browser check of
 * Advertising › Campaigns (tests/sellora-campaigns-chrome-test.js), made on the same pattern as tests/sellora-variation-harness.js
 * (copied here, not shared, so the two pages' checks never change each other):
 *   - the small made-up account of tests/sellora-campaigns-test.js, both brands, served as the backend's caches;
 *   - a stand-in backend that only answers cache reads (every call logged) and an in-memory Firebase (one admin test account);
 *   - the page as the Sellora build makes it, minus the backend switch (it stops if the switch is still there), on 127.0.0.1;
 *   - headless Chrome over the DevTools protocol, with real mouse clicks.
 * OUTSIDE ADDRESSES ARE BLOCKED (listed in `blocked`). Nothing goes to Amazon, Supabase, Firebase, Claude or mail. stop() ends
 * Chrome and the server. */
/* global WebSocket */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), cp = require('child_process');
const { assemble } = require('../scripts/assemble.js');

const CHROME = [process.env.CHROME, process.env.CHROME_BIN, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe']
  .filter(Boolean).find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } });
const canRun = () => (!CHROME ? 'no Chrome found (set CHROME=<path>)' : typeof WebSocket !== 'function' ? 'this Node has no WebSocket (Node 22 or newer)' : '');


/* ---------------- made-up figures: the same small account as tests/sellora-campaigns-test.js ---------------- */
const NOW = new Date(Date.now() + 5.5 * 3600e3 - 3600e3).toISOString().slice(0, 16).replace('T', ' ');   // an hour ago, IST
const TG = (t, mt, cid, ag, i, c, sp, o, s) => ({ t, mt, cid, ag, i, c, sp, o, s });
const STR = (t, kw, mt, cid, ag, i, c, sp, o, s) => ({ t, kw, mt, cid, ag, i, c, sp, o, s });
const AUTO = 'TARGETING_EXPRESSION_PREDEFINED';
const NAMES = { c1: 'SP - Runner - Broad', c2: 'SP - Napkins - Auto', c3: 'SP - Runner - Phrase', a1: 'Runner broad', a2: 'Napkins auto', a3: 'Runner phrase',
  k1: 'CPC - Pillow - Exact', g1: 'Pillow exact' };
const SP30 = {
  tg: [TG('table runner', 'BROAD', 'c1', 'a1', 5800, 290, 127.4, 20, 500.25), TG('runner', 'PHRASE', 'c3', 'a3', 2400, 120, 90, 3, 110),
    TG('close-match', AUTO, 'c2', 'a2', 12000, 612, 149.13, 9, 180), TG('loose-match', AUTO, 'c2', 'a2', 3000, 50, 10, 0, 0)],
  st: [STR('table runner', 'table runner', 'BROAD', 'c1', 'a1', 4000, 200, 100, 20, 500.25), STR('plastic table runner', 'table runner', 'BROAD', 'c1', 'a1', 1200, 60, 18.4, 0, 0),
    STR('table runner', 'runner', 'PHRASE', 'c3', 'a3', 2400, 120, 90, 3, 110),
    STR('linen napkins', 'close-match', AUTO, 'c2', 'a2', 900, 40, 20, 6, 120), STR('plastic napkins', 'close-match', AUTO, 'c2', 'a2', 3000, 150, 30, 0, 0)],
};
const CPC30 = { tg: [TG('pillow cover', 'EXACT', 'k1', 'g1', 3000, 100, 50, 5, 150)], st: [STR('pillow cover', 'pillow cover', 'EXACT', 'k1', 'g1', 3000, 100, 50, 5, 150)] };
const W30 = { from: '2026-10-14', to: '2026-11-12' };
const CACHE = {
  srchTerm: { at: NOW, d: {} }, targeting: { at: NOW, d: {} },
  adGroup: { at: NOW, d: { SP: { rows: [{ ag: 'a1', cid: 'c1', a: 'B0RUNNER01', sku: 'RUN-01', s: 500, sp: 127, c: 290, o: 20, i: 5800, st: 'E' },
    { ag: 'a2', cid: 'c2', a: 'B0NAPKIN01', sku: 'NAP-01', s: 180, sp: 159, c: 662, o: 9, i: 15000, st: 'E' },
    { ag: 'a3', cid: 'c3', a: 'B0RUNNER01', sku: 'RUN-01', s: 110, sp: 90, c: 120, o: 3, i: 2400, st: 'E' }],
  groups: { a1: { a: ['B0RUNNER01'] }, a2: { a: ['B0NAPKIN01'] }, a3: { a: ['B0RUNNER01'] } }, parent: {}, names: NAMES },
  CPC: { rows: [{ ag: 'g1', cid: 'k1', a: 'B0PILLOW01', sku: 'PIL-01', s: 150, sp: 50, c: 100, o: 5, i: 3000, st: 'E' }], groups: { g1: { a: ['B0PILLOW01'] } }, parent: {}, names: NAMES } } },
  stSettled: { at: NOW, d: { SP: Object.assign({ rows: SP30.st, names: NAMES, grams: [], dropped: 40, dropSpend: 12.5 }, W30), CPC: Object.assign({ rows: CPC30.st, names: NAMES, grams: [], dropped: 3, dropSpend: 1.25 }, W30) } },
  tgtSettled: { at: NOW, d: { SP: Object.assign({ rows: SP30.tg, names: NAMES }, W30), CPC: Object.assign({ rows: CPC30.tg, names: NAMES }, W30) } },
  adEntities: { at: NOW, d: {
    SP: { kw: [['kw1', 'a1', 'c1', 'table runner', 'BROAD', 0.9, 'ENABLED', 0], ['kw3', 'a3', 'c3', 'runner', 'PHRASE', 0.8, 'PAUSED', 0]],
      tg: [['t1', 'a2', 'c2', 'close-match', 0.6, 'ENABLED', 0]], neg: [],
      cp: { c1: ['SP - Runner - Broad', 'ENABLED', 25, 'LEGACY_FOR_SALES', 20, 10, 5, 'MANUAL', 0], c2: ['SP - Napkins - Auto', 'ENABLED', 15, 'AUTO_FOR_SALES', 0, 0, 0, 'AUTO', 0],
        c3: ['SP - Runner - Phrase', 'PAUSED', 10, 'MANUAL', 0, 0, 0, 'MANUAL', 0] },
      ag: { a1: ['c1', 'Runner broad', 0.75, 'ENABLED'], a2: ['c2', 'Napkins auto', 0.5, 'ENABLED'], a3: ['c3', 'Runner phrase', 0.5, 'ENABLED'] } },
    CPC: { kw: [['kq1', 'g1', 'k1', 'pillow cover', 'EXACT', 1.1, 'ENABLED', 0]], tg: [], neg: [], cp: { k1: ['CPC - Pillow - Exact', 'ENABLED', 30, 'MANUAL', 0, 0, 0, 'MANUAL', 0] },
      ag: { g1: ['k1', 'Pillow exact', 1, 'ENABLED'] } } } },
  adPortfolios: { v: 1, at: NOW, err: {}, d: { SP: { at: NOW, pf: { p1: 'Runners', p2: 'Napkins', p9: 'Empty one' }, cp: { c1: 'p1', c3: 'p1', c2: 'p2' } },
    CPC: { at: NOW, pf: { q1: 'Pillows' }, cp: {} } } },
};
const sum = (rows, k) => rows.reduce((t, x) => t + x[k], 0);

// More of what is saved in the stand-in Firestore, by its path (filled before start()).
const SAVED = {};
/** The Parents tab's big one: a tablecloth of 24 colours in 9 sizes, as the shop's is. Its colours and sizes are in the pictures list (imgsnap, imgrows) and its titles and the children without an ad in Listing
 *  Health's snapshot, its ads in two campaigns' ad groups. ags: [ad group, campaign, on/off letter]. → the number of children. */
function bigParent(ags) {
  const C = [['Agate Green', '7fa58a'], ['Emerald Green', '1f7a56'], ['Indigo Blue', '2e4a8f'], ['Rust', 'b4532f'], ['Mustard', 'cf9f2d'], ['Dusty Rose', 'cc8a8a'], ['Charcoal', '4a4f5a'], ['Ivory Block', 'd8ccb0'], ['Teal', '1f8086'], ['Lavender', '8f83bd'],
    ['Terracotta', 'c46a45'], ['Olive', '7c7f35'], ['Navy', '1f2d5c'], ['Plum', '6d3358'], ['Sage', '9db08c'], ['Coral', 'e5785e'], ['Sky Blue', '7db4d8'], ['Brick Red', '93352b'], ['Sand', 'cdb48c'], ['Peach', 'eeb594'], ['Forest', '2f5233'], ['Slate', '64748b'], ['Berry', '9b2f57'], ['Lemon', 'e6d04f']];
  const Z = ['60 x 60 Inch', '60 x 84 Inch', '60 x 104 Inch', '60 x 120 Inch', '60 x 144 Inch', '52 x 70 Inch', '70 Inch Round', '90 Inch Round', '14 x 108 Inch'], rows = CACHE.adGroup.d.SP.rows, imgs = [], health = [];
  let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  C.forEach(([c, hex], i) => Z.forEach((z, j) => {
    if ((i * 5 + j * 3) % 17 === 4) return;      // (not every colour is sold in every size)
    const a = 'B0CLOTH' + String(i * 9 + j + 100), sku = `CLOTH-${i + 1}-${j + 1}`;
    CACHE.adGroup.d.SP.parent = Object.assign({}, CACHE.adGroup.d.SP.parent, { [a]: 'B0CLOTHPAR' });
    imgs.push({ asin: a, sku, c, z, live: { MAIN: `https://swatch.test/${hex}.svg` } });
    health.push({ s: sku, i: a, p: 'B0CLOTHPAR', n: `Hand Block Print Tablecloth 100% Cotton ${z} - ${c}`, nf: 1, st: 'Active', ch: 'AMAZON_NA', q: 20, pr: 30 });
    if (!(i + j) || rnd() > 0.3) ags.forEach(([ag, cid, st], n) => {
      if (n && (i + j) % 3) return;
      const sp = Math.round((i + j ? 20 + rnd() * 380 / (1 + i / 5) : 700) * (n ? 40 : 100)) / 100, acos = [0.09, 0.2, 0.22, 0.24, 0.3, 0.38, 0.62, 0][Math.floor(rnd() * 8)];
      rows.push({ ag, cid, a, sku, sp, s: acos ? Math.round(sp / acos * 100) / 100 : 0, c: Math.round(sp / 0.7), o: acos ? Math.max(1, Math.round(sp / acos / 34)) : 0, i: Math.round(sp * 31), st });
    });
  }));
  SAVED['imgsnap/SP'] = { chunks: 1 }; SAVED['imgrows/SP_0'] = { r: imgs };
  SAVED['health/SP'] = { chunks: 0, parentNames: { B0CLOTHPAR: 'Tablecloth main' }, rows: health };
  return imgs.length;
}

/* ---------------- the stand-in backend: only reads ---------------- */
const MODE = {}, LOG = [];
function backend(q) {
  if (q.cache) return CACHE[q.cache] ? { ok: true, data: CACHE[q.cache] } : { ok: false, error: 'nothing cached for "' + q.cache + '" yet' };
  return { ok: false, error: 'not in this check' };
}
const fbModule = () => `// Firebase stand-in: one admin account, Firestore in memory (config/api → this server's /exec, the saved stock)
const USER = { email: 'tester@example.com', emailVerified: true, uid: 't1', getIdToken: async () => 'tok' };
const STORE = new Map(Object.entries(Object.assign({ 'perms/tester@example.com': { admin: true }, 'config/api': { url: location.origin + '/exec', key: 'k', writeKey: '' } }, ${JSON.stringify(SAVED)})));
window.__FB = { STORE, writes: [] };
const snapOf = (path, v) => ({ id: String(path).split('/').pop(), ref: { path }, exists: () => v !== undefined, data: () => (v === undefined ? undefined : JSON.parse(JSON.stringify(v))), get: k => (v || {})[k] });
const qsnap = () => ({ docs: [], empty: true, size: 0, forEach() {}, docChanges: () => [] });
export const initializeApp = cfg => ({ cfg });
export const getAuth = () => ({ currentUser: USER });
export const signInWithEmailAndPassword = async () => ({ user: USER });
export const signOut = async () => {};
export const sendEmailVerification = async () => {};
export const sendPasswordResetEmail = async () => {}, setPersistence = async () => {}, indexedDBLocalPersistence = { type: 'LOCAL' }, browserSessionPersistence = { type: 'SESSION' };
export const onAuthStateChanged = (auth, cb) => { setTimeout(() => cb(USER), 30); return () => {}; };
export const getFirestore = () => ({});
export const doc = (db, ...parts) => ({ path: parts.join('/'), id: parts[parts.length - 1] });
export const collection = (db, ...parts) => ({ path: parts.join('/') });
export const getDoc = async ref => snapOf(ref.path, STORE.get(ref.path));
export const setDoc = async (ref, v, o) => { window.__FB.writes.push(ref.path); STORE.set(ref.path, o && o.merge ? Object.assign({}, STORE.get(ref.path), v) : v); };
export const updateDoc = async (ref, v) => { window.__FB.writes.push(ref.path); STORE.set(ref.path, Object.assign({}, STORE.get(ref.path), v)); };
export const deleteDoc = async ref => { window.__FB.writes.push('delete ' + ref.path); STORE.delete(ref.path); };
export const addDoc = async (col, v) => { const p = col.path + '/x' + Math.random().toString(36).slice(2, 8); STORE.set(p, v); window.__FB.writes.push(p); return { id: p.split('/').pop(), path: p }; };
export const query = (c, ...a) => c;
export const orderBy = () => ({});
export const limit = () => ({});
export const where = () => ({});
export const getDocs = async () => qsnap();
export const getDocsFromServer = async () => qsnap();
export const serverTimestamp = () => new Date();
export const onSnapshot = (ref, cb) => { setTimeout(() => { try { cb(ref && ref.id !== undefined && String(ref.path).split('/').length % 2 === 0 ? snapOf(ref.path, STORE.get(ref.path)) : qsnap()); } catch { /* the page's own */ } }, 10); return () => {}; };
export const runTransaction = async (db, fn) => fn({ get: getDoc, set: (r, v) => setDoc(r, v), update: (r, v) => setDoc(r, v, { merge: true }), delete: r => deleteDoc(r) });
`;

/* ---------------- the page: the real build, minus the backend switch ---------------- */
function buildPage() {
  const SWITCH = /<script>\/\* Sellora backend switch:[\s\S]*?<\/script>\n/g;
  const built = assemble();
  if ((built.match(SWITCH) || []).length !== 1) throw new Error('the built page should have exactly one backend switch to take out');
  let page = built.replace(SWITCH, '');
  if (/Sellora backend switch:/.test(page)) throw new Error('the backend switch is still in the page: stopped before anything runs');
  const layout = page.includes('Sellora PPC layout');
  page = page.replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-(app|auth|firestore)\.js/g, '/fb.js')
    .replace(/<link[^>]+fonts\.(googleapis|gstatic)\.com[^>]*>\r?\n?/g, '');                 // no outside fonts
  const mi = page.indexOf('<script type="module">'), mEnd = page.indexOf('</script>', mi);
  page = page.slice(0, mEnd) + '\n;window.__H = c => eval(c);\n' + page.slice(mEnd);    // a hook into the page's one module scope
  return { page, layout };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJson = u => new Promise((res, rej) => http.get(u, r => { let b = ''; r.on('data', d => (b += d)); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } }); }).on('error', rej));
const money = v => '$' + Math.round(v).toLocaleString('en-US');

/** Start the server and Chrome. o: { outside: false (default: outside addresses blocked), out: the screenshot folder } */
async function start(o = {}) {
  const OUT = path.resolve(o.out || process.env.CAMPS_SHOTS || path.join(os.tmpdir(), 'sellora-campaigns-chrome'));
  fs.mkdirSync(OUT, { recursive: true });
  const { page: PAGE, layout: LAYOUT } = buildPage();
  const PUB = path.resolve(__dirname, '..', 'public');
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/exec') {
      let raw = '';
      req.on('data', d => { raw += d; });
      req.on('end', () => {
        const q = Object.fromEntries(u.searchParams.entries());
        let body = null; try { body = raw ? JSON.parse(raw) : null; } catch { body = { unreadable: raw.slice(0, 80) }; }
        LOG.push({ method: req.method, q, body });
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(backend(q, body)));
      });
      return;
    }
    if (u.pathname === '/' || u.pathname === '/index.html') { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(PAGE); return; }
    if (u.pathname === '/fb.js') { res.setHeader('content-type', 'text/javascript; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(fbModule()); return; }
    const f = path.join(PUB, decodeURIComponent(u.pathname));
    if (f.startsWith(PUB) && fs.existsSync(f) && fs.statSync(f).isFile()) { fs.createReadStream(f).pipe(res); return; }
    res.statusCode = 404; res.end('not found');
  });
  const PROF = fs.mkdtempSync(path.join(os.tmpdir(), 'sellora-camps-prof-'));
  let chrome = null, ws = null, stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    try { if (ws) ws.close(); } catch { /* gone */ }
    try { if (chrome && chrome.exitCode == null) chrome.kill(); } catch { /* gone */ }
    try { server.close(); } catch { /* not started */ }
    setTimeout(() => { try { fs.rmSync(PROF, { recursive: true, force: true }); } catch { /* Chrome may still hold a file */ } }, 300);
  };
  process.on('exit', stop);

  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + server.address().port;
  chrome = cp.spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + PROF, '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1366,900', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
  let port = 0;
  for (let i = 0; i < 300 && !port; i++) { await sleep(150);   /* up to 45 s: the first Chrome of a fresh GitHub machine took over 15 */ try { port = +fs.readFileSync(path.join(PROF, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* not up yet */ } }
  if (!port) throw new Error('Chrome did not start (' + CHROME + ')');
  let target = null;
  for (let i = 0; i < 60 && !target; i++) { try { target = (await getJson(`http://127.0.0.1:${port}/json/list`)).find(t => t.type === 'page'); } catch { /* not yet */ } if (!target) await sleep(150); }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0;
  const wait = new Map(), errs = [], blocked = [];
  const send = (method, params) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.addEventListener('message', m => {
    const x = JSON.parse(m.data);
    if (x.id && wait.has(x.id)) { wait.get(x.id)(x); wait.delete(x.id); return; }
    if (x.method === 'Runtime.exceptionThrown') errs.push('EXCEPTION ' + ((x.params.exceptionDetails.exception || {}).description || x.params.exceptionDetails.text));
    if (x.method === 'Runtime.consoleAPICalled' && x.params.type === 'error') errs.push('console.error ' + x.params.args.map(a => a.value || a.description || '').join(' '));
    // every request is paused here: this server's go on, every other one fails at once (unless outside addresses are allowed)
    if (x.method === 'Fetch.requestPaused') {
      const u = x.params.request.url;
      const sw = /^https:\/\/swatch\.test\/([0-9a-f]{6})\.svg$/.exec(u);      // (a made-up product's picture: a square of its colour, answered here)
      if (sw) send('Fetch.fulfillRequest', { requestId: x.params.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'image/svg+xml' }],
        body: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#${sw[1]}"/><g fill="#fff" fill-opacity=".6"><circle cx="10" cy="10" r="4"/><circle cx="30" cy="30" r="4"/><circle cx="30" cy="10" r="2"/><circle cx="10" cy="30" r="2"/></g></svg>`).toString('base64') });
      else if (u.startsWith(BASE) || o.outside) send('Fetch.continueRequest', { requestId: x.params.requestId });
      else { blocked.push(u); send('Fetch.failRequest', { requestId: x.params.requestId, errorReason: 'BlockedByClient' }); }
    }
  });
  const ev = async code => {
    const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error('evaluate: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  const Hm = code => ev(`Promise.resolve(window.__H(${JSON.stringify(code)}))`);
  const until = async (code, ms, what) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 10000)) { try { if (await ev(code)) return true; } catch { /* not yet */ } await sleep(100); } throw new Error('timed out waiting for ' + (what || code)); };
  const txt = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
  // wait until the page stops scrolling (a click may scroll smoothly): still for 4 reads in a row (~320 ms), as the variation harness
  const settle = async () => { let y = -1, same = 0; for (let i = 0; i < 60; i++) { await sleep(80); const n = await ev('window.scrollY'); same = n === y ? same + 1 : 0; if (same >= 3) return; y = n; } };
  // a REAL click: the mouse moved to the element's middle, pressed and released there (Chrome hit-tests it like a person's click)
  const box = async sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  const click = async sel => {
    const b = await box(sel);
    if (!b) throw new Error('nothing to click: ' + sel);
    await settle();
    const c = await box(sel);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', clickCount: 1 });
    await settle();
  };
  const hover = async sel => { const b = await box(sel); if (!b) throw new Error('nothing to hover: ' + sel); await settle(); const c = await box(sel); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y }); await sleep(120); };
  const shot = async (name, full) => {
    const so = { format: 'png' };
    await ev(`(() => { const t = document.getElementById('pkToast'); if (t) t.classList.add('hide'); })()`); // the "Downloaded …" note would cover the screen
    if (full) { const m = await send('Page.getLayoutMetrics'); const c = m.result.cssContentSize || m.result.contentSize; Object.assign(so, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: c.width, height: Math.min(c.height, 16000), scale: 1 } }); }
    const p = await send('Page.captureScreenshot', so);
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, Buffer.from(p.result.data, 'base64'));
    console.log('  (screenshot ' + f + ')');
    return f;
  };
  const size = (w, h, mobile) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!mobile });
  // the buttons fade between the themes: wait for the fade to end before a screenshot
  const theme = async t => { await ev(`document.documentElement.setAttribute('data-theme', ${JSON.stringify(t)})`); await sleep(700); };
  const fresh = async () => { await send('Page.navigate', { url: 'about:blank' }); await sleep(200); const r = await send('Storage.clearDataForOrigin', { origin: BASE, storageTypes: 'all' }); if (r.error) console.log('  (clearing the browser storage: ' + JSON.stringify(r.error) + ')'); };
  const signedIn = () => until(`typeof window.__H === 'function' && !!document.getElementById('appView') && !document.getElementById('appView').classList.contains('hide')`, 30000, 'the app signed in');

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: OUT });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await size(1366, 900);
  return { BASE, OUT, LAYOUT, LOG, MODE, errs, blocked, send, ev, Hm, until, txt, settle, box, click, hover, shot, size, theme, fresh, signedIn, stop };
}

module.exports = { CHROME, canRun, start, sleep, money, CACHE, SP30, CPC30, sum, SAVED, bigParent };
