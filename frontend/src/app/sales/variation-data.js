/* ================= SALES · VARIATION INSIGHTS: reading the figures (in memory only — this screen saves nothing) =================
 * Screens: Variation Insights (sales/variation-insights.js draws it; sales/variation-calc.js does the sums).
 * Does: reads, through Sellora's own backend and only to read, what the screen shows. Nothing is written anywhere and
 * this screen keeps nothing in the browser (the app's shared reader, baCall, keeps its usual copy of the nightly caches):
 *   the catalogue per brand (sales:cat) · the nightly caches weekly, adsAsin, sessions and dailyAsin ·
 *   the saved stock (Firestore stock/{brand}); fresh from Amazon only on a click (age:create → age:poll) ·
 *   Sales Dashboard's days for the headline, through its own loaders (ensureSales, tMatchEnsure) ·
 *   Month and Quarter, the first time one is picked: the Orders workbooks in chunks (sales:chunk, as Sales Analysis reads
 *   them) and one Amazon ad report per whole month inside Amazon's ~95 days (ads:ppcRange → ppcStatus → ppcFetch).
 * The ✨ Insights ask: POST ?route=ai:variation_insight (backend sales/variation-ai.ts), only on a click.
 * Main functions: vinsLoad, vinsLoadMonths, vinsStockFresh, vinsRawOf, vinsSdOf, vinsAiAsk. */

const VINS_CACHES = [['weekly', 'Weekly sales', 'rows'], ['adsAsin', 'Weekly ads', 'd'], ['sessions', 'Sessions', 'd'], ['dailyAsin', 'Last 45 days', 'd']];
const VINS_AD_POLL_MS = [10000, 10000, 15000];   // the waits between asking Amazon whether the month reports are ready (then 15 s)
const VINS_AD_ROUNDS = 48;                       // …at most this many rounds (about 12 minutes), then the months stay without ads
// L: what was read (null until the first load) · busy: the load running · mon: Month and Quarter's own load · fresh: the stock job
let VINS = { L: null, busy: null, err: '', mon: null, fresh: null, onData: null };

const vinsBrandsAllowed = () => (typeof adBrands === 'function' ? adBrands() : ['SP', 'CPC']);
const vinsErr = e => String((e && e.message) || e || 'failed').slice(0, 160);
const vinsTodayPT = () => (typeof sdToday === 'function' ? sdToday() : new Date().toISOString().slice(0, 10));
const vinsSleep = ms => new Promise(res => setTimeout(res, ms));
// A stored time as ISO: a Firestore Timestamp, { seconds }, ms or a string; '' when unknown.
function vinsAtIso(v) {
  try {
    if (v && v.toDate) return v.toDate().toISOString();
    if (v && typeof v.seconds === 'number') return new Date(v.seconds * 1000).toISOString();
    if (typeof v === 'number' && isFinite(v)) return new Date(v).toISOString();
    if (typeof v === 'string') return v;
  } catch (e) { /* unknown */ }
  return '';
}
// Tell the screen something new is here (the drawing file sets VINS.onData). Every other screen built on these figures (Parent
// Listing Review, 21 Dec 2026) hears it as the page event 'sellora-vins' ({ detail: { what } }), so nobody replaces the other's listener.
const vinsTell = what => {
  try { if (typeof VINS.onData === 'function') VINS.onData(what); } catch (e) { /* the next redraw shows it */ }
  try { if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('sellora-vins', { detail: { what } })); } catch (e) { /* no page */ }
};

/* ---------- one nightly cache: through the app's shared reader, or straight from the backend on Refresh ---------- */
async function vinsCacheRead(name, force) {
  const t0 = Date.now();
  try {
    const r = force ? await baCallNet({ cache: name }) : await baCall({ cache: name });
    // a Refresh also hands the newer answer to the other screens reading this cache in this visit
    if (force && typeof BA_MEM !== 'undefined') BA_MEM.set(name, { p: Promise.resolve(r), t: Date.now() });
    const d = (r && r.data) || null;
    return { d, at: (d && d.at) || '', ms: Date.now() - t0, err: d ? '' : 'empty: the nightly run has not written it yet' };
  } catch (e) { return { d: null, at: '', ms: Date.now() - t0, err: vinsErr(e) }; }
}
/* ---------- the catalogue: SKU → ASIN, colour, size, sub-category ---------- */
async function vinsCatRead(b) {
  const t0 = Date.now();
  try {
    const r = await baCall({ sales: 'cat', brand: b });
    if (!r || !r.ok) throw new Error((r && r.error) || 'The Catalog tab could not be read.');
    return { m: r.map || {}, at: Date.now(), ms: Date.now() - t0, err: '' };
  } catch (e) { return { m: {}, at: 0, ms: Date.now() - t0, err: vinsErr(e) }; }
}
/* ---------- the saved stock (stock/{brand}: written by Listing Health and Inventory Age) ---------- */
async function vinsStockRead(b) {
  try {
    if (typeof getDoc !== 'function' || typeof db === 'undefined') return { m: null, at: '', err: 'no database on this page' };
    const snap = await stockSnap(b);
    if (!snap.exists()) return { m: null, at: '', err: 'none saved yet' };
    const d = snap.data() || {};
    return { m: d.m || {}, at: vinsAtIso(d.at), err: '' };
  } catch (e) { return { m: null, at: '', err: 'this account cannot read it (' + vinsErr(e) + ')' }; }
}
/* ---------- Sales Dashboard's days, through its own loaders (its saved copy first, then its live top-up) ---------- */
async function vinsSdLoad() {
  const t0 = Date.now();
  try { if (typeof ensureSales === 'function') await ensureSales(); } catch (e) { /* the headline then shows the split only */ }
  try { if (typeof tMatchEnsure === 'function') await tMatchEnsure(); } catch (e) { /* the workbook days stay */ }
  // Sales Dashboard tops today and the month up behind its painted screen: redraw once that lands
  try { if (typeof SD_BUSY !== 'undefined' && SD_BUSY && SD_BUSY.then) SD_BUSY.then(() => vinsTell('sd'), () => {}); } catch (e) { /* none running */ }
  return Date.now() - t0;
}
/** Sales Dashboard's days for the brands, as the headline adds them: { SP: {day: [sales, units, orders]}, CPC: … }; null before
 *  it has loaded. sdDays lays Seller Central's own day totals over the workbook days, as Sales Dashboard shows them. */
function vinsSdOf(brands) {
  if (typeof SD === 'undefined' || !SD || !SD.at || typeof sdDays !== 'function') return null;
  return Object.fromEntries(brands.map(b => [b, sdDays(b)]));
}

/* Opened straight from the address (#vins), the screen starts before sign-in has read the backend's address (config/api,
 * core/auth.js): wait for it (as the AI status check does), up to 2 minutes, or until that read has failed (API_ERR says why). */
async function vinsApiReady() {
  const t0 = Date.now();
  while (!(typeof API !== 'undefined' && API && API.url) && !(typeof API_ERR !== 'undefined' && API_ERR) && Date.now() - t0 < 120000) await vinsSleep(200);
}

/** The first load (force: Refresh — every source read again from the backend). Week figures, stock and Sales Dashboard's days;
 *  Month and Quarter come later (vinsLoadMonths). Never throws: a source that fails says so in L.src. */
function vinsLoad(force) {
  if (VINS.busy) return VINS.busy;
  if (VINS.L && !force) return Promise.resolve(VINS.L);
  VINS.busy = (async () => {
    await vinsApiReady();
    const brands = vinsBrandsAllowed(), t0 = Date.now();
    const L = { brands, today: vinsTodayPT(), at: 0, ms: 0, src: {}, cat: {}, c: {}, stock: {}, stockAt: {}, stockOk: false, held: [] };
    const jobs = [];
    brands.forEach(b => jobs.push(vinsCatRead(b).then(r => { L.cat[b] = r.m; L.src['cat' + b] = r; })));
    VINS_CACHES.forEach(([name]) => jobs.push(vinsCacheRead(name, force).then(r => { L.c[name] = r; })));
    brands.forEach(b => jobs.push(vinsStockRead(b).then(r => { L.src['stock' + b] = r; if (r.m) { L.stock[b] = r.m; L.stockAt[b] = r.at; L.stockOk = true; } })));
    jobs.push(vinsSdLoad().then(ms => { L.src.sd = { ms }; }));
    await Promise.all(jobs);
    // the weeks the nightly cross-check held back (PPC & Organic does not let them in; here they are shown, and flagged)
    const chk = L.c.weekly && L.c.weekly.d && L.c.weekly.d.check;
    L.held = ((chk && chk.bad) || []).filter(x => x && brands.includes(x.brand)).map(x => ({ b: x.brand, wk: String(x.wk || '') }));
    L.at = Date.now();
    L.ms = L.at - t0;
    if (force && VINS.mon) {                      // Refresh: Month and Quarter are read again too, if they were loaded
      VINS.mon = null;
      L.monAgain = true;
    }
    VINS.L = L;
    VINS.err = '';
    return L;
  })().catch(e => { VINS.err = vinsErr(e); return VINS.L; }).finally(() => { VINS.busy = null; });
  return VINS.busy;
}

/** What vinsBuild takes (sales/variation-calc.js), from what was read. A cache that did not come back gives undefined for
 *  its brands (not {}), so "no figures" never reads as "no sales". */
function vinsRawOf(L, M) {
  const brands = L.brands;
  const byB = (name, key) => {
    const c = L.c[name], d = c && c.d && c.d[key];
    return Object.fromEntries(brands.map(b => [b, d && d[b] ? d[b] : undefined]));
  };
  const m = M && M.done ? M : null;
  return {
    brands, today: L.today, cat: L.cat,
    weekly: byB('weekly', 'rows'), adsW: byB('adsAsin', 'd'), sessW: byB('sessions', 'd'), daily: byB('dailyAsin', 'd'),
    months: m ? m.perSku : null, adM: m ? m.adM : {}, adMState: m ? m.adMState : {},
    stock: L.stockOk ? L.stock : null, stockAt: L.stockAt,
  };
}

/* ==================================================================================================================
 * MONTH AND QUARTER: loaded the first time one is picked (kept for the visit; Refresh reads them again).
 * The orders: both workbooks walked in chunks of 20,000 rows, both brands at once. The ads: one Amazon report per WHOLE
 * month inside Amazon's ~95 days (a part month is not judged), polled until ready; the orders are drawn without waiting.
 * ================================================================================================================== */
function vinsMonInit(brands) {
  return { brands, done: false, err: '', perSku: {}, rows: {}, last: {}, at: 0, ms: 0,
    adM: {}, adMState: {}, ad: { state: '', jobs: [], txt: '' }, busy: null };
}
async function vinsWalkBook(M, b) {
  const book = b === 'CPC' ? 1 : 0, into = M.perSku[b] = {};
  let start = 2, guard = 0;
  M.rows[b] = 0;
  while (start && guard++ < 80) {                  // a guard, not a limit: 80 × 20,000 rows
    const r = await baCallNet({ sales: 'chunk', book, start, rows: 20000 });
    if (!r || !r.ok) throw new Error((r && r.error) || 'The orders workbook could not be read.');
    M.last[b] = r.lastRow || M.last[b] || 0;
    Object.entries(r.d || {}).forEach(([sku, months]) => {
      const t = into[sku] || (into[sku] = {});
      Object.entries(months || {}).forEach(([m, v]) => { const q = t[m] || (t[m] = [0, 0]); q[0] += +v[0] || 0; q[1] += +v[1] || 0; });
    });
    M.rows[b] = Math.min(start + 20000 - 1, M.last[b] || start + 20000 - 1);
    vinsTell('mon');
    if (r.done || !r.next) break;
    start = r.next;
  }
}
/** "Reading the orders: Ridhi 60,000 of 174,000 rows · CPC 40,000 of 193,000" (the progress line) */
function vinsMonTxt(M) {
  if (!M) return '';
  if (M.err) return 'The monthly orders could not be read: ' + M.err;
  if (M.done) return '';
  return 'Reading the monthly orders: ' + M.brands.map(b => (VINS_BRAND[b] || b) + ' ' + (M.last[b] ? vinsInt(M.rows[b] || 0) + ' of ' + vinsInt(M.last[b]) + ' rows' : 'starting'))
    .join(' · ') + '.';
}
/** noAds (Variation Insights, 25 Dec 2026): the orders only; Amazon's monthly ad reports then wait for a click (vinsAdMonthsAsk). */
function vinsLoadMonths(noAds) {
  const L = VINS.L;
  if (!L) return Promise.resolve(null);
  if (VINS.mon && !noAds) vinsAdMonthsAsk();
  if (VINS.mon && (VINS.mon.done || VINS.mon.busy)) return VINS.mon.busy || Promise.resolve(VINS.mon);
  const M = VINS.mon = vinsMonInit(L.brands);
  const t0 = Date.now();
  if (!noAds) vinsAdMonths(M);                      // not awaited: Amazon takes minutes, the orders are drawn first
  M.busy = Promise.all(M.brands.map(b => vinsWalkBook(M, b)))
    .then(() => { M.done = true; M.at = Date.now(); M.ms = M.at - t0; })
    .catch(e => { M.err = vinsErr(e); })
    .then(() => { M.busy = null; vinsTell('mon'); return M; });
  return M.busy;
}
/** Ask Amazon for the monthly ad reports of a load that has not asked yet (once per load). */
function vinsAdMonthsAsk() {
  const M = VINS.mon;
  if (M && !M.ad.state) vinsAdMonths(M);
}
// The whole months inside Amazon's ad-report window (about 95 days; 90 to be safe), up to yesterday (PT).
function vinsAdMonthsWanted(today) {
  const oldest = vinsAdd(today, -90), yest = vinsAdd(today, -1), out = [];
  let m = oldest.slice(0, 7);
  while (m <= yest.slice(0, 7)) {
    const s = m + '-01', e = vinsMonthEnd(m);
    if (s >= oldest && e <= yest) out.push(m);
    m = vinsMonthShift(m, 1);
  }
  return out;
}
async function vinsAdMonths(M) {
  const A = M.ad, months = vinsAdMonthsWanted(VINS.L.today);
  M.brands.forEach(b => { M.adM[b] = {}; M.adMState[b] = {}; });
  if (!months.length) { A.state = 'none'; return; }
  A.state = 'asking';
  for (const b of M.brands) for (const m of months) {
    try {
      const r = await baCallNet({ ads: 'ppcRange', brand: b, start: m + '-01', end: vinsMonthEnd(m) });
      if (r && r.reportId) A.jobs.push({ b, m, id: r.reportId, done: false, ok: false, fails: 0 });
      else M.adMState[b][m] = 'none';
    } catch (e) { M.adMState[b][m] = 'none'; A.err = vinsErr(e); }
  }
  A.state = 'waiting';
  vinsTell('ads');
  for (let t = 0; t < VINS_AD_ROUNDS && A.jobs.some(j => !j.done); t++) {
    await vinsSleep(VINS_AD_POLL_MS[t] || 15000);
    if (VINS.mon !== M) return;                     // a Refresh started again: this load is no longer on screen
    for (const j of A.jobs.filter(x => !x.done)) {
      try {
        const st = await baCallNet({ ads: 'ppcStatus', brand: j.b, id: j.id });
        if (/FAIL|CANCEL/i.test((st && st.status) || '')) { j.done = true; M.adMState[j.b][j.m] = 'none'; continue; }
        if (!st || !st.ready) continue;
        const r = await baCallNet({ ads: 'ppcFetch', brand: j.b, id: j.id });
        const into = M.adM[j.b][j.m] = {};
        Object.entries((r && r.asins) || {}).forEach(([asin, v]) => {
          const t5 = into[asin] || (into[asin] = [0, 0, 0, 0, 0]), add = x => { for (let k = 0; k < 5; k++) t5[k] += +x[k] || 0; };
          if (Array.isArray(v)) add(v); else Object.values(v || {}).forEach(add);    // a DAILY report comes per week
        });
        j.done = j.ok = true;
        M.adMState[j.b][j.m] = 'full';
        vinsTell('ads');
      } catch (e) { if (++j.fails >= 3) { j.done = true; M.adMState[j.b][j.m] = 'none'; A.err = vinsErr(e); } }
    }
  }
  A.jobs.filter(j => !j.done).forEach(j => { j.done = true; M.adMState[j.b][j.m] = 'none'; });
  A.state = 'done';
  vinsTell('ads');
}
/** "Ad figures for Oct and Nov: Amazon is building the reports (2–5 minutes)" — '' when there is nothing to say. */
function vinsAdTxt(M) {
  if (!M || !M.ad) return '';
  const A = M.ad, months = [...new Set(A.jobs.map(j => j.m))].sort().map(m => VINS_MON[+m.slice(5, 7) - 1]);
  if (A.state === 'asking') return 'Asking Amazon for the monthly ad reports…';
  if (A.state === 'waiting') return 'Ad figures for ' + months.join(' and ') + ': Amazon is building the reports (usually 2–5 minutes). Sales are already here.';
  if (A.state === 'done' && A.jobs.some(j => !j.ok)) return 'Amazon did not finish every monthly ad report: a month without one shows no ad figures.' + (A.err ? ' (' + A.err + ')' : '');
  return '';
}

/* ==================================================================================================================
 * FRESH STOCK, on a click: Amazon's inventory report for each brand (the saved stock may be a day old). Kept in memory.
 * ================================================================================================================== */
function vinsStockFresh() {
  const L = VINS.L;
  if (!L) return Promise.resolve(null);
  if (VINS.fresh && VINS.fresh.busy) return VINS.fresh.busy;
  const F = VINS.fresh = { state: 'asking', txt: 'Asking Amazon for the inventory report…', err: '', busy: null, cut: 0 };
  vinsTell('stock');
  F.busy = (async () => {
    const got = {}, at = {};
    for (const b of L.brands) {
      const c = await baCallNet({ age: 'create', brand: b });
      if (!c || !c.reportId) throw new Error((c && c.error) || 'Amazon did not take the request.');
      at[b] = stockAskedAt(c.at);                                   // when Amazon was asked: a shared report can be 30 minutes old
      let rows = null;
      for (let t = 0; t < 40 && !rows; t++) {
        await vinsSleep(t < 3 ? 8000 : 12000);
        const p = await baCallNet({ age: 'poll', brand: b, id: c.reportId });
        if (p && p.status === 'done') { rows = p.rows || []; if (p.total > rows.length) F.cut += p.total - rows.length; }
        else { F.txt = 'Amazon is building the inventory report (' + (VINS_BRAND[b] || b) + ')…'; vinsTell('stock'); }
      }
      if (!rows) throw new Error('The inventory report did not finish in time.');
      const m = got[b] = {};
      rows.forEach(r => { if (r && r.sku) m[r.sku] = (m[r.sku] || 0) + (+r.available || 0); });
    }
    L.brands.forEach(b => {
      const when = (at[b] || new Date()).toISOString();
      L.stock[b] = got[b]; L.stockAt[b] = when; L.src['stock' + b] = { m: got[b], at: when, err: '', fresh: true };
    });
    L.stockOk = true;
    F.state = 'done';
    F.txt = '';
  })().catch(e => { F.state = 'failed'; F.err = vinsErr(e); F.txt = 'Fresh stock not loaded: ' + F.err; })
    .finally(() => { F.busy = null; vinsTell('stock'); });
  return F.busy;
}

/* ==================================================================================================================
 * ✨ INSIGHTS: one POST, only on a click, to the NEW backend route (it checks the sign-in, the monthly limit and every
 * number). → { ok, points, model, cached, costUsd, monthUsd, limitUsd } or { ok: false, error }. Never throws.
 * ================================================================================================================== */
async function vinsAiAsk(brand, facts) {
  try {
    if (typeof window !== 'undefined' && window.__TEST_ERP) return { ok: false, error: 'The test site sends no AI requests.' };
    if (typeof API === 'undefined' || !API || !API.url) return { ok: false, error: 'The backend is not configured on this page.' };
    const url = new URL(API.url);
    url.searchParams.set('route', 'ai:variation_insight');     // a NEW route: reached by its name, as the DataDive routes are
    let idToken = '';
    try { if (typeof auth !== 'undefined' && auth.currentUser) idToken = await auth.currentUser.getIdToken(); } catch (e) { /* the backend says so */ }
    const res = await Promise.race([
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, redirect: 'follow',
        body: JSON.stringify({ key: API.writeKey || API.key, idToken, ai: 'variation_insight', brand, facts }) }),
      vinsSleep(60000).then(() => null)]);
    if (!res) return { ok: false, error: 'The AI took over a minute — Sellora\'s own points are shown.' };
    const text = await res.text();
    try { return JSON.parse(text); } catch (e) { return { ok: false, error: 'The backend did not answer with data.' }; }
  } catch (e) { return { ok: false, error: vinsErr(e) }; }
}

/* A nightly cache this screen reads got newer behind it (core: baRefresh): take it in and redraw — no "Newer data" bar. */
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('sellora-cache', ev => {
    const name = ev && ev.detail && ev.detail.name, L = VINS.L;
    if (!L || !VINS_CACHES.some(c => c[0] === name)) return;
    ev.detail.handled = true;
    vinsCacheRead(name, false).then(r => { if (VINS.L === L && r.d) { L.c[name] = r; vinsTell('cache'); } });
  });
}
