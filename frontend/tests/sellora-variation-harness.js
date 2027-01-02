/* OUR OWN TEST HELPER (never touched by the sync; not a test itself: run-tests.js runs *-test.js only). The stand-ins behind
 * the real-browser checks of Sales → Variation Insights, shared by tests/sellora-variation-chrome-test.js and by one-off runs
 * (screenshots, a look at the motion):
 *   - made-up figures, dated from today (US Pacific, as the page counts days): 11 products of Ridhi and CPC, 26 weeks;
 *   - a stand-in backend (every call logged) and an in-memory Firebase (one admin test account, the saved stock);
 *   - the page as the Sellora build makes it, minus the backend switch (so nothing can reach a real backend: it stops if the
 *     switch is still there), served by THIS process on 127.0.0.1;
 *   - headless Chrome over the DevTools protocol, with real mouse clicks.
 * OUTSIDE ADDRESSES ARE BLOCKED by default (every request that is not this server's fails at once, and is listed in
 * `blocked`): the checks stay offline, and the page's motion libraries (jsDelivr) do not load, so the page's own "never
 * hidden" path is what is checked. start({ outside: true }) lets them through: only for a one-off look, never in a test.
 * Nothing goes to Amazon, Supabase, Firebase, Claude or mail. stop() ends Chrome and the server. */
/* global WebSocket */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), cp = require('child_process');
const { assemble } = require('../scripts/assemble.js');
const { PAGE: CLOCK } = require('./sellora-test-clock.js');   // before any date below: no midnight comes while a suite runs

const CHROME = [process.env.CHROME, process.env.CHROME_BIN, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe']
  .filter(Boolean).find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } });
const canRun = () => (!CHROME ? 'no Chrome found (set CHROME=<path>)' : typeof WebSocket !== 'function' ? 'this Node has no WebSocket (Node 22 or newer)' : '');

/* ---------------- made-up figures ---------------- */
const pad = n => String(n).padStart(2, '0');
const ptToday = () => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const add = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const sunday = iso => add(iso, -new Date(iso + 'T00:00:00Z').getUTCDay());
const TODAY = ptToday(), YEST = add(TODAY, -1), THIS_WK = sunday(TODAY);
const WEEKS = Array.from({ length: 26 }, (_, i) => add(THIS_WK, -7 * (25 - i)));     // the last one is still running
const LAST = WEEKS[24], PREV = WEEKS[23], FIRST_DAY = '2025-01-01', NOW = new Date(Date.now() - 2 * 3600e3).toISOString();
// [brand, SKU, ASIN, colour, size, sub-category, sales a week, units a week]
const P = [
  ['SP', 'TC-SAGE-6090', 'B0SAGE6090', 'sage green', '60x90', 'Square Tablecloth', 500, 10],
  ['SP', 'TC-SAGE-70R', 'B0SAGE070R', 'sage green', '70 Round', 'Round Tablecloth', 300, 6],
  ['SP', 'TC-RED-6090', 'B0RED06090', 'red', '60x90', 'Square Tablecloth', 100, 2],
  ['SP', 'TC-BLUE-6090', 'B0BLUE6090', 'blue', '60x90', 'Square Tablecloth', 1000, 20],
  ['SP', 'TC-IVORY-6090', 'B0IVOR6090', 'ivory', '60x90', 'Square Tablecloth', 1200, 24],
  ['SP', 'TC-RED-70R', 'B0RED0070R', 'red', '70 Round', 'Round Tablecloth', 100, 2],
  ['SP', 'TC-BLUE-70R', 'B0BLUE070R', 'blue', '70 Round', 'Round Tablecloth', 400, 8],
  ['SP', 'NP-MUSTARD', 'B0MUSTNAPK', 'mustard yellow', 'Set of 4', 'Embroidery Table Napkins', 0, 0],
  ['CPC', 'CPC-NAVY-18', 'B0CPCNAVY1', 'navy blue', '18x18', 'Piping Throw Pillow Cover', 700, 35],
  ['CPC', 'CPC-NAVY-20', 'B0CPCNAVY2', 'navy blue', '20x20', 'Piping Throw Pillow Cover', 300, 12],
  ['CPC', 'CPC-OLIVE-18', 'B0CPCOLIV1', 'olive green', '18x18', 'Piping Throw Pillow Cover', 400, 20],
];
// one week's [sales, units] for a product: Blue 60x90 grows in the last week, Ivory 60x90 shrinks; a year ago everything was 20% lower
function weekOf(p, wk) {
  let s = p[6], u = p[7];
  if (p[1] === 'TC-BLUE-6090' && wk === LAST) { s = 1380; u = 28; }
  if (p[1] === 'TC-IVORY-6090' && wk === LAST) { s = 1000; u = 20; }
  if (p[1] === 'TC-IVORY-6090' && wk === PREV) { s = 1500; u = 30; }
  if (wk.slice(0, 4) < TODAY.slice(0, 4) && wk < WEEKS[0]) { s *= 0.8; u *= 0.8; }
  return [s, u];
}
const dayOf = (p, day) => { const [s, u] = weekOf(p, sunday(day)); return [s / 7, u / 7]; };
const DAYS = []; for (let d = FIRST_DAY; d <= YEST; d = add(d, 1)) DAYS.push(d);
const sum = (list, f) => list.reduce((a, x) => a + f(x), 0);
const GAP = 120;          // Sales Dashboard has $120 more than the products on the last week's Sunday (Ridhi): "not split by product"
const SD = { SP: {}, CPC: {} };
DAYS.forEach(day => ['SP', 'CPC'].forEach(b => {
  const ps = P.filter(p => p[0] === b), s = sum(ps, p => dayOf(p, day)[0]) + (b === 'SP' && day === LAST ? GAP : 0), u = sum(ps, p => dayOf(p, day)[1]);
  SD[b][day] = [Math.round(s * 100) / 100, Math.round(u * 100) / 100, Math.round(u)];
}));
const sdSum = (brands, from, to) => sum(brands, b => sum(Object.keys(SD[b]).filter(d => d >= from && d <= to), d => SD[b][d][0]));
const byB = fn => Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(P.filter(p => p[0] === b).map(p => [p[2], fn(p)]).filter(x => x[1]))]));
const CACHE = {
  weekly: { at: NOW, check: { bad: [] }, rows: byB(p => (p[6] ? Object.fromEntries(WEEKS.filter(w => w <= YEST).map(w => [w, (() => { const ds = DAYS.filter(d => sunday(d) === w); return [sum(ds, d => dayOf(p, d)[1]), sum(ds, d => dayOf(p, d)[0])]; })()])) : null)) },
  adsAsin: { at: NOW, d: byB(p => {
    const v = { 'TC-RED-6090': [1000, 50, 50, 1, 60], 'TC-RED-70R': [2000, 100, 100, 2, 100], 'TC-SAGE-6090': [500, 20, 20, 2, 200], 'TC-BLUE-6090': [500, 20, 20, 2, 200], 'TC-IVORY-6090': [500, 20, 20, 2, 200], 'CPC-NAVY-18': [800, 40, 70, 7, 300] }[p[1]];
    return v ? Object.fromEntries(WEEKS.slice(11, 25).map(w => [w, v])) : null;
  }) },
  sessions: { at: NOW, d: byB(() => Object.fromEntries(WEEKS.slice(0, 25).map(w => [w, [100, 150, 90]]))) },
  dailyAsin: { at: NOW, from: add(YEST, -44), d: byB(p => (p[6] ? Object.fromEntries(DAYS.slice(-45).map(d => [d, [dayOf(p, d)[1], dayOf(p, d)[0]]])) : null)) },
  daily: { at: NOW, d: SD },
};
const CAT = b => Object.fromEntries(P.filter(p => p[0] === b).map(p => [p[1], { asin: p[2], color: p[3], size: p[4], subcat: p[5] }]));
const MONTHS = [...new Set(DAYS.map(d => d.slice(0, 7)))];
const chunkOf = b => Object.fromEntries(P.filter(p => p[0] === b && p[6]).map(p => [p[1], Object.fromEntries(MONTHS.map(m => { const ds = DAYS.filter(d => d.startsWith(m)); return [m, [sum(ds, d => dayOf(p, d)[1]), sum(ds, d => dayOf(p, d)[0])]]; }))]));
// the saved stock; its time (`at`) can be changed by a check (an old stock record) before the page is opened again
const STOCK = {
  'stock/SP': { m: { 'TC-SAGE-6090': 30, 'TC-RED-6090': 60, 'NP-MUSTARD': 340, 'TC-BLUE-6090': 500, 'TC-IVORY-6090': 600, 'TC-SAGE-70R': 200, 'TC-BLUE-70R': 150 }, at: { seconds: Math.floor(Date.now() / 1000) - 3 * 3600 } },
  'stock/CPC': { m: { 'CPC-NAVY-18': 400, 'CPC-OLIVE-18': 150 }, at: { seconds: Math.floor(Date.now() / 1000) - 3 * 3600 } },
};

/* ---------------- the stand-in backend ---------------- */
const MODE = { ai: true, empty: false }, LOG = [];
function backend(q, body) {
  if (q.ai === 'ask' && q.task === 'status') return MODE.ai ? { ok: true, ready: true, monthUsd: 1.24, limitUsd: 80, tasks: [], price: { main: [3, 15, 0.3], fast: [1, 5, 0.1] } } : { ok: true, ready: false };
  if (q.route === 'ai:variation_insight') {
    const f = (body && body.facts) || {};
    return { ok: true, points: ['Stand-in Claude: ' + (f.findings || [])[0], 'Stand-in Claude: ' + (f.findings || [])[1], 'Stand-in Claude: sales were ' + ((f.totals || {}).sales || '') + '.'],
      model: 'claude-haiku-5-5', cached: false, costUsd: 0.002, monthUsd: 1.25, limitUsd: 80 };
  }
  if (q.cache) {
    if (MODE.empty) return q.cache === 'daily' ? { ok: true, data: { at: TODAY, d: {} } } : { ok: true, data: null };
    return CACHE[q.cache] ? { ok: true, data: CACHE[q.cache] } : { ok: false, error: 'not in this check' };
  }
  if (q.sales === 'cat') return { ok: true, map: MODE.empty ? {} : CAT(q.brand) };
  if (q.sales === 'chunk') {
    const all = Object.entries(chunkOf(q.book === '1' ? 'CPC' : 'SP')), first = +q.start === 2, half = Math.ceil(all.length / 2);
    return { ok: true, lastRow: 31000, read: first ? 20000 : 11000, d: Object.fromEntries(first ? all.slice(0, half) : all.slice(half)), next: first ? 20002 : 0, done: !first };
  }
  if (q.ads === 'ppcRange') return { ok: true, reportId: 'r-' + q.brand + '-' + q.start };
  if (q.ads === 'ppcStatus') return { ok: true, status: 'COMPLETED', ready: true };
  if (q.ads === 'ppcFetch') return { ok: true, asins: q.brand === 'SP' ? { B0RED06090: [4000, 200, 200, 4, 240], B0SAGE6090: [2000, 80, 80, 8, 800] } : { B0CPCNAVY1: [3200, 160, 280, 28, 1200] } };
  return { ok: false, error: 'not in this check' };
}
// docs: more Firestore documents for a check (start({ docs })), e.g. the Dashboard's PPC & Organic and Sales Analysis stores
const fbModule = (docs = {}) => `// Firebase stand-in: one admin account, Firestore in memory (config/api → this server's /exec, the saved stock)
const USER = { email: 'tester@example.com', emailVerified: true, uid: 't1', getIdToken: async () => 'tok' };
const STORE = new Map(Object.entries(Object.assign({ 'perms/tester@example.com': { admin: true }, 'config/api': { url: location.origin + '/exec', key: 'k', writeKey: '' } }, ${JSON.stringify(STOCK)}, ${JSON.stringify(docs)})));
window.__FB = { STORE, writes: [], deny: [], down: [] };
// window.__FB.deny: paths (or their start) the database refuses, as a missing Firebase rule does (off unless a check sets it)
// window.__FB.down: the same for paths the database does not answer for, as in an outage
const refuse = path => { if (window.__FB.down.some(p => String(path).startsWith(p))) throw new Error('ERP data 503: no connection to the server'); if (window.__FB.deny.some(p => String(path).startsWith(p))) throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); };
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
export const getDoc = async ref => { refuse(ref.path); return snapOf(ref.path, STORE.get(ref.path)); };
export const setDoc = async (ref, v, o) => { refuse(ref.path); window.__FB.writes.push(ref.path); STORE.set(ref.path, o && o.merge ? Object.assign({}, STORE.get(ref.path), v) : v); };
export const updateDoc = async (ref, v) => { window.__FB.writes.push(ref.path); STORE.set(ref.path, Object.assign({}, STORE.get(ref.path), v)); };
export const deleteDoc = async ref => { window.__FB.writes.push('delete ' + ref.path); STORE.delete(ref.path); };
export const addDoc = async (col, v) => { const p = col.path + '/x' + Math.random().toString(36).slice(2, 8); STORE.set(p, v); window.__FB.writes.push(p); return { id: p.split('/').pop(), path: p }; };
export const query = (c, ...a) => c;
export const orderBy = () => ({});
export const limit = () => ({});
export const where = () => ({});
export const getDocs = async () => qsnap();
export const getDocsFromServer = async c => { if (c) refuse(c.path); return qsnap(); };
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

/** Start the server and Chrome. o: { outside: false (default: outside addresses blocked), out: the screenshot folder,
 *  docs: more Firestore documents ({ 'path/id': data }), backend: q => an answer for a request this file does not stand in for
 *  (asked first; undefined = this file's own answer) — both left out by the Variation Insights checks;
 *  fb: text => text, changes the Firebase stand-in (tests/sellora-login-chrome-test.js: nobody is signed in yet) }. */
async function start(o = {}) {
  const OUT = path.resolve(o.out || process.env.VINS_SHOTS || path.join(os.tmpdir(), 'sellora-variation-chrome'));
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
        const own = typeof o.backend === 'function' ? o.backend(q, body) : undefined;
        res.end(JSON.stringify(own !== undefined ? own : backend(q, body)));
      });
      return;
    }
    if (u.pathname === '/' || u.pathname === '/index.html') { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(PAGE); return; }
    if (u.pathname === '/fb.js') { res.setHeader('content-type', 'text/javascript; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end((o.fb || String)(fbModule(o.docs))); return; }
    const f = path.join(PUB, decodeURIComponent(u.pathname));
    if (f.startsWith(PUB) && fs.existsSync(f) && fs.statSync(f).isFile()) { fs.createReadStream(f).pipe(res); return; }
    res.statusCode = 404; res.end('not found');
  });
  const PROF = fs.mkdtempSync(path.join(os.tmpdir(), 'sellora-vins-prof-'));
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
      if (u.startsWith(BASE) || o.outside) send('Fetch.continueRequest', { requestId: x.params.requestId });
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
  // wait until the page stops scrolling (a click may scroll smoothly to a section). STILL FOR 4 READS IN A ROW (~320 ms), not
  // 2: on a slow machine (CI) a smooth scroll can start a frame or two after the click, and two equal reads before it starts
  // ended the wait too early, so "lands just under the bar" was checked mid-scroll and failed now and then.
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
  await send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: OUT });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await size(1366, 900);
  return { BASE, OUT, LAYOUT, LOG, MODE, STOCK, errs, blocked, send, ev, Hm, until, txt, settle, box, click, hover, shot, size, theme, fresh, signedIn, stop };
}

module.exports = { CHROME, canRun, start, sleep, money, pad, add, sunday, sum, sdSum, weekOf, P, GAP, TODAY, YEST, LAST, PREV, WEEKS };
