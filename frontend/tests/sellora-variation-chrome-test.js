/* OUR OWN TEST (never touched by the sync): Sales → Variation Insights in a real browser (headless Chrome), with real clicks.
 * The page as the Sellora build makes it (scripts/assemble.js: Sellora's PPC layout and its read-only hook included, as
 * people see it) WITHOUT the backend switch, so nothing can reach a real backend (the test stops if the switch is still
 * there). It is served by THIS process on 127.0.0.1 with a stand-in backend (made-up figures, every call logged) and Firebase replaced by an in-memory
 * stand-in (one admin test account). Nothing goes to Amazon, Supabase, Firebase, Claude or mail. The server and Chrome are
 * started here and both stopped at the end (also on a failure).
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: VINS_SHOTS=<dir>, else <OS temp>/sellora-variation-chrome.   CHROME=<path> for another browser.
 *   node tests/sellora-variation-chrome-test.js */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), cp = require('child_process');
const { assemble } = require('../scripts/assemble.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 400) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));

/* ---------------- Chrome, or SKIP ---------------- */
const CHROME = [process.env.CHROME, process.env.CHROME_BIN, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe']
  .filter(Boolean).find(p => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } });
if (!CHROME || typeof WebSocket !== 'function') {
  const why = !CHROME ? 'no Chrome found (set CHROME=<path>)' : 'this Node has no WebSocket (Node 22 or newer)';
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}
const OUT = path.resolve(process.env.VINS_SHOTS || path.join(os.tmpdir(), 'sellora-variation-chrome'));
fs.mkdirSync(OUT, { recursive: true });

/* ---------------- made-up figures, dated from today (US Pacific, as the page counts days) ---------------- */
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
  sessions: { at: NOW, d: byB(p => Object.fromEntries(WEEKS.slice(0, 25).map(w => [w, [100, 150, 90]]))) },
  dailyAsin: { at: NOW, from: add(YEST, -44), d: byB(p => (p[6] ? Object.fromEntries(DAYS.slice(-45).map(d => [d, [dayOf(p, d)[1], dayOf(p, d)[0]]])) : null)) },
  daily: { at: NOW, d: SD },
};
const CAT = b => Object.fromEntries(P.filter(p => p[0] === b).map(p => [p[1], { asin: p[2], color: p[3], size: p[4], subcat: p[5] }]));
const MONTHS = [...new Set(DAYS.map(d => d.slice(0, 7)))];
const chunkOf = b => Object.fromEntries(P.filter(p => p[0] === b && p[6]).map(p => [p[1], Object.fromEntries(MONTHS.map(m => { const ds = DAYS.filter(d => d.startsWith(m)); return [m, [sum(ds, d => dayOf(p, d)[1]), sum(ds, d => dayOf(p, d)[0])]]; }))]));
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
const FB = `// Firebase stand-in: one admin account, Firestore in memory (config/api → this server's /exec, the saved stock)
const USER = { email: 'tester@example.com', emailVerified: true, uid: 't1', getIdToken: async () => 'tok' };
const STORE = new Map(Object.entries(Object.assign({ 'perms/tester@example.com': { admin: true }, 'config/api': { url: location.origin + '/exec', key: 'k', writeKey: '' } }, ${JSON.stringify(STOCK)})));
window.__FB = { STORE, writes: [] };
const snapOf = (path, v) => ({ id: String(path).split('/').pop(), ref: { path }, exists: () => v !== undefined, data: () => (v === undefined ? undefined : JSON.parse(JSON.stringify(v))), get: k => (v || {})[k] });
const qsnap = () => ({ docs: [], empty: true, size: 0, forEach() {}, docChanges: () => [] });
export const initializeApp = cfg => ({ cfg });
export const getAuth = () => ({ currentUser: USER });
export const signInWithEmailAndPassword = async () => ({ user: USER });
export const signOut = async () => {};
export const sendEmailVerification = async () => {};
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
export const onSnapshot = (ref, cb) => { setTimeout(() => { try { cb(ref && ref.id !== undefined && String(ref.path).split('/').length % 2 === 0 ? snapOf(ref.path, STORE.get(ref.path)) : qsnap()); } catch (e) { /* the page's own */ } }, 10); return () => {}; };
export const runTransaction = async (db, fn) => fn({ get: getDoc, set: (r, v) => setDoc(r, v), update: (r, v) => setDoc(r, v, { merge: true }), delete: r => deleteDoc(r) });
`;
/* the real build, minus the backend switch: every call goes to the stand-in below, never to a real backend */
const SWITCH = /<script>\/\* Sellora backend switch:[\s\S]*?<\/script>\n/g;
const BUILT = assemble();
if ((BUILT.match(SWITCH) || []).length !== 1) { console.log('FAIL the built page should have exactly one backend switch to take out'); process.exit(1); }
let PAGE = BUILT.replace(SWITCH, '');
if (/Sellora backend switch:/.test(PAGE)) { console.log('FAIL the backend switch is still in the page: stopped before anything runs'); process.exit(1); }
const LAYOUT = PAGE.includes('Sellora PPC layout');
const nFb = (PAGE.match(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-(app|auth|firestore)\.js/g) || []).length;
PAGE = PAGE.replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-(app|auth|firestore)\.js/g, '/fb.js')
  .replace(/<link[^>]+fonts\.(googleapis|gstatic)\.com[^>]*>\r?\n?/g, '');                 // no outside fonts: the check stays offline
const mi = PAGE.indexOf('<script type="module">'), mEnd = PAGE.indexOf('</script>', mi);
PAGE = PAGE.slice(0, mEnd) + '\n;window.__H = c => eval(c);\n' + PAGE.slice(mEnd);    // a hook into the page's one module scope
const PUB = path.resolve(__dirname, '..', 'public');
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/exec') {
    let raw = '';
    req.on('data', d => { raw += d; });
    req.on('end', () => {
      const q = Object.fromEntries(u.searchParams.entries());
      let body = null; try { body = raw ? JSON.parse(raw) : null; } catch (e) { body = { unreadable: raw.slice(0, 80) }; }
      LOG.push({ method: req.method, q, body });
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(backend(q, body)));
    });
    return;
  }
  if (u.pathname === '/' || u.pathname === '/index.html') { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(PAGE); return; }
  if (u.pathname === '/fb.js') { res.setHeader('content-type', 'text/javascript; charset=utf-8'); res.end(FB); return; }
  const f = path.join(PUB, decodeURIComponent(u.pathname));
  if (f.startsWith(PUB) && fs.existsSync(f) && fs.statSync(f).isFile()) { fs.createReadStream(f).pipe(res); return; }
  res.statusCode = 404; res.end('not found');
});

/* ---------------- Chrome over the DevTools protocol ---------------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJson = u => new Promise((res, rej) => http.get(u, r => { let b = ''; r.on('data', d => (b += d)); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } }); }).on('error', rej));
const PROF = fs.mkdtempSync(path.join(os.tmpdir(), 'sellora-vins-prof-'));
let chrome = null, ws = null;
function stopAll() {
  try { if (ws) ws.close(); } catch (e) { /* gone */ }
  try { if (chrome && chrome.exitCode == null) chrome.kill(); } catch (e) { /* gone */ }
  try { server.close(); } catch (e) { /* not started */ }
}
process.on('exit', () => { stopAll(); try { fs.rmSync(PROF, { recursive: true, force: true }); } catch (e) { /* Chrome may still hold a file */ } });

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + server.address().port;
  chrome = cp.spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + PROF, '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1366,900', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
  let port = 0;
  for (let i = 0; i < 100 && !port; i++) { await sleep(150); try { port = +fs.readFileSync(path.join(PROF, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) { /* not up yet */ } }
  if (!port) throw new Error('Chrome did not start (' + CHROME + ')');
  let target = null;
  for (let i = 0; i < 60 && !target; i++) { try { target = (await getJson(`http://127.0.0.1:${port}/json/list`)).find(t => t.type === 'page'); } catch (e) { /* not yet */ } if (!target) await sleep(150); }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0;
  const wait = new Map(), errs = [];
  ws.addEventListener('message', m => {
    const x = JSON.parse(m.data);
    if (x.id && wait.has(x.id)) { wait.get(x.id)(x); wait.delete(x.id); return; }
    if (x.method === 'Runtime.exceptionThrown') errs.push('EXCEPTION ' + ((x.params.exceptionDetails.exception || {}).description || x.params.exceptionDetails.text));
    if (x.method === 'Runtime.consoleAPICalled' && x.params.type === 'error') errs.push('console.error ' + x.params.args.map(a => a.value || a.description || '').join(' '));
  });
  const send = (method, params) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async code => {
    const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error('evaluate: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  const Hm = code => ev(`Promise.resolve(window.__H(${JSON.stringify(code)}))`);
  const until = async (code, ms, what) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 10000)) { try { if (await ev(code)) return true; } catch (e) { /* not yet */ } await sleep(100); } throw new Error('timed out waiting for ' + (what || code)); };
  const txt = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
  // wait until the page stops scrolling (a card's click scrolls smoothly to its view)
  const settle = async () => { let y = -1; for (let i = 0; i < 30; i++) { await sleep(80); const n = await ev('window.scrollY'); if (n === y) return; y = n; } };
  // a REAL click: the mouse moved to the element's middle, pressed and released there (Chrome hit-tests it like a person's click)
  const box = async sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  const click = async sel => {
    const b = await box(sel);
    if (!b) throw new Error('nothing to click: ' + sel);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b.x, y: b.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
    await settle();
  };
  const hover = async sel => { const b = await box(sel); if (!b) throw new Error('nothing to hover: ' + sel); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b.x, y: b.y }); await sleep(120); };
  const shot = async (name, full) => {
    const o = { format: 'png' };
    await ev(`(() => { const t = document.getElementById('pkToast'); if (t) t.classList.add('hide'); })()`); // the "Downloaded …" note would cover the screen
    if (full) { const m = await send('Page.getLayoutMetrics'); const c = m.result.cssContentSize || m.result.contentSize; Object.assign(o, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: c.width, height: Math.min(c.height, 7000), scale: 1 } }); }
    const p = await send('Page.captureScreenshot', o);
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, Buffer.from(p.result.data, 'base64'));
    console.log('  (screenshot ' + f + ')');
  };
  const size = (w, h, mobile) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!mobile });
  // the buttons fade between the themes: wait for the fade to end before a screenshot
  const theme = async t => { await ev(`document.documentElement.setAttribute('data-theme', ${JSON.stringify(t)})`); await sleep(600); };
  const fresh = async () => { await send('Page.navigate', { url: 'about:blank' }); await sleep(200); const r = await send('Storage.clearDataForOrigin', { origin: BASE, storageTypes: 'all' }); if (r.error) console.log('  (clearing the browser storage: ' + JSON.stringify(r.error) + ')'); };
  const signedIn = () => until(`typeof window.__H === 'function' && !!document.getElementById('appView') && !document.getElementById('appView').classList.contains('hide')`, 30000, 'the app signed in');
  const loaded = () => until(`!!document.querySelector('#vinsPane .vins-kpis, #vinsPane .vins-why')`, 20000, 'Variation Insights drawn');
  const money = v => '$' + Math.round(v).toLocaleString('en-US');

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: OUT });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await size(1366, 900);

  console.log('== the menu: Sales → 1 · Overview, right after Sales Dashboard ==');
  await send('Page.navigate', { url: BASE + '/' });
  await signedIn();
  await theme('light');
  eq('the Overview column: Sales Dashboard, then Variation Insights', await ev(`[...document.querySelector('#secSales .navcol').querySelectorAll('button.nav')].map(b => b.id + ':' + b.textContent)`),
    ['tabSales:Sales Dashboard', 'tabVins:Variation Insights']);
  ok('…and the Sales menu lists it (data-tabs), so it opens with the Sales Dashboard right', /(^|,)vins(,|$)/.test(await ev(`document.getElementById('grpSales').dataset.tabs`)));
  const writes0 = await ev('window.__FB.writes.length'), log0 = LOG.length;
  await click('#grpSales');
  await click('#tabVins');
  await until(`!document.getElementById('paneVins').classList.contains('hide')`, 8000, 'the pane shown');
  await loaded();
  eq('the page title', await txt('#pageTitle'), 'Variation Insights');
  ok('the address says #vins', (await ev('location.hash')) === '#vins', await ev('location.hash'));
  ok('Sellora\'s PPC layout is on (as people see the page) and leaves this Sales screen alone: header, data line and footer show',
    LAYOUT && await ev(`document.documentElement.classList.contains('sx-on') && !document.body.classList.contains('sx-ads')
      && ['#vinsPane .pk-hdr', '#vinsDl', '#vinsPane .pk-foot'].every(s => { const e = document.querySelector(s); return e && e.getClientRects().length > 0; })`),
    await ev(`JSON.stringify({ layout: ${LAYOUT}, on: document.documentElement.className, ads: document.body.classList.contains('sx-ads') })`));

  console.log('== the headline: Sales Dashboard\'s total, the split under it, the gap shown ==');
  const wkFrom = LAST, wkTo = add(LAST, 6), split = sum(P, p => weekOf(p, LAST)[0]);
  const sdAll = sdSum(['SP', 'CPC'], wkFrom, wkTo);
  eq('Both: Sales Dashboard\'s total for the last complete week', await txt('#vinsPane .vins-kpi-main .vins-kpi-v'), money(sdAll));
  const sub = await txt('#vinsPane .vins-kpi-main .vins-kpi-s');
  ok('…the gap is on screen: $120 not split by product, and what the products add up to', sub.includes(money(GAP) + ' (') && /not split by product/.test(sub) && sub.includes(money(split)), sub);
  const trendNote = await txt('#vinsView .vins-take');
  ok('…the trend\'s note says its line is the products, with Sales Dashboard\'s total beside it', trendNote.includes('The products add up to ' + money(split)) && trendNote.includes('Sales Dashboard: ' + money(sdAll)), trendNote);
  ok('…the window is named', /Sales · \w{3} \d+–/.test(await txt('#vinsPane .vins-kpi-main .vins-kpi-l')), await txt('#vinsPane .vins-kpi-main .vins-kpi-l'));
  const dl = await txt('#vinsDl');
  ok('"Data as of" names every source with its time', /^Data as of/.test(dl) && ['Catalogue', 'Weekly sales', 'Weekly ads', 'Sessions', 'Last 45 days', 'Stock', 'Sales Dashboard'].every(n => dl.includes(n)), dl);

  console.log('== the action cards ==');
  const kinds = await ev(`[...document.querySelectorAll('#vinsPane .vins-cards [data-vcard]')].map(b => b.dataset.vcard)`);
  eq('six cards, most urgent first: Restock, Ad money wasted, Shrinking, Dead stock, Growing, Add a size', kinds, ['restock', 'waste', 'shrink', 'dead', 'grow', 'size']);
  const cardTxt = await ev(`[...document.querySelectorAll('#vinsPane .vins-card-main')].map(b => b.innerText.replace(/\\s+/g, ' ').trim())`);
  const pct = v => (Math.abs(v) >= 0.1 ? Math.round(v * 100) + '%' : (v * 100).toFixed(1) + '%');
  const redTxt = pct(150 / 280) + ' of ad spend, ' + pct(200 / 5180) + ' of sales';     // Both: Red's $150 of $280 ads, $200 of $5,180 sales
  ok('each with the number behind it', /Restock Sage Green Square Tablecloth 60 x 90 \(Ridhi\) 21 days left, sells 1\.4\/day/.test(cardTxt[0]) && cardTxt[1].includes(redTxt)
    && /340 units, no sale in 30 days/.test(cardTxt[3]) && /Ivory 70 Round/.test(cardTxt[5]), cardTxt.join(' | '));
  await shot('1-laptop-light-overview', true);
  await click('#vinsPane [data-vcard="restock"]');
  eq('a click on Restock opens Stock, filtered to it', [await txt('#vinsPane .vins-tabs button.on'), await txt('#vinsPane .vins-chip')], ['Stock', 'Restock (1) ✕']);
  eq('…the Stock table shows that one product', await ev(`[...document.querySelectorAll('#vinsPane .vins-table tbody tr')].map(r => r.cells[0].textContent)`), ['Sage Green Square Tablecloth 60 x 90 (Ridhi)']);
  await shot('2-laptop-restock-clicked');
  await click('#vinsPane [data-vcard="restock"]');
  ok('a second click puts everything back', !(await ev(`!!document.querySelector('#vinsPane .vins-chip')`)));
  await click('#vinsPane [data-vcard="waste"]');
  eq('Ad money wasted opens Colours on Red', [await txt('#vinsPane .vins-tabs button.on'), await txt('#vinsPane .vins-chip')], ['Colours', 'Colour: Red ✕']);
  await click('#vinsPane .vins-chip-all');

  console.log('== the views: one idea per chart, numbers on hover, a click filters ==');
  await click('#vinsPane [data-vtab="overview"]');
  await Hm(`document.querySelectorAll('#vinsPane .vins-hit')[vinsCtx(VS.D, vinsState()).w.last].setAttribute('data-test', 'win')`);
  await hover('#vinsPane [data-test="win"]');
  const tip = await txt('#vinsTip');
  ok('hover on the last complete week: its figures in a tip', await ev(`!document.getElementById('vinsTip').hidden`) && tip.includes('Sales ' + money(split)), tip);
  ok('…and the crosshair moves there', (await ev(`document.querySelector('#vinsPane .vins-xh').getAttribute('visibility')`)) === 'visible');
  await shot('3-laptop-hover-tip');
  await click('#vinsPane .vins-bars .vins-bar[data-f="color|Blue"]');
  eq('a click on Blue filters everything: the chip', await txt('#vinsPane .vins-chip'), 'Colour: Blue ✕');
  ok('…and the "In view" figure is Blue\'s ($1,780)', (await ev(`[...document.querySelectorAll('#vinsPane .vins-kpi')].map(k => k.textContent).find(t => /In view/.test(t)) || ''`)).includes('$1,780'));
  await click('#vinsPane .vins-chip-all');
  const views = {};
  for (const [k] of [['colours'], ['sizes'], ['cats'], ['products'], ['stock'], ['table']]) {
    await click(`#vinsPane [data-vtab="${k}"]`);
    views[k] = { charts: await ev(`document.querySelectorAll('#vinsView .vins-chart').length`), first: await ev(`(() => { const b = document.querySelector('#vinsView .vins-bar'); return b ? b.getAttribute('aria-label') : ''; })()`),
      takes: await ev(`[...document.querySelectorAll('#vinsView .vins-take')].filter(p => p.textContent.trim()).length`) };
  }
  ok('every view draws its charts, each with a takeaway', Object.values(views).every(v => v.charts >= 1 && v.takes >= 1), JSON.stringify(views));
  eq('Colours: Blue first, $1,780', views.colours.first, 'Blue: $1,780');
  eq('Sizes: 60 x 90 first, $2,980', views.sizes.first, '60 x 90: $2,980');
  eq('Categories: Tablecloth first, $3,780', views.cats.first, 'Tablecloth: $3,780');
  await click('#vinsPane [data-vtab="sizes"]');
  ok('the colour × size grid marks the size to add (Ivory 70 Round)', await ev(`[...document.querySelectorAll('#vinsView .vins-heat tbody tr')].some(r => /Ivory/.test(r.cells[0].textContent) && [...r.cells].some(c => c.classList.contains('add')))`));
  await shot('4-laptop-sizes-heat');
  await click('#vinsPane [data-vtab="table"]');
  eq('Period table: the window column\'s Total is the products\' sum', await ev(`(() => { const t = document.querySelector('#vinsView .vins-ptable tr.tot td.win'); return t ? t.textContent : null; })()`), money(split));
  await click('#vinsPane [data-vtab="overview"]');

  console.log('== Week vs last year: greyed out, with the reason ==');
  const yoy = await ev(`(() => { const b = document.querySelector('#vinsPane [data-vc="yoy"]'); return { dis: b.disabled, t: b.title }; })()`);
  ok('vs last year is disabled for Week, and says why', yoy.dis && /26 weeks/.test(yoy.t), JSON.stringify(yoy));
  ok('…the reason is on screen too', /Month or Quarter only/.test(await txt('#vinsPane .vins-note')));

  console.log('== one brand and both ==');
  await click('#vinsPane [data-vb="SP"]');
  eq('Ridhi: Sales Dashboard\'s Ridhi total', await txt('#vinsPane .vins-kpi-main .vins-kpi-v'), money(sdSum(['SP'], wkFrom, wkTo)));
  await click('#vinsPane [data-vb="CPC"]');
  eq('CPC: its total', await txt('#vinsPane .vins-kpi-main .vins-kpi-v'), money(sdSum(['CPC'], wkFrom, wkTo)));
  ok('…which matches its products exactly', /Matches Sales Dashboard/.test(await txt('#vinsPane .vins-kpi-main .vins-kpi-s')));
  await click('#vinsPane [data-vb="ALL"]');

  console.log('== ✨ Insights: the price before the click, Claude only on a click ==');
  const aiBtn = await txt('#vinsPane [data-vact="ai"]');
  ok('the button shows the price first', /^✨ Ask AI · about \$0\.00\d$/.test(aiBtn), aiBtn);
  ok('nothing was asked of Claude before the click', !LOG.some(x => x.q.route === 'ai:variation_insight'));
  ok('Sellora\'s own points are there without AI (3–6)', await ev(`(() => { const n = document.querySelectorAll('#vinsPane .vins-pts li').length; return n >= 3 && n <= 6; })()`));
  await click('#vinsPane [data-vact="ai"]');
  await until(`/Written by Claude/.test(document.querySelector('#vinsPane .vins-ins-f').textContent)`, 8000, 'Claude\'s points');
  const asks = LOG.filter(x => x.q.route === 'ai:variation_insight');
  ok('one POST to ?route=ai:variation_insight, with the brand and the findings only', asks.length === 1 && asks[0].method === 'POST' && asks[0].body.ai === 'variation_insight' && asks[0].body.brand === 'ALL'
    && Array.isArray(asks[0].body.facts.findings) && asks[0].body.facts.findings.length >= 3 && asks[0].body.idToken === 'tok', JSON.stringify(asks[0] && asks[0].body).slice(0, 300));
  ok('Claude\'s points are shown', /Stand-in Claude/.test(await txt('#vinsPane .vins-pts')));
  ok('…with the month\'s AI spend', /AI used this month: \$1\.25 of \$80/.test(await txt('#vinsPane .vins-ins-f')), await txt('#vinsPane .vins-ins-f'));
  await shot('5-laptop-ai-insights');

  console.log('== Month and Quarter (the monthly orders, the monthly ad reports) ==');
  await Hm('VINS_AD_POLL_MS.fill(150)');
  await click('#vinsPane [data-vg="month"]');
  await until(`window.__H('!!(VINS.mon && VINS.mon.done && VINS.mon.ad.state === "done")')`, 20000, 'the months and their ad reports');
  await sleep(200);
  const lastMonth = (() => { const m = TODAY.slice(0, 7), t = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 2; return Math.floor(t / 12) + '-' + pad(t % 12 + 1); })();
  const mEnd = add(TODAY.slice(0, 7) + '-01', -1);                       // the last day of the last complete month
  const mSd = sdSum(['SP', 'CPC'], lastMonth + '-01', mEnd);
  eq('Month: Sales Dashboard\'s total for the last complete month', await txt('#vinsPane .vins-kpi-main .vins-kpi-v'), money(mSd));
  ok('…the chunk walk was read in 2 calls per brand', LOG.filter(x => x.q.sales === 'chunk').length === 4);
  await click('#vinsPane [data-vc="yoy"]');
  const lySd = sdSum(['SP', 'CPC'], (+lastMonth.slice(0, 4) - 1) + lastMonth.slice(4) + '-01', (+mEnd.slice(0, 4) - 1) + mEnd.slice(4));
  const chg = mSd / lySd - 1, chgTxt = (chg >= 0 ? '+' : '−') + (Math.abs(chg) >= 0.1 ? Math.round(Math.abs(chg) * 100) : (Math.abs(chg) * 100).toFixed(1)) + '%';
  ok('Month vs last year: the change against the same month last year', (await txt('#vinsPane .vins-kpi-main .vins-kpi-c')).startsWith(chgTxt + ' vs last year'), await txt('#vinsPane .vins-kpi-main .vins-kpi-c') + ' (want ' + chgTxt + ')');
  await shot('6-laptop-month-vs-last-year');
  await click('#vinsPane [data-vg="quarter"]');
  ok('Quarter draws (Sales Dashboard\'s total or the split)', /^\$[\d,]+$/.test(await txt('#vinsPane .vins-kpi-main .vins-kpi-v')), await txt('#vinsPane .vins-kpi-main .vins-kpi-v'));
  await click('#vinsPane [data-vg="week"]');
  eq('back to Week: vs last year falls back to vs previous', await ev(`document.querySelector('#vinsPane [data-vc="prev"]').classList.contains('on')`), true);

  console.log('== speed: a click redraws in well under a second ==');
  const tDraw = await Hm('(() => { const t = performance.now(); vinsDraw(); return performance.now() - t; })()');
  const tModel = await Hm('(() => { const t = performance.now(); VS.ver++; vinsDraw(); return performance.now() - t; })()');
  console.log(`  (a redraw ${Math.round(tDraw)} ms; with the model rebuilt ${Math.round(tModel)} ms)`);
  ok('a redraw under 300 ms, a rebuild of the model under 1 s', tDraw < 300 && tModel < 1000, tDraw + ' / ' + tModel);

  console.log('== Refresh and Download Excel ==');
  const nWk = LOG.filter(x => x.q.cache === 'weekly').length;
  await click('#vinsPane [data-vact="refresh"]');
  await until(`window.__H('!VINS.busy')`, 10000, 'the refresh');
  ok('Refresh reads the caches again from the backend', LOG.filter(x => x.q.cache === 'weekly').length === nWk + 1);
  await click('#vinsPane [data-pkxl="vins"]');
  await sleep(800);
  const xl = fs.readdirSync(OUT).filter(f => /^Sellora_VariationInsights_.*\.xlsx$/.test(f));
  ok('Download Excel writes the workbook (Sellora_VariationInsights_…xlsx)', xl.length >= 1, fs.readdirSync(OUT).join(', '));

  console.log('== laptop dark, phone light and dark ==');
  await theme('dark');
  await Hm('vinsDraw()');
  await shot('7-laptop-dark', true);
  await theme('light');
  await size(390, 844, true);
  await sleep(400);
  await Hm(`typeof setNavOpen === 'function' && setNavOpen(false, false); const t = document.getElementById('pkToast'); if (t) t.classList.add('hide'); vinsDraw();`);
  await sleep(300);
  ok('phone: no sideways scrolling (the tables scroll in their own box)', await ev('document.documentElement.scrollWidth <= 392'), await ev('document.documentElement.scrollWidth'));
  ok('phone: the cards stack in one column', await ev(`(() => { const c = [...document.querySelectorAll('#vinsPane .vins-card')]; return c.length > 1 && c[1].getBoundingClientRect().top > c[0].getBoundingClientRect().bottom - 2; })()`));
  ok('phone: a number box left alone on its row fills the row', await ev(`(() => { const k = [...document.querySelectorAll('#vinsPane .vins-kpi')], l = k[k.length - 1]; return k.length % 2 === 1 || Math.abs(l.getBoundingClientRect().width - l.parentElement.getBoundingClientRect().width) < 2; })()`),
    await ev(`(() => { const k = [...document.querySelectorAll('#vinsPane .vins-kpi')], l = k[k.length - 1]; return k.length + ' boxes; last ' + Math.round(l.getBoundingClientRect().width) + ' of ' + Math.round(l.parentElement.getBoundingClientRect().width) + ' px; grid-column ' + getComputedStyle(l).gridColumnStart + '/' + getComputedStyle(l).gridColumnEnd; })()`));
  await shot('8-phone-light', true);
  await theme('dark');
  await shot('9-phone-dark', true);
  await theme('light');
  await size(1366, 900);

  console.log('== this screen saves nothing and changes nothing ==');
  // history/lsync_state: the Listing sync's own record, written by that screen's background run (listing/listing-bf.js), not this one
  eq('no Firestore write since the screen opened (other than the Listing sync\'s own background record)', (await ev('window.__FB.writes')).slice(writes0).filter(p => p !== 'history/lsync_state'), []);
  const posts = LOG.slice(log0).filter(x => x.method !== 'GET');
  eq('the only POST is the ✨ Ask AI click', posts.map(x => x.q.route), ['ai:variation_insight']);

  console.log('== AI off: the box works without it ==');
  MODE.ai = false;
  await fresh();
  await send('Page.navigate', { url: BASE + '/#vins' });
  await signedIn();
  await loaded();
  await sleep(300);
  ok('no ✨ Ask AI button', !(await ev(`!!document.querySelector('#vinsPane [data-vact="ai"]')`)));
  ok('…Sellora\'s own points, and it says AI is not set up', /AI is not set up/.test(await txt('#vinsPane .vins-ins-f')) && (await ev(`document.querySelectorAll('#vinsPane .vins-pts li').length`)) >= 3,
    (await txt('#vinsPane .vins-ins-f')) + ' | points: ' + (await txt('#vinsPane .vins-pts')) + ' | cards: ' + (await ev(`[...document.querySelectorAll('#vinsPane .vins-cards [data-vcard]')].map(b => b.dataset.vcard).join()`)) + ' | kpi: ' + (await txt('#vinsPane .vins-kpi-main')));

  console.log('== empty data ==');
  MODE.empty = true;
  await fresh();
  await send('Page.navigate', { url: BASE + '/#vins' });
  await signedIn();
  await loaded();
  ok('no figures: it says so, no headline, no crash', /No weekly figures came back/.test(await txt('#vinsPane .vins-why')) && !(await ev(`!!document.querySelector('#vinsPane .vins-kpis')`)), await txt('#vinsPane'));
  await shot('10-empty');

  console.log('== page errors ==');
  eq('no error on the page', errs, []);
})().catch(e => { fail++; console.log('  FAIL ' + (e && e.stack || e)); }).finally(() => {
  stopAll();
  console.log(`\n${pass} passed, ${fail} failed`);
  setTimeout(() => process.exit(fail ? 1 : 0), 300);
});
