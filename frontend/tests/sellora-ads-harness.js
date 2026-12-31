/* OUR OWN TEST HELPER (never touched by the sync; not a test itself: run-tests.js runs *-test.js only). The stand-ins behind
 * the real-browser checks of the ADVERTISING pages (Overview, Product Performance, Live vs Last Year, Search Term Analysis,
 * N-Gram Analysis, Placement, Dayparting, Inventory Guard, Deal Calendar, PPC History, Today), shared by
 * tests/sellora-ads-look-chrome-test.js and the checks that come after it (dark mode, tables, page fixes, Campaigns):
 *   - made-up ads caches for Ridhi (SP) and Cotton Print Club (CPC), dated from today (US Pacific, as the page counts days):
 *     daily sales, daily ad figures, search terms, targets, ad groups, Amazon's record (adEntities), placements, weekly and
 *     daily product figures, sessions;
 *   - a stand-in backend (every call logged; a cache not made up here answers "nothing cached", as a cache the backend has
 *     not written yet does) and an in-memory Firebase (one admin test account);
 *   - the page as the Sellora build makes it (the PPC layout on, as people see it), minus the backend switch (so nothing can
 *     reach a real backend: it stops if the switch is still there), served by THIS process on 127.0.0.1;
 *   - headless Chrome over the DevTools protocol, with real mouse clicks and real key presses.
 * ONE CLOCK (tests/sellora-test-clock.js): this process and the page both start at six in the morning in California, today's date
 * there, so a suite passes at any time of the day.
 * Copied from the pattern of tests/sellora-variation-harness.js (that one is left as it is: rule 16).
 * OUTSIDE ADDRESSES ARE BLOCKED (every request that is not this server's fails at once, and is listed in `blocked`).
 * Nothing goes to Amazon, Supabase, Firebase, Claude or mail. stop() ends Chrome and the server.
 *
 *   const H = await start();  await H.open('trends');  …  H.stop();
 * MODE.empty = true: every cache answers "nothing cached" (the empty states). MODE.fail = true: every read fails.
 * MODE.store = { 'path/doc': {...} } (optional, off by default): extra documents in the in-memory Firestore from the next page
 * load on, over the two above (e.g. stock/SP, config/adsApply, or perms/tester@example.com for an account that is not admin).
 * MODE.wait = q => ms (optional): how long the stand-in backend takes over a call (to see a page while it loads). In the page,
 * window.__FB.wait = ms does the same for the in-memory Firestore's reads.
 * MODE.readMs, MODE.saveMs = ms (optional): the same from the next page load on, for the in-memory Firestore's reads and for its saves (window.__FB.saveWait in
 * the page). window.__FB.writes: every save asked for; window.__FB.saved: every setDoc that is over. dialogs (of start()): every browser question that opened.
 * MODE.answer = q => object (optional): the stand-in backend's own answer to a call, e.g. a route it does not know (undefined: as usual).
 * window.__FB.reads: every document the page read ('audit/weekly') and every whole collection ('weeklyrows/*'), in order.
 * window.__FB_REFUSE = path => bool (optional, off by default; set it before the page loads with Page.addScriptToEvaluateOnNewDocument, or
 * later in the page): a document the in-memory Firestore refuses to read, as the database's rules would ("permission-denied").
 * MODE.lists = true (optional, off by default): a whole collection answers with the documents it has in MODE.store (off: always empty). */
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

/* ---------------- the 12 pages: tab id (nav.js), pane, title (Today last: the checks below count on the others' order) ---------------- */
const ADS_PAGES = [
  ['trends', 'paneTrends', 'Overview'], ['ppcn', 'panePpcn', 'Product Performance'], ['yoy', 'paneYoy', 'Live vs Last Year'],
  ['st', 'paneSt', 'Search Term Analysis'], ['ngram', 'paneNgram', 'N-Gram Analysis'], ['plc', 'panePlc', 'Placement'],
  ['daypart', 'paneDaypart', 'Dayparting'], ['invguard', 'paneInvguard', 'Inventory Guard'], ['deals', 'paneDeals', 'Deal Calendar'],
  ['ppch', 'panePpch', 'PPC History'], ['cbuild', 'paneCbuild', 'Campaign builder'], ['today', 'paneToday', 'Today'],
];

/* ---------------- made-up figures ---------------- */
const pad = n => String(n).padStart(2, '0');
const ptToday = () => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const add = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const sunday = iso => add(iso, -new Date(iso + 'T00:00:00Z').getUTCDay());
const TODAY = ptToday(), YEST = add(TODAY, -1), THIS_WK = sunday(TODAY);
const WEEKS = Array.from({ length: 26 }, (_, i) => add(THIS_WK, -7 * (25 - i)));
const NOW = new Date(Date.now() - 2 * 3600e3).toISOString();
const DAYS = []; for (let d = add(TODAY, -420); d <= YEST; d = add(d, 1)) DAYS.push(d);
const r2 = v => Math.round(v * 100) / 100;
// A day's wobble, the same on every run: 0.85–1.15.
const wob = (day, k) => 0.85 + ((Number(day.replace(/-/g, '')) * (k + 7)) % 31) / 100;
// [brand, ASIN, SKU, title, sales a day, units a day]
const PRODUCTS = [
  ['SP', 'B0RUNNER01', 'RUN-01', 'Plastic table runner, 14 x 72 in', 4200, 120],
  ['SP', 'B0NAPKIN01', 'NAP-01', 'Linen napkins, set of 6', 2600, 80],
  ['SP', 'B0MAT00001', 'MAT-01', 'Woven placemats, set of 4', 900, 30],
  ['CPC', 'B0CPCNAVY1', 'CPC-NAVY-18', 'Piping throw pillow cover, navy, 18 x 18 in', 1500, 70],
  ['CPC', 'B0CPCOLIV1', 'CPC-OLIVE-18', 'Piping throw pillow cover, olive, 18 x 18 in', 700, 35],
];
const BRANDS = ['SP', 'CPC'];
const ofBrand = b => PRODUCTS.filter(p => p[0] === b);
// daily: { brand: { day: [sales, units, orders] } } — Ridhi about $7.7k a day, so 13 weeks pass $500k (short money on tiles)
const DAILY = Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(DAYS.map(d => {
  const s = ofBrand(b).reduce((t, p) => t + p[4], 0) * wob(d, 1), u = ofBrand(b).reduce((t, p) => t + p[5], 0) * wob(d, 2);
  return [d, [r2(s), Math.round(u), Math.round(u * 0.94)]];
}))]));
// ads: { brand: { day: [impressions, clicks, spend, ad orders, ad sales] } } over the last 120 days
const AD_DAYS = DAYS.slice(-120);
const ADS = Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(AD_DAYS.map(d => {
  const sales = DAILY[b][d][0], adS = sales * 0.42 * wob(d, 3), sp = adS * (b === 'SP' ? 0.31 : 0.38) * wob(d, 4), cl = Math.round(sp / 0.9);
  return [d, [cl * 38, cl, r2(sp), Math.round(adS / 34), r2(adS)]];
}))]));
const sumDays = (src, b, from, to, i) => Object.entries(src[b]).filter(([d]) => d >= from && d <= to).reduce((t, [, v]) => t + (v[i] || 0), 0);

// Search Term Analysis's caches (the shapes of tests/xl-st-ng-plc-test.js), for both brands.
const T = (t, cid, ag, c, sp, o, s, kw, mt) => ({ t, cid, ag, c, sp, o: o || 0, s: s || 0, i: c * 20, kw: kw || 'close-match', mt: mt || 'TARGETING_EXPRESSION_PREDEFINED' });
function brandAds(b) {
  const x = b === 'SP' ? '' : 'p', k = b === 'SP' ? 1 : 0.6;
  const id = s => s + x, m = v => r2(v * k);
  const rows = [
    T(b === 'SP' ? 'table runner' : 'pillow cover', id('c1'), id('a1'), 200, m(100), 20, m(500), b === 'SP' ? 'table runner' : 'pillow cover', 'BROAD'),
    T(b === 'SP' ? 'table runner' : 'pillow cover', id('c3'), id('a3'), 120, m(90), 3, m(110), 'runner', 'PHRASE'),
    T(b === 'SP' ? 'plastic table runner' : 'navy pillow cover', id('c1'), id('a1'), 90, m(27), 0, 0, 'table runner', 'BROAD'),
    T(b === 'SP' ? 'plastic table runner' : 'navy pillow cover', id('c2'), id('a2'), 60, m(18), 0, 0),
    T(b === 'SP' ? 'linen napkins' : 'olive cushion cover', id('c2'), id('a2'), 40, m(20), 6, m(120)),
    T(b === 'SP' ? 'linen placemats' : 'throw pillow', id('c2'), id('a2'), 10, m(6), 3, m(60)),
    T(b === 'SP' ? 'cotton throw' : 'sofa pillow', id('c2'), id('a2'), 12, m(6), 0, 0),
    T(b === 'SP' ? 'plastic tablecloth' : 'outdoor pillow', id('c2'), id('a2'), 140, m(21), 0, 0),
    T(b === 'SP' ? 'vinyl runner' : 'pillow case', id('c1'), id('a1'), 90, m(27), 0, 0, 'table runner', 'BROAD'),
    T(b === 'SP' ? 'vinyl runner' : 'pillow case', id('c2'), id('a2'), 160, m(32), 0, 0),
    T(b === 'SP' ? 'plastic napkins' : 'velvet pillow', id('c2'), id('a2'), 150, m(30), 0, 0),
    T('b0zzz9999' + (b === 'SP' ? '9' : '8'), id('c2'), id('a2'), 40, m(16), 0, 0),
  ];
  const P = ofBrand(b);
  const names = { [id('c1')]: b + ' - Runner - Broad', [id('c2')]: b + ' - Napkins - Auto', [id('c3')]: b + ' - Runner - Phrase', [id('c4')]: b + ' - Placemat - Launch',
    [id('a1')]: 'Runner broad', [id('a2')]: 'Napkins auto', [id('a3')]: 'Runner phrase', [id('a4')]: 'Placemat' };
  const ag = { rows: [{ ag: id('a1'), cid: id('c1'), a: P[0][1], sku: P[0][2], s: m(500), sp: m(127), c: 290, o: 20, i: 5800, st: 'E' },
    { ag: id('a2'), cid: id('c2'), a: P[1][1], sku: P[1][2], s: m(180), sp: m(149), c: 612, o: 9, i: 12000, st: 'E' },
    { ag: id('a3'), cid: id('c3'), a: P[0][1], sku: P[0][2], s: m(110), sp: m(90), c: 120, o: 3, i: 2400, st: 'E' },
    { ag: id('a4'), cid: id('c4'), a: (P[2] || P[0])[1], sku: (P[2] || P[0])[2], s: 0, sp: 0, c: 0, o: 0, i: 0, st: 'E' }],
  groups: { [id('a1')]: { a: [P[0][1]] }, [id('a2')]: { a: [P[1][1]] }, [id('a3')]: { a: [P[0][1]] }, [id('a4')]: { a: [(P[2] || P[0])[1]] } },
  parent: Object.fromEntries(P.map(p => [p[1], p[1].slice(0, 7) + 'PAR'])), names };
  const tgts = { rows: [{ t: rows[0].t, mt: 'BROAD', ag: id('a1'), cid: id('c1'), c: 290, sp: m(127), o: 20, s: m(500) }, { t: 'runner', mt: 'PHRASE', ag: id('a3'), cid: id('c3'), c: 120, sp: m(90), o: 3, s: m(110) },
    { t: 'close-match', mt: 'TARGETING_EXPRESSION_PREDEFINED', ag: id('a2'), cid: id('c2'), c: 612, sp: m(149), o: 9, s: m(180) }], names };
  const ent = { kw: [['k1' + x, id('a1'), id('c1'), rows[0].t, 'BROAD', 0.9, 'ENABLED', 0], ['k3' + x, id('a3'), id('c3'), 'runner', 'PHRASE', 0.8, 'ENABLED', 0]],
    tg: [['t1' + x, id('a2'), id('c2'), 'close-match', 0.6, 'ENABLED', 0]], neg: [],
    cp: { [id('c1')]: [names[id('c1')], 'ENABLED', 25, 'LEGACY_FOR_SALES', 20, 10, 10, 'MANUAL', '20260101'], [id('c2')]: [names[id('c2')], 'ENABLED', 15, 'LEGACY_FOR_SALES', 0, 0, 0, 'AUTO', '20260101'],
      [id('c3')]: [names[id('c3')], 'PAUSED', 10, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'], [id('c4')]: [names[id('c4')], 'ENABLED', 10, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'] },
    ag: { [id('a1')]: [id('c1'), 'Runner broad', 0.75, 'ENABLED'], [id('a2')]: [id('c2'), 'Napkins auto', 0.5, 'PAUSED'], [id('a3')]: [id('c3'), 'Runner phrase', 0.5, 'ENABLED'], [id('a4')]: [id('c4'), 'Placemat', 0.5, 'ENABLED'] } };
  const plc = [
    { cid: id('c1'), cn: names[id('c1')], p: 'Top of Search on-Amazon', i: 5000, c: 200, sp: m(150), o: 12, s: m(600) },
    { cid: id('c1'), cn: names[id('c1')], p: 'Other on-Amazon', i: 3000, c: 100, sp: m(60), o: 0, s: 0 },
    { cid: id('c1'), cn: names[id('c1')], p: 'Detail Page on-Amazon', i: 2000, c: 50, sp: m(20), o: 1, s: m(40) },
    { cid: id('c2'), cn: names[id('c2')], p: 'Top of Search on-Amazon', i: 4000, c: 150, sp: m(80), o: 9, s: m(180) },
    { cid: id('c2'), cn: names[id('c2')], p: 'Other on-Amazon', i: 9000, c: 400, sp: m(69), o: 0, s: 0 },
  ];
  return { rows, names, ag, tgts, ent, plc, recent: [{ ag: id('a1'), t: rows[2].t, c: 12, sp: m(3.6), o: 0, s: 0, i: 300 }] };
}
const BA = Object.fromEntries(BRANDS.map(b => [b, brandAds(b)]));
const SET_FROM = add(TODAY, -38), SET_TO = add(TODAY, -9), REC_FROM = add(TODAY, -8), REC_TO = add(TODAY, -2);
const each = fn => Object.fromEntries(BRANDS.map(b => [b, fn(BA[b], b)]));
// weekly product figures (Product Performance): rows: { brand: { asin: { week: [units, sales] } } }
const WEEKLY = { at: NOW, check: { bad: [] }, rows: Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(ofBrand(b).map(p => [p[1],
  Object.fromEntries(WEEKS.filter(w => w <= YEST).map(w => [w, [Math.round(p[5] * 7 * wob(w, 5)), r2(p[4] * 7 * wob(w, 6))]]))]))])) };
const ADS_ASIN = { at: NOW, d: Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(ofBrand(b).map(p => [p[1],
  Object.fromEntries(WEEKS.slice(8, 25).map(w => [w, [r2(p[4] * 7 * 0.13), Math.round(p[5] * 2), Math.round(p[5] * 7 * 0.6), Math.round(p[5] * 0.9), r2(p[4] * 7 * 0.4)]]))]))])) };
const SESSIONS = { at: NOW, d: Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(ofBrand(b).map(p => [p[1], Object.fromEntries(WEEKS.slice(0, 25).map(w => [w, [p[5] * 30, p[5] * 40, p[5] * 25]]))]))])) };
const DAILY_ASIN = { at: NOW, from: add(YEST, -44), d: Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(ofBrand(b).map(p => [p[1],
  Object.fromEntries(DAYS.slice(-45).map(d => [d, [Math.round(p[5] * wob(d, 7)), r2(p[4] * wob(d, 8))]]))]))])) };

const CACHE = {
  daily: { at: NOW, d: DAILY },
  ads: { at: NOW, d: ADS },
  weekly: WEEKLY, adsAsin: ADS_ASIN, sessions: SESSIONS, dailyAsin: DAILY_ASIN,
  srchTerm: { at: NOW, d: {} },
  targeting: { at: NOW, d: each(a => a.tgts) },
  adGroup: { at: NOW, d: each(a => a.ag) },
  adEntities: { at: NOW, d: each(a => a.ent) },
  // (each campaign's portfolio and end date, which its own row in the bulk file needs: none of either here. No names (pf), so the Campaigns page starts at its campaigns, as before)
  adPortfolios: { at: NOW, d: each(a => ({ at: NOW, cp: {}, end: Object.fromEntries(Object.keys(a.ent.cp).map(id => [id, ''])) })) },
  stSettled: { at: NOW, d: each(a => ({ rows: a.rows, from: SET_FROM, to: SET_TO, names: a.names, grams: [] })) },
  stRecent: { at: NOW, d: each(a => ({ rows: a.recent, from: REC_FROM, to: REC_TO })) },
  tgtSettled: { at: NOW, d: each(a => ({ rows: a.tgts.rows, from: SET_FROM, to: SET_TO, names: a.names })) },
  plcSettled: { at: NOW, from: SET_FROM, to: SET_TO, d: each(a => ({ from: SET_FROM, to: SET_TO, rows: a.plc })) },
  plcRecent: { at: NOW, d: each(a => ({ rows: [{ cid: a.plc[1].cid, p: 'Other on-Amazon', sp: 14.6, c: 20, o: 0, s: 0 }] })) },
  placement: { at: NOW, d: Object.fromEntries(BRANDS.map(b => [b, {
    byPlace: { 'Top of Search on-Amazon': [30000, 9000, 1400, 60, 3000], 'Other on-Amazon': [24000, 6000, 900, 5, 150], 'Detail Page on-Amazon': [18000, 2000, 300, 8, 400] },
    mis: { 'Other on-Amazon': 700, 'Top of Search on-Amazon': 120 },
    byDate: Object.fromEntries(DAYS.slice(-30).map(d => [d, { 'Top of Search on-Amazon': [1000, 300, 46, 2, 100], 'Other on-Amazon': [800, 200, 30, 0, 0] }])),
    worst: [{ cn: BA[b].names[Object.keys(BA[b].ent.cp)[1]], cid: Object.keys(BA[b].ent.cp)[1], p: 'Other on-Amazon', c: 4000, sp: 700 }] }])) },
};

/* ---------------- the stand-in backend ---------------- */
const MODE = { empty: false, fail: false }, LOG = [];
function backend(q) {
  if (MODE.fail) return { ok: false, error: 'stand-in: the read failed' };
  const own = MODE.answer && MODE.answer(q);
  if (own) return own;
  if (q.cache) {
    if (MODE.empty || !CACHE[q.cache]) return { ok: false, error: 'nothing cached' };
    return { ok: true, data: CACHE[q.cache] };
  }
  if (q.daily === 'recent') return { ok: true, d: {} };
  if (q.ai === 'ask' && q.task === 'status') return { ok: true, ready: false };
  return { ok: false, error: 'not in this check' };
}
const fbModule = () => `// Firebase stand-in: one admin account, Firestore in memory (config/api → this server's /exec)
const USER = { email: 'tester@example.com', emailVerified: true, uid: 't1', getIdToken: async () => 'tok' };
const STORE = new Map(Object.entries(Object.assign({ 'perms/tester@example.com': { admin: true }, 'config/api': { url: location.origin + '/exec', key: 'k', writeKey: '' } }, ${JSON.stringify(MODE.store || {})})));
window.__FB = { STORE, writes: [], saved: [], reads: [], wait: ${Number(MODE.readMs) || 0}, saveWait: ${Number(MODE.saveMs) || 0} };
const LISTS = ${MODE.lists === true};
const late = async () => { if (window.__FB.wait) await new Promise(r => setTimeout(r, window.__FB.wait)); };
// (window.__STOCK_TIME: a stock document's time as the page really gets it, a thing with toDate(); a check that needs a fresh stock asks for it)
const timed = (path, d) => { if (window.__STOCK_TIME && path.startsWith('stock/') && d && typeof d.at === 'string') { const t = new Date(d.at); d.at = { toDate: () => t }; } return d; };
const snapOf = (path, v) => ({ id: String(path).split('/').pop(), ref: { path }, exists: () => v !== undefined, data: () => (v === undefined ? undefined : timed(path, JSON.parse(JSON.stringify(v)))), get: k => (v || {})[k] });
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
const refused = p => { if (typeof window.__FB_REFUSE === 'function' && window.__FB_REFUSE(p)) throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); };
export const getDoc = async ref => { window.__FB.reads.push(ref.path); await late(); refused(ref.path); return snapOf(ref.path, STORE.get(ref.path)); };
export const setDoc = async (ref, v, o) => { window.__FB.writes.push(ref.path); if (window.__FB.saveWait) { v = JSON.parse(JSON.stringify(v)); await new Promise(r => setTimeout(r, window.__FB.saveWait)); } STORE.set(ref.path, o && o.merge ? Object.assign({}, STORE.get(ref.path), v) : v); window.__FB.saved.push(ref.path); };
export const updateDoc = async (ref, v) => { window.__FB.writes.push(ref.path); STORE.set(ref.path, Object.assign({}, STORE.get(ref.path), v)); };
export const deleteDoc = async ref => { window.__FB.writes.push('delete ' + ref.path); STORE.delete(ref.path); };
export const addDoc = async (col, v) => { const p = col.path + '/x' + Math.random().toString(36).slice(2, 8); STORE.set(p, v); window.__FB.writes.push(p); return { id: p.split('/').pop(), path: p }; };
export const query = (c, ...a) => c;
export const orderBy = () => ({});
export const limit = () => ({});
export const where = () => ({});
const listOf = c => { const docs = LISTS ? [...STORE].filter(([p]) => p.startsWith(c.path + '/')).map(([p, v]) => snapOf(p, v)) : []; return Object.assign(qsnap(), { docs, empty: !docs.length, size: docs.length, forEach: f => docs.forEach(f) }); };
export const getDocs = async c => { window.__FB.reads.push(c.path + '/*'); await late(); return listOf(c); };
export const getDocsFromServer = async c => { window.__FB.reads.push(c.path + '/*'); return listOf(c); };
export const serverTimestamp = () => new Date();
export const onSnapshot = (ref, cb) => { setTimeout(() => { try { cb(ref && ref.id !== undefined && String(ref.path).split('/').length % 2 === 0 ? snapOf(ref.path, STORE.get(ref.path)) : qsnap()); } catch { /* the page's own */ } }, 10); return () => {}; };
// (a transaction is over when what it writes is in, and refused when one of its writes is: the page does not wait for the writes inside it itself)
export const runTransaction = async (db, fn) => { const w = [], is = p => { w.push(p); p.catch(() => {}); }, r = await fn({ get: getDoc, set: (r, v) => is(setDoc(r, v)), update: (r, v) => is(setDoc(r, v, { merge: true })), delete: r => is(deleteDoc(r)) }); await Promise.all(w); return r; };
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
    .replace(/<link[^>]+fonts\.(googleapis|gstatic)\.com[^>]*>\r?\n?/g, '');
  const mi = page.indexOf('<script type="module">'), mEnd = page.indexOf('</script>', mi);
  page = page.slice(0, mEnd) + '\n;window.__H = c => eval(c);\n' + page.slice(mEnd);
  return { page, layout };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJson = u => new Promise((res, rej) => http.get(u, r => { let b = ''; r.on('data', d => (b += d)); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } }); }).on('error', rej));

/* What the look check measures on the page on screen, in the browser: every piece of visible text under `root` with its size,
 * colour, the colour really behind it (the first ancestor with a solid background, mixed over the ones under it) and its
 * contrast. Text inside the layer's own closed drawers and pop-ups is not on screen, so not measured. */
const MEASURE = `(rootSel, opts) => {
  opts = opts || {};
  const root = document.querySelector(rootSel) || document.body;
  // rgb()/rgba(), and color(srgb r g b / a) (what color-mix() computes to), as [r, g, b, alpha] on 0–255
  const parse = c => {
    let m = /rgba?\\(([^)]+)\\)/.exec(c || '');
    if (m) { const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
    m = /color\\(srgb ([^)]+)\\)/.exec(c || '');
    if (m) { const p = m[1].split(/[ \\/]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1]; }
    return null;
  };
  const over = (top, bot) => { const a = top[3]; return [0, 1, 2].map(i => top[i] * a + bot[i] * (1 - a)).concat(1); };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = el => { const layers = []; for (let n = el; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.backgroundImage && s.backgroundImage !== 'none' && !/url\\(/.test(s.backgroundImage)) return { grad: true }; const c = parse(s.backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } } let base = [255, 255, 255, 1]; for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base); return { c: base }; };
  const out = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    if (!t.textContent.trim()) continue;
    const el = t.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    if (el.closest('svg, script, style, [hidden], .hide, [aria-hidden="true"], .sx-drawer[hidden], .sx-pop[hidden], .sr-only')) continue;
    const rects = el.getClientRects();
    if (!rects.length) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const s = getComputedStyle(el);
    if (s.visibility !== 'visible' || Number(s.opacity) < 0.1) continue;
    let op = 1; for (let n = el; n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
    if (op < 0.1) continue;
    const fg = parse(s.color); if (!fg) continue;
    const bg = bgOf(el);
    const size = parseFloat(s.fontSize), w = Number(s.fontWeight) || 400;
    if (!(size > 0)) continue;                                   // text the layer folds away (font-size 0) is not shown
    const fgOn = bg.c ? over([fg[0], fg[1], fg[2], fg[3] * op], bg.c) : null;
    const cr = bg.c ? ratio(fgOn, bg.c) : null;
    const big = size >= 18.66 || (size >= 14 && w >= 700);
    out.push({ text: t.textContent.trim().slice(0, 60), sel: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).slice(0, 3).join('.') : ''),
      size, weight: w, color: s.color, bg: bg.c ? 'rgb(' + bg.c.slice(0, 3).map(Math.round).join(',') + ')' : 'gradient', ratio: cr == null ? null : Math.round(cr * 100) / 100, need: big ? 3 : 4.5 });
  }
  return out;
}`;

/** Start the server and Chrome. o: { outside: false (default: outside addresses blocked), out: the screenshot folder } */
async function start(o = {}) {
  const OUT = path.resolve(o.out || process.env.ADS_SHOTS || path.join(os.tmpdir(), 'sellora-ads-chrome'));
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
        const send = () => res.end(JSON.stringify(backend(q, body))), ms = MODE.wait ? MODE.wait(q) : 0;
        if (ms) setTimeout(send, ms); else send();
      });
      return;
    }
    if (u.pathname === '/' || u.pathname === '/index.html') { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(PAGE); return; }
    if (u.pathname === '/fb.js') { res.setHeader('content-type', 'text/javascript; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(fbModule()); return; }
    const f = path.join(PUB, decodeURIComponent(u.pathname));
    if (f.startsWith(PUB) && fs.existsSync(f) && fs.statSync(f).isFile()) { fs.createReadStream(f).pipe(res); return; }
    res.statusCode = 404; res.end('not found');
  });
  const PROF = fs.mkdtempSync(path.join(os.tmpdir(), 'sellora-ads-prof-'));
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
    '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1440,900', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
  let port = 0;
  for (let i = 0; i < 300 && !port; i++) { await sleep(150);   /* up to 45 s: the first Chrome of a fresh GitHub machine took over 15 */ try { port = +fs.readFileSync(path.join(PROF, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* not up yet */ } }
  if (!port) throw new Error('Chrome did not start (' + CHROME + ')');
  let target = null;
  for (let i = 0; i < 60 && !target; i++) { try { target = (await getJson(`http://127.0.0.1:${port}/json/list`)).find(t => t.type === 'page'); } catch { /* not yet */ } if (!target) await sleep(150); }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0;
  const wait = new Map(), errs = [], blocked = [], dialogs = [];
  const send = (method, params) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.addEventListener('message', m => {
    const x = JSON.parse(m.data);
    if (x.id && wait.has(x.id)) { wait.get(x.id)(x); wait.delete(x.id); return; }
    if (x.method === 'Runtime.exceptionThrown') errs.push('EXCEPTION ' + ((x.params.exceptionDetails.exception || {}).description || x.params.exceptionDetails.text));
    if (x.method === 'Runtime.consoleAPICalled' && x.params.type === 'error') errs.push('console.error ' + x.params.args.map(a => a.value || a.description || '').join(' '));
    if (x.method === 'Page.javascriptDialogOpening') dialogs.push(x.params);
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
  const settle = async () => { let y = -1; for (let i = 0; i < 40; i++) { await sleep(80); const n = await ev('window.scrollY'); if (n === y) return; y = n; } };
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
  // A real key press, as a person types it ('/', 'f', '?', 'Escape').
  const KEYS = { Escape: { code: 'Escape', keyCode: 27 }, '/': { code: 'Slash', keyCode: 191 }, '?': { code: 'Slash', keyCode: 191, shift: true }, f: { code: 'KeyF', keyCode: 70 } };
  const key = async k => {
    const d = KEYS[k] || { code: 'Key' + k.toUpperCase(), keyCode: k.toUpperCase().charCodeAt(0) };
    const base = { key: k, code: d.code, windowsVirtualKeyCode: d.keyCode, modifiers: d.shift ? 8 : 0 };
    await send('Input.dispatchKeyEvent', Object.assign({ type: k.length === 1 ? 'keyDown' : 'rawKeyDown' }, base, k.length === 1 ? { text: k } : {}));
    await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
    await sleep(120);
  };
  const shot = async (name, full) => {
    const so = { format: 'png' };
    if (full) { const m = await send('Page.getLayoutMetrics'); const c = m.result.cssContentSize || m.result.contentSize; Object.assign(so, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: c.width, height: Math.min(c.height, 12000), scale: 1 } }); }
    const p = await send('Page.captureScreenshot', so);
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, Buffer.from(p.result.data, 'base64'));
    if (/^full/.test(name)) { const j = await send('Page.captureScreenshot', { format: 'jpeg', quality: 45 }), d = j.result.data; for (let i = 0; i * 6000 < d.length; i++) console.log(`PIC ${name} ${i} ${d.slice(i * 6000, (i + 1) * 6000)}`); }
    return f;
  };
  const size = (w, h, mobile) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!mobile });
  const theme = async t => { await ev(`document.documentElement.setAttribute('data-theme', ${JSON.stringify(t)})`); await sleep(700); };
  const fresh = async () => { await send('Page.navigate', { url: 'about:blank' }); await sleep(200); await send('Storage.clearDataForOrigin', { origin: BASE, storageTypes: 'all' }); };
  const signedIn = () => until(`typeof window.__H === 'function' && !!document.getElementById('appView') && !document.getElementById('appView').classList.contains('hide')`, 30000, 'the app signed in');
  // Open one of the Advertising pages by its address (#trends, #st, …) and wait until its pane is on screen and nothing on it
  // says it is still loading (or `ms` passed: some pages keep a spinner while an optional read waits).
  const open = async (tab, ms) => {
    const pane = (ADS_PAGES.find(p => p[0] === tab) || [])[1] || 'pane' + tab.charAt(0).toUpperCase() + tab.slice(1);
    const cur = await ev('location.href').catch(() => '');
    let from = '';                                 // the address of the page that is left
    if (!String(cur).startsWith(BASE)) { await send('Page.navigate', { url: BASE + '/#' + tab }); await signedIn(); }
    else {
      // Advertising's own code still on its way (ads/ads-code.js)? Then the page that waits for it opens first: when the code comes in just between a new address
      // and the browser's word of it, that page takes the address back and the new one never opens (24 Dec 2026: 2 of 20 with a slowed browser)
      const t0 = Date.now();
      while (Date.now() - t0 < 10000 && await Hm(`typeof adsCodeState === 'function' && adsCodeState().st === 'loading'`).catch(() => false)) await sleep(50);
      from = await ev(`(() => { const at = location.hash.split('?')[0]; location.hash = ${JSON.stringify('#' + tab)}; return at; })()`);
    }
    // THE PAGE THAT IS LEFT CAN WRITE ITS OWN ADDRESS BACK. Each time a page with filters draws, it puts them in the address (core/page-kit.js pkHashSet). When
    // it does so between the new address and the browser's word of it, the new address is gone and the page asked for never opens. The Campaign builder draws again
    // as names come in, so it happened right after a reload (24 Dec 2026: 5 of 139 with a slowed browser, none from a page that is quiet). Then it is asked for again.
    const back = from && from !== '#' + tab ? `if (location.hash.split('?')[0] === ${JSON.stringify(from)}) location.hash = ${JSON.stringify('#' + tab)};` : '';
    await until(`(() => { const p = document.getElementById(${JSON.stringify(pane)}); if (p && !p.classList.contains('hide')) return true; ${back} return false; })()`, 15000, pane + ' on screen');
    const t0 = Date.now();
    while (Date.now() - t0 < (ms || 6000)) {
      const busy = await ev(`(() => { const p = document.getElementById(${JSON.stringify(pane)}); return !!p.querySelector('.pk-loading, .sx-skel, [aria-busy="true"]') || /^(Loading|Reading)/.test((document.querySelector('#' + ${JSON.stringify(pane)} + ' .sta-msg') || {}).textContent || ''); })()`).catch(() => true);
      if (!busy) break;
      await sleep(150);
    }
    await sleep(500);
    return pane;
  };
  // Every visible piece of text on the page on screen, measured (MEASURE above).
  const measure = sel => ev(`(${MEASURE})(${JSON.stringify(sel)})`);

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await send('Browser.setDownloadBehavior', { behavior: 'deny' });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await size(1440, 900);
  return { BASE, OUT, LAYOUT, LOG, MODE, errs, blocked, dialogs, send, ev, Hm, until, txt, settle, box, click, key, shot, size, theme, fresh, signedIn, open, measure, stop };
}

module.exports = { CHROME, canRun, start, sleep, pad, add, sunday, sumDays, ADS_PAGES, PRODUCTS, DAILY, ADS, CACHE, TODAY, YEST, WEEKS };
