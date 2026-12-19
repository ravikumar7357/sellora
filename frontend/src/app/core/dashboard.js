/* ================= CORE · DASHBOARD: Home → Dashboard, the first screen after sign-in — "Briefing + Pulse" (19 Dec 2026) =================
 * Screens: Dashboard (tab 'dash', #paneDash; core/nav.js calls ensureDash when it opens), the Sellora logo in the menu (opens it) and the
 *          ✨ button beside the theme switch (#fxBtn: the animation on / off for the Dashboard and the Sales Dashboard —
 *          sales/sales-charts.js reads the same choice, selloraDashFx).
 * Does: for Ridhi / CPC / All (remembered in this browser):
 *   TOP    the Sellora logo "· your end-to-end seller partner", today's date and time, "Updated HH:MM", the brand switch;
 *   LEFT   THE BRIEFING: "Good morning, <first name>. Here is your business in two minutes.", a big serif headline and a story, both
 *          written from the numbers ("December is going well: $665k so far, +72% vs last year." · "On track for about $1.21M by the
 *          end of December. The one thing to watch: …" = the most urgent of the points; a month behind last year turns the words and
 *          the colours red), then FIVE NUMBERED POINTS, one per module, each with its coloured tag and a click into that module:
 *            1 Inventory    the top seller with the fewest days of stock ("<name> has N available (M reserved), sells X a day")
 *            2 Inventory    how many top sellers are under 30 days of stock (Variation Insights' restock rule)
 *            3 Advertising  ad spend this week, TACoS and its change vs last week
 *            4 Sales        the fastest-growing and fastest-falling colour (Sales Analysis' Rising / Falling, in pts)
 *            5 Listing      listings per brand from the listing cache, and when it was last refreshed;
 *   RIGHT  THE PULSE: "Are we OK today?", a ring = month sales ÷ the month projection (its centre: month sales, % vs last year,
 *          "X% of ~$Y projected"), three small cards (Yesterday, Year to date, TACoS: green up / red down; TACoS down = green) and
 *          "Open the full Sales story" (the Sales Dashboard). A phone puts the Pulse under the Briefing.
 *   EVERY NUMBER IS ANOTHER SCREEN'S (the words are worked out in core/dashboard-brief.js, which has no screen or network code):
 *     sales   the Sales Dashboard's own loader (ensureSales) and sums (sdSum, sdSeries, sdLastYear); MTD and YTD include today like
 *             its cards, their % on complete days like its cards; the projection is its "where this month lands" rule
 *     ads     the PPC & Organic weekly store (WEEKLY, else ONE read of its saved snapshot into the Dashboard's OWN copy) — the
 *             latest week as renderWeeklyKpis adds it, TACoS against the week before
 *     inv     Variation Insights' own load and model (vinsLoad → vinsRawOf → vinsBuild: available units per product, the last 30
 *             complete days' units, days of stock) + the reserved units of the same stock read (stockSnap → rsv)
 *     sa      Sales Analysis' saved colour rows (salesanalysis/{brand}, the summary document only) through its own saiModel (% share)
 *     lc      the listing cache every Listing screen reads (lmSettled → LM: listings and products per brand, lmBrandTimes)
 *   NEVER EMPTY, NEVER MADE UP: each figure first shows what it showed last time (this browser's copy, selloraDash.v5, amber), then
 *   the fresh one; the very first time, a skeleton in the figure's shape; a figure that cannot be had shows "—" with the reason on
 *   hover. (DASH_CALC.sales / ads / age stay for Numbers Check, sales/sales-check.js, which compares them with their screens.)
 * NEVER: an Amazon refresh, AI, or a write anywhere but this browser (localStorage).
 * Look: the app's tokens only (light and dark), Inter for the figures, Fraunces for the headline. Motion (✨ on, no reduced motion):
 *       the slots fade in, the numbers count up, the ring draws once — every count ends on the exact text.
 * Main functions: ensureDash, dashPrefetch, dashRun, dashWatch, dashData, dashView, dashRender, dashPaint. */

// var, not const: core/nav.js's load-time showTab calls ensureDash before this file has run (it waits for this).
var DASH_READY = false;
const DASH_LS = { brand: 'selloraDashBrand', fx: 'selloraDashFx', cache: 'selloraDash.v5' };
const DASH_TIMEOUT = 15000;
const DASH = { brand: 'ALL', st: {}, memo: {}, sigUsed: {}, shown: {}, was: {}, timing: {}, t0: 0, weekly: null, rsv: null, sa: null,
  eng: 'none', cu: [], raf: 0, safety: 0, rendered: false, lastFresh: 0, watchT: 0, drawn: {}, clock: '' };
const DASH_NUM = new Intl.NumberFormat('en-US');
const DASH_FMT = {
  money: v => '$' + DASH_NUM.format(Math.round(v)),         // the Sales Dashboard's sdMoney: whole dollars
  compact: v => brfCompact(v),
  num: v => DASH_NUM.format(Math.round(v)),
  pctInt: v => Math.round(v) + '%',
  pct: v => (v > 0.05 ? '+' : v < -0.05 ? '−' : '') + Math.abs(v).toFixed(1) + '%',
};
// The page's slots: the Briefing (headline + story, the five points), the Pulse (the ring, the three cards).
const DASH_SLOTS = ['headline', 'points', 'ring', 'cards'];
// Each data source: the screen whose access it needs, and the slots it fills.
const DASH_KEYS = {
  sales: { tab: 'sales', slots: ['headline', 'ring', 'cards'] },
  ads: { tab: 'ppcn', slots: ['points', 'cards', 'headline'] },
  inv: { tab: 'vins', slots: ['points', 'headline'] },        // Variation Insights (sales/variation-*.js)
  sa: { tab: 'sa', slots: ['points', 'headline'] },           // Sales Analysis (sales/sales-analysis*.js)
  lc: { tab: 'health', slots: ['points', 'headline'] },       // the listing cache (listing/listing-match.js)
};
// The screen a point opens (the module it is about).
const DASH_OPEN = { inv: 'vins', ads: 'ppcn', sa: 'sa', lc: 'health' };
const DASH_VIEWS = ['ALL', 'SP', 'CPC'];
const DASH_MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DASH_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dashEsc = s => String(s == null ? '' : s).replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
const dashGet = key => { try { return localStorage.getItem(key); } catch (e) { return null; } };
const dashSet = (key, value) => { try { localStorage.setItem(key, value); } catch (e) { /* private window: not remembered */ } };
const dashSleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const dashBrandsOf = view => (view === 'ALL' ? ['SP', 'CPC'] : [view]);
const dashName = b => (b === 'SP' ? 'Ridhi' : b);
const dashOnly = (bs, view) => (bs.length < dashBrandsOf(view).length ? bs.map(dashName).join(', ') + ' only' : '');
// May this account open screen t? (TAB_OK is set by core/access.js applyPerms once the account's rights are known.)
const dashMay = t => typeof TAB_OK === 'function' && !!TAB_OK(t);
const dashMayKey = k => (k === 'ads' ? dashMay('ppcn') || dashMay('weekly') : !!DASH_KEYS[k] && dashMay(DASH_KEYS[k].tab));
const dashAdKey = () => (typeof adBrands === 'function' ? adBrands().join(',') : 'SP,CPC');
const dashWhen = d => {
  const t = d instanceof Date ? d : new Date(d);
  return isNaN(t) ? '' : t.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const dashHm = ms => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dashMq = q => { try { return !!(window.matchMedia && window.matchMedia(q).matches); } catch (e) { return false; } };
const dashReduce = () => dashMq('(prefers-reduced-motion: reduce)');
const dashFxSaved = () => dashGet(DASH_LS.fx) !== '0';
const dashFxOn = () => dashFxSaved() && !dashReduce();
// How the Dashboard moves right now: 'css', or 'none' (✨ off / reduced motion).
const dashEngine = () => (dashFxOn() ? 'css' : 'none');
const dashShown = () => !!$('paneDash') && !$('paneDash').classList.contains('hide');
const dashMs = () => Math.round(performance.now() - (DASH.t0 || 0));
const dashDay = iso => { const d = new Date(iso + 'T00:00:00Z'); return DASH_DOW[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + DASH_MONTH[d.getUTCMonth()].slice(0, 3); };
const dashCompact = v => brfCompact(v);

/* ================= THE NAME: the account's display name; else the e-mail name — never a two-letter piece of it ================= */
function dashWho() {
  const cap = w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  const user = typeof auth !== 'undefined' && auth && auth.currentUser;
  const shown = user && String(user.displayName || '').trim();
  if (shown) { const first = shown.split(/\s+/)[0]; return first.length >= 3 ? first : shown; }
  const local = String((typeof ME !== 'undefined' && ME.email) || (user && user.email) || '').split('@')[0];
  const parts = local.split(/[._\-+\d]+/).filter(Boolean);
  if (!parts.length) return '';
  if (parts[0].length >= 3) return cap(parts[0]);
  const whole = parts.map(cap).join(' ');
  return whole.replace(/\s/g, '').length >= 3 ? whole : '';
}

/* ================= THE BROWSER COPY: the last figures each source gave, per brand view ================= */
function dashCacheAll() {
  try { return JSON.parse(dashGet(DASH_LS.cache) || '{}') || {}; } catch (e) { return {}; }
}
// The copies of the old pages (v2–v4, the New listings window, the confetti day) go.
(() => { try { ['selloraDash.v4', 'selloraDash.v3', 'selloraDash.v2', 'selloraDashConfetti', 'selloraDashNlDays'].forEach(k => localStorage.removeItem(k)); } catch (e) { /* nothing kept */ } })();
// Keep a source's fresh figures for all three views (All, Ridhi, CPC), so the next sign-in shows them at once.
function dashStore(key) {
  const res = dashCalc(key);
  if (!res) return;
  const all = dashCacheAll();
  const into = all[key] || (all[key] = {});
  DASH_VIEWS.forEach(view => {
    if (res[view] && !res[view].empty) into[view] = Object.assign({}, res[view], { at: Date.now(), ab: key === 'ads' ? dashAdKey() : undefined });
  });
  dashSet(DASH_LS.cache, JSON.stringify(all));
}

/* ================= WORKING OUT THE FIGURES — from what is in memory, all three views at once (kept until an input changes) ================= */
// What each source's figures are worked out from — when any of these is a different object or value, they are worked out again.
const DASH_SIG = {
  sales: () => [SD && SD.at, SD && SD.d, SD_LIVE, typeof T_MATCH !== 'undefined' && T_MATCH.biz, sdToday()],
  ads: () => [WEEKLY.rows, WEEKLY.at, DASH.weekly],
  inv: () => [typeof VINS !== 'undefined' ? VINS.L : null, DASH.rsv],
  sa: () => [DASH.sa, typeof sdToday === 'function' ? sdToday() : ''],
  lc: () => [typeof LM !== 'undefined' ? LM.v : 0, typeof LM !== 'undefined' ? LM.meta : null],
};
const dashSigOf = key => { try { return DASH_SIG[key](); } catch (e) { return [Math.random()]; } };
const dashSame = (a, b) => !!(a && b && a.length === b.length && a.every((x, i) => x === b[i]));
function dashCalc(key) {
  if (key in DASH.memo) return DASH.memo[key];
  let res = null;
  DASH.sigUsed[key] = dashSigOf(key);
  try { res = DASH_CALC[key](); } catch (e) { res = null; }
  DASH.memo[key] = res;
  return res;
}
const dashPerView = fn => { const out = {}; DASH_VIEWS.forEach(view => { out[view] = fn(view); }); return out; };
const DASH_CALC = {
  // The Sales Dashboard's own sums: sdSum reads the channel on view (SD_CH), so it is set for each brand and put back straight
  // after, in the same moment (nothing else runs in between). Numbers Check compares mtd / ytd with the Sales Dashboard.
  sales: () => {
    if (!(SD && SD.at)) return null;
    const keep = SD_CH;
    const today = sdToday(), yest = sdShift(today, -1);
    const monthStart = today.slice(0, 8) + '01', yearStart = today.slice(0, 4) + '-01-01';
    const T = typeof T_MATCH !== 'undefined' && T_MATCH.biz;
    const when = 'nightly run ' + SD.at + (SD_LIVE ? ' · today ' + SD_LIVE : '') + (T ? ' · Seller Central totals' : '');
    // the Sales Dashboard's "where this month lands": complete days so far + the last 7 complete days' rate × the days still to come
    const daysInMonth = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate();
    const doneDays = Number(today.slice(8, 10)) - 1;
    try {
      return dashPerView(view => {
        const bs = dashBrandsOf(view);
        const sum = (from, to) => Math.round(bs.reduce((t, ch) => { SD_CH = ch; return t + sdSum(from, to)[0]; }, 0) * 100) / 100;
        // last year's day of yesterday, the brands added together; a day no brand holds is not there (missing is not $0)
        const yLyDay = sdShift(yest, -364);
        let lyHas = false, lyV = 0;
        bs.forEach(ch => { SD_CH = ch; sdSeries(yLyDay, yLyDay).forEach(p => { lyHas = true; lyV += p.v; }); });
        const mc = sum(monthStart, yest), ml = sum(sdLastYear(monthStart), sdLastYear(yest));
        const yc = sum(yearStart, yest), yl = sum(sdLastYear(yearStart), sdLastYear(yest));
        const rate7 = sum(sdShift(yest, -6), yest) / 7;
        return { mtd: sum(monthStart, today), ytd: sum(yearStart, today), mc, ml, yc, yl,
          yest: sum(yest, yest), yestDay: yest, yestLy: lyHas ? Math.round(lyV * 100) / 100 : sum(yLyDay, yLyDay), yestLyDay: yLyDay,
          rate7: Math.round(rate7 * 100) / 100, proj: Math.round(((doneDays > 0 ? mc : 0) + rate7 * (daysInMonth - doneDays)) * 100) / 100,
          doneDays, daysInMonth, month: DASH_MONTH[Number(today.slice(5, 7)) - 1], today, day: SD.at, when };
      });
    } finally { SD_CH = keep; }
  },
  // PPC & Organic: per week of the last 8, sales and ad spend; the latest week's TACoS as renderWeeklyKpis works it out, and the week before.
  ads: () => {
    const W = WEEKLY.weeks.length && Object.keys(WEEKLY.rows).length ? WEEKLY : DASH.weekly;
    if (!W) return null;
    const ad = typeof adBrands === 'function' ? adBrands() : ['SP', 'CPC'];
    return dashPerView(view => {
      const bs = dashBrandsOf(view).filter(b => ad.includes(b));
      if (!bs.length || !Object.keys(W.rows).length) return { empty: true, why: bs.length ? 'PPC & Organic has nothing stored yet' : 'not in your access', when: bs.length ? 'nothing stored yet' : 'not in your access' };
      const all = bs.length === 2;                     // wRows: "All" keeps every row; one brand keeps its rows
      const rows = Object.values(W.rows).filter(r => all || bs.includes(r.brand || ''));
      const weeks = (W.weeks.length ? W.weeks : wWeeksList(26)).slice(-8);
      const per = weeks.map(w => {
        let rev = 0, spend = 0;
        rows.forEach(r => { const c = (r.weeks || {})[w]; if (c) { rev += c.rev || 0; spend += c.spend || 0; } });
        return { w, rev, spend, done: wWeekDone(w), label: wLabel(w) };
      });
      const last = per[per.length - 1], prev = per[per.length - 2];
      return { per, last, tacos: last && last.rev ? Math.round(last.spend / last.rev * 100) : null, days: last && !last.done ? wDaysIn(last.w) : 7,
        prevTacos: prev && prev.rev ? Math.round(prev.spend / prev.rev * 100) : null, prevLabel: prev ? prev.label : '',
        prevSpend: prev ? Math.round(prev.spend * 100) / 100 : null,
        only: dashOnly(bs, view),
        when: (W.at ? 'sales as at ' + W.at : 'not pulled yet') + (W.adAt ? ' · ads ' + W.adAt : '') };
    });
  },
  // Variation Insights' model (vinsBuild on what vinsLoad read): the top seller with the fewest days of stock and how many are under
  // 30 days, with the reserved units of the same stock read (brfInv / brfProducts, core/dashboard-brief.js).
  inv: () => {
    const L = typeof VINS !== 'undefined' ? VINS.L : null;
    if (!L) return null;
    const D = vinsBuild(vinsRawOf(L, null));
    const cfg = typeof VINS_CFG !== 'undefined' ? { minL30: VINS_CFG.restockMinL30, coverDays: VINS_CFG.restockCoverDays } : {};
    const rsvBy = brfRsvBy(L.cat, DASH.rsv, L.brands);
    const ats = Object.values(L.stockAt || {}).filter(Boolean).map(s => Date.parse(s)).filter(isFinite);
    return dashPerView(view => {
      const bs = dashBrandsOf(view).filter(b => L.brands.includes(b));
      if (!bs.length) return { empty: true, why: 'not in your access' };
      if (!D.hasStock) return { empty: true, why: 'no stock saved yet (Listing Health or Inventory Age refresh saves it)' };
      const r = brfInv(brfProducts(D, rsvBy, bs), cfg);
      return { top: r.top, nLow: r.nLow, judged: r.judged, minL30: cfg.minL30 || BRF_CFG.minL30, coverDays: cfg.coverDays || BRF_CFG.coverDays,
        only: dashOnly(bs, view), when: 'Variation Insights · stock read ' + (ats.length ? dashWhen(Math.min(...ats)) : '—') };
    });
  },
  // Sales Analysis' Rising / Falling on the colour view, % share (its own saiModel), per brand; both brands: the bigger move.
  sa: () => {
    if (!DASH.sa) return null;
    const today = typeof sdToday === 'function' ? sdToday() : '';
    return dashPerView(view => {
      const bs = dashBrandsOf(view).filter(b => DASH.sa[b]);
      if (!bs.length) return { empty: true, why: 'Sales Analysis has not been built for ' + dashBrandsOf(view).map(dashName).join(' or ') + ' yet' };
      const c = brfColour(bs.map(b => ({ b, m: saiModel(DASH.sa[b], 'color', 'pct', today) })), bs.length > 1);
      if (!c) return { empty: true, why: 'Sales Analysis does not hold enough months yet' };
      const ats = bs.map(b => DASH.sa[b].at).filter(Boolean);
      return Object.assign(c, { only: dashOnly(bs, view), when: 'Sales Analysis · built ' + (ats.length ? ats.sort()[0] : '—') });
    });
  },
  // The listing cache: listings (SKUs) and products (ASINs) per brand, and its last refresh per brand (lmBrandTimes).
  lc: () => {
    if (typeof LM === 'undefined' || !LM.meta) return null;
    const per = {};
    ['SP', 'CPC'].forEach(b => {
      const list = LM.list[b];
      if (!list || !list.size) return;
      const t = typeof lmBrandTimes === 'function' ? lmBrandTimes(b) : { full: 0, update: 0 };
      per[b] = { skus: list.size, asins: LM.cat[b] ? LM.cat[b].size : 0, full: t.full, upd: t.update };
    });
    return dashPerView(view => {
      const bs = dashBrandsOf(view).filter(b => per[b]);
      if (!bs.length) return { empty: true, why: 'the listing cache holds no ' + dashBrandsOf(view).map(dashName).join(' or ') + ' listings yet' };
      return { per: Object.fromEntries(bs.map(b => [b, per[b]])), only: dashOnly(bs, view), when: 'the listing cache (Amazon auto refresh)' };
    });
  },
  // Inventory Age: aged 181+ units and the storage charge, as renderAgeKpis adds them up — NOT on this page; Numbers Check reads it.
  age: () => {
    if (!AGE_LOADED) return null;
    return dashPerView(view => {
      const bs = dashBrandsOf(view).filter(b => AGE[b]);
      if (!bs.length) return { empty: true, when: 'no snapshot yet' };
      const cols = totalCols([...new Set(bs.flatMap(b => AGE[b].cols))]);
      const aged = cols.filter(c => { const r = ageRange(c); return r && r[0] >= AGED_FROM; });
      let units = 0, storage = 0;
      bs.forEach(b => AGE[b].rows.forEach(r => {
        units += aged.reduce((s, c) => s + ((r.age || {})[c] || 0), 0);
        storage += r.storage || 0;
      }));
      const ats = bs.map(b => AGE[b].at).filter(Boolean);
      return { units, storage, only: dashOnly(bs, view),
        when: ats.length ? 'updated ' + dashWhen(new Date(Math.min(...ats.map(d => d.getTime())))) : '' };
    });
  },
};

/* ================= LOADING — read-only, each source on its own ================= */
// The backend address arrives a moment after sign-in (core/auth.js reads config/api): wait for it, at most 15 s.
async function dashApi() {
  for (let i = 0; i < 300 && !(typeof API !== 'undefined' && API && API.url); i++) await dashSleep(50);
}
// Sales: the Sales Dashboard's own loader — the latest nightly history, the live top-up, then Seller Central's own totals.
async function dashLoadSales() {
  await dashApi();
  await ensureSales();
  dashChanged('sales');
  if (SD_BUSY) await SD_BUSY;
}
// PPC & Organic: what that screen holds, else ONE read of its saved snapshot (audit/weekly + weeklyrows/n) into the Dashboard's own copy.
// (Also used by This week, Sales Alerts, Numbers Check and New listings.)
async function dashLoadAds() {
  if (WEEKLY.weeks.length && Object.keys(WEEKLY.rows).length) return;
  if (DASH.weekly) return;
  const meta = await getDoc(doc(db, 'audit', 'weekly'));
  if (!meta.exists()) { DASH.weekly = { weeks: [], rows: {}, at: '', adAt: '' }; return; }
  const d = meta.data();
  const rows = {};
  if (d.chunks) {
    const got = await Promise.all(Array.from({ length: d.chunks }, (_, i) => getDoc(doc(db, 'weeklyrows', String(i)))));
    got.forEach(s => { if (s.exists()) Object.assign(rows, s.data().r || {}); });
  }
  DASH.weekly = { weeks: d.weeks || [], rows, at: d.at || '', adAt: d.adAt || '' };
}
// Inventory: Variation Insights' own loader (the catalogue, the nightly caches, the saved stock, the Sales Dashboard's days), then the
// reserved units of the same stock read (stockSnap shares one answer per brand for 5 minutes, so it is not asked twice).
async function dashLoadInv() {
  await dashApi();
  const L = await vinsLoad();
  if (!L) throw new Error((typeof VINS !== 'undefined' && VINS.err) || 'Variation Insights could not load');
  const rsv = {};
  await Promise.all(L.brands.map(async b => {
    try { const s = await stockSnap(b); const d = s && s.exists() ? s.data() : null; rsv[b] = d && d.rsv && typeof d.rsv === 'object' ? d.rsv : null; }
    catch (e) { rsv[b] = null; }
  }));
  DASH.rsv = rsv;
}
// Sales Analysis: each brand's saved summary (salesanalysis/{brand}: its months and colour rows; the SKU chunks are not needed here).
async function dashLoadSa() {
  const out = {};
  await Promise.all(['SP', 'CPC'].map(async b => {
    const meta = await getDoc(doc(db, 'salesanalysis', b));
    const d = meta.exists() ? meta.data() : null;
    out[b] = d ? { months: d.months || [], labels: d.labels || [], at: d.at || '', color: d.color || [], article: [], sku: [] } : null;
  }));
  DASH.sa = out;
}
// The listing cache: this browser's saved copy, then the backend's newer one (lmSettled waits for both).
async function dashLoadLc() {
  await dashApi();
  await lmSettled();
}
const DASH_LOAD = { sales: dashLoadSales, ads: dashLoadAds, inv: dashLoadInv, sa: dashLoadSa, lc: dashLoadLc };

// A source's data changed: work its figures out again, and redraw its slots when the Dashboard is on screen.
function dashChanged(key) {
  delete DASH.memo[key];
  if (DASH_KEYS[key] && dashShown() && DASH.rendered) dashPaint([...new Set(DASH_KEYS[key].slots)], 'swap');
}
// Load one source: its own 15-second clock, its slots redrawn when it lands (or fails), its figures kept in this browser.
function dashRun(key) {
  if (!dashMayKey(key)) return;
  const st = DASH.st[key];
  if (st && (st.s === 'loading' || st.s === 'ok')) return;
  DASH.st[key] = { s: 'loading', t0: dashMs() };
  dashChanged(key);
  const timer = setTimeout(() => { if (DASH.st[key].s === 'loading') { DASH.st[key].s = 'timeout'; dashChanged(key); } }, DASH_TIMEOUT);
  Promise.resolve().then(DASH_LOAD[key]).then(() => { DASH.st[key] = { s: 'ok', ms: dashMs() }; DASH.lastFresh = Date.now(); },
    e => { DASH.st[key] = { s: 'fail', why: String((e && e.message) || e || '') }; })
    .then(() => { clearTimeout(timer); delete DASH.memo[key]; if (DASH.st[key].s === 'ok') dashStore(key); dashChanged(key); dashUpdated();
      if (typeof ncSoon === 'function') ncSoon(key); });   // Numbers Check runs again on what just loaded (sales/sales-check.js)
}
// Every source, sales first.
function dashPrefetch() {
  if (!dashMay('dash')) return;
  Object.keys(DASH_KEYS).forEach(dashRun);
  if (!DASH.watchT) DASH.watchT = setInterval(dashWatch, 2000);
}
// Every 2 s: a loaded source whose inputs changed since its figures were worked out (a screen loaded more, the listing cache
// refreshed, a live read landed) is worked out again — and kept. Only the cheap identity checks run when nothing changed. The
// clock in the top bar moves on with the minute.
function dashWatch() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  if (dashShown() && DASH.rendered) dashClock();
  Object.keys(DASH_KEYS).forEach(key => {
    if (!DASH.st[key] || DASH.st[key].s !== 'ok' || !DASH.sigUsed[key]) return;
    if (dashSame(dashSigOf(key), DASH.sigUsed[key])) return;
    delete DASH.memo[key];
    dashCalc(key);
    dashStore(key);
    DASH.lastFresh = Date.now();
    if (dashShown() && DASH.rendered) { dashPaint([...new Set(DASH_KEYS[key].slots)], 'swap'); dashUpdated(); }
  });
}

/* ================= WHAT A SOURCE SHOWS: fresh, else cached (amber), else a skeleton while loading, else why not ================= */
function dashData(key) {
  if (!dashMayKey(key)) return { state: 'deny' };
  const st = DASH.st[key] || { s: 'idle' };
  if (st.s === 'ok') {
    const res = dashCalc(key);
    if (res && res[DASH.brand]) { dashMark(key, 'fresh'); return { state: 'fresh', v: res[DASH.brand] }; }
  }
  const c = (dashCacheAll()[key] || {})[DASH.brand];
  if (c && (key !== 'ads' || c.ab === dashAdKey())) {
    dashMark(key, 'cached');
    const busy = st.s === 'loading' || st.s === 'idle';
    return { state: 'cached', v: c, note: busy ? ' · updating…' : st.why ? ' · ' + st.why : " · couldn't update" };
  }
  if (st.s === 'loading' || st.s === 'idle') return { state: 'loading' };
  if (st.s === 'ok') return { state: 'fail', why: 'nothing to show yet' };
  return { state: 'fail', why: st.s === 'timeout' ? 'took longer than 15 seconds' : st.why };
}
// For the timing report: when each source first showed its cached and its fresh figure (ms after sign-in).
function dashMark(key, kind) {
  const t = DASH.timing[key] || (DASH.timing[key] = {});
  if (t[kind] == null && dashShown()) t[kind] = dashMs();
}
const dashOk = d => (d.state === 'fresh' || d.state === 'cached') && d.v && !d.v.empty;
// One source as the builders take it: { state: 'ok' | 'loading' | 'none', v, why, old }.
function dashView(key) {
  const d = dashData(key);
  if (dashOk(d)) return { state: 'ok', v: d.v, old: d.state === 'cached', when: d.state === 'cached' ? 'as of ' + dashWhen(d.v.at) + d.note : d.v.when };
  if (d.state === 'loading') return { state: 'loading' };
  if (d.state === 'deny') return { state: 'none', why: 'not in your access' };
  if (d.v && d.v.empty) return { state: 'none', why: d.v.why || d.v.when || 'nothing stored yet' };
  return { state: 'none', why: "couldn't load just now" + (d.why ? ' (' + String(d.why).slice(0, 120) + ')' : '') };
}
const dashSk = (w, h) => `<span class="dash-sk" style="width:${w}${h ? ';height:' + h : ''}" aria-hidden="true"></span>`;
const dashNa = why => `<span class="dash-na" title="${dashEsc(why)}" aria-label="not available: ${dashEsc(why)}">—</span>`;
// A number that counts: the exact text is there from the start; the animation only runs towards it. k names it across redraws.
const dashCu = (v, fmt, k) => `<span data-cu="${Number(v) || 0}" data-fmt="${fmt}" data-k="${k}">${dashEsc(DASH_FMT[fmt](v))}</span>`;
// ▲ / ▼ with its per cent; `good` says which way is green (TACoS: down is good). No baseline: "—" with why, never a made-up 0 %.
function dashChg(p, what, good, unit) {
  if (p == null || !isFinite(p)) return `<span class="dash-chg is-none">${dashNa('no ' + what + ' to compare with')}</span>`;
  const fine = good === 'down' ? p <= 0 : p >= 0;
  const amt = unit === 'pt' ? Math.abs(Math.round(p)) + (Math.abs(Math.round(p)) === 1 ? ' pt' : ' pts') : Math.abs(p).toFixed(1) + '%';
  return `<span class="dash-chg ${p === 0 ? 'is-flat' : fine ? 'is-up' : 'is-dn'}"><span aria-hidden="true">${p < 0 ? '▼' : p > 0 ? '▲' : '='}</span> ${amt}</span><span class="dash-vs">vs ${dashEsc(what)}</span>`;
}

/* ================= THE SLOTS ================= */
const DASH_PAINT = {
  // the big serif headline and the story under it — written from the numbers; a month behind last year: red words
  headline: () => {
    const s = dashView('sales');
    if (s.state === 'loading') return `<div class="dash-brief">${dashSk('86%', '44px')}${dashSk('60%', '44px')}<p class="dash-story">${dashSk('94%', '16px')}${dashSk('72%', '16px')}</p></div>`;
    if (s.state === 'none') return `<div class="dash-brief"><h2 class="dash-headline is-neutral">${dashNa(s.why)} <span class="dash-headline-none">Sales figures are not here yet.</span></h2>`
      + `<p class="dash-story">They show here as soon as the Sales Dashboard's figures load.</p></div>`;
    const h = brfHeadline(s.v, dashPoints());
    return `<div class="dash-brief"><h2 class="dash-headline is-${h.tone}" aria-live="polite">${dashEsc(h.head)}</h2>`
      + `<p class="dash-story">${dashEsc(h.story)}</p>`
      + `<p class="dash-asof${s.old ? ' is-old' : ''}" title="“On track” = the Sales Dashboard's month projection: complete days + the last 7 complete days' pace">Sales Dashboard figures · ${dashEsc(s.when)}</p></div>`;
  },
  // the five numbered points, one per module
  points: () => {
    const ps = dashPoints();
    const urgent = brfUrgent(ps);
    return `<ol class="dash-points" aria-label="Five things to know">${ps.map(p => {
      const tab = DASH_OPEN[p.src];
      const go = tab && dashMay(tab);
      const body = p.state === 'loading' ? `${dashSk('92%', '15px')}${dashSk('64%', '15px')}` : p.html;
      const inner = `<span class="dash-pn" aria-hidden="true">${p.n}</span><span class="dash-pt-main"><span class="dash-tag is-${p.mod}">${dashEsc(p.tag)}</span>`
        + `<span class="dash-pt-text">${body}</span></span>${go ? '<span class="dash-pt-go" aria-hidden="true">→</span>' : ''}`;
      const cls = `dash-pt is-${p.sev}${p.old ? ' is-old' : ''}${urgent && urgent.n === p.n ? ' is-urgent' : ''}`;
      const title = p.state === 'ok' ? dashPointWhen(p.src) : p.why;
      return `<li>${go ? `<button type="button" class="${cls}" data-dash-open="${tab}" title="${dashEsc((title ? title + ' · ' : '') + 'Open ' + (typeof TAB_TITLE !== 'undefined' && TAB_TITLE[tab] ? TAB_TITLE[tab] : tab))}">${inner}</button>`
        : `<div class="${cls}"${title ? ` title="${dashEsc(title)}"` : ''}>${inner}</div>`}</li>`;
    }).join('')}</ol>`;
  },
  // the ring: month sales ÷ the month projection
  ring: () => {
    const s = dashView('sales');
    const R = 54, C = 2 * Math.PI * R;
    const svg = (fill, tone) => `<svg class="dash-ring-svg" viewBox="0 0 128 128" aria-hidden="true"><circle class="dash-ring-bg" cx="64" cy="64" r="${R}"/>`
      + (fill != null ? `<circle class="dash-ring-fg is-${tone}" cx="64" cy="64" r="${R}" stroke-dasharray="${C.toFixed(2)}" style="--off:${(C * (1 - fill)).toFixed(2)};--len:${C.toFixed(2)}"/>` : '') + '</svg>';
    if (s.state === 'loading') return `<div class="dash-ring">${svg(null)}<div class="dash-ring-c">${dashSk('70%', '30px')}${dashSk('50%', '14px')}${dashSk('80%', '13px')}</div></div>`;
    if (s.state === 'none') return `<div class="dash-ring">${svg(null)}<div class="dash-ring-c"><b class="dash-ring-v">${dashNa(s.why)}</b></div></div>`;
    const r = brfRing(s.v);
    if (r.none) {
      return `<div class="dash-ring" role="img" aria-label="Month sales ${dashEsc(DASH_FMT.money(s.v.mtd))}; ${dashEsc(r.none)}">${svg(null)}<div class="dash-ring-c">`
        + `<b class="dash-ring-v">${dashCu(s.v.mtd, 'compact', 'ringv')}</b><span class="dash-ring-sub">${dashNa(r.none)} projected</span></div></div>`;
    }
    const chg = r.chg == null ? `<span class="dash-ring-chg">${dashNa('no last-year figures to compare with')} vs LY</span>`
      : `<span class="dash-ring-chg ${r.chg <= -2 ? 'is-dn' : r.chg >= 2 ? 'is-up' : 'is-flat'}">${dashEsc(brfPct(r.chg))} vs LY</span>`;
    return `<div class="dash-ring${s.old ? ' is-old' : ''}" role="img" aria-label="${dashEsc(`Month sales ${DASH_FMT.money(r.mtd)}, ${r.pct}% of about ${DASH_FMT.money(r.proj)} projected`
      + (r.chg == null ? '' : `, ${brfPct(r.chg)} vs last year`))}">${svg(r.fill, r.tone)}<div class="dash-ring-c">`
      + `<b class="dash-ring-v" title="${dashEsc(DASH_FMT.money(r.mtd))}">${dashCu(r.mtd, 'compact', 'ringv')}</b>${chg}`
      + `<span class="dash-ring-sub">${dashCu(r.pct, 'pctInt', 'ringp')} of ~${dashEsc(brfCompact(r.proj))} projected</span></div></div>`;
  },
  // Yesterday · Year to date · TACoS
  cards: () => {
    const s = dashView('sales'), a = dashView('ads');
    const c = brfCards(s.state === 'ok' ? s.v : null, a.state === 'ok' ? a.v : null);
    const card = (lbl, src, body, tip) => {
      const inner = src.state === 'loading' ? `${dashSk('70%', '26px')}${dashSk('55%', '14px')}`
        : src.state === 'none' || !body ? `<b class="dash-mini-v">${dashNa(src.why || 'not available')}</b>` : body;
      return `<article class="dash-mini${src.old ? ' is-old' : ''}" title="${dashEsc(tip + (src.state === 'ok' ? ' · ' + src.when : ''))}"><span class="dash-mini-l">${dashEsc(lbl)}</span>${inner}</article>`;
    };
    const yest = c.yest && `<b class="dash-mini-v">${dashCu(c.yest.v, 'money', 'yest')}</b><span class="dash-mini-d">${dashChg(c.yest.chg, dashDay(c.yest.day) + ' last year', 'up')}</span>`;
    const ytd = c.ytd && `<b class="dash-mini-v">${dashCu(c.ytd.v, 'compact', 'ytd')}</b><span class="dash-mini-d">${dashChg(c.ytd.chg, 'last year', 'up')}</span>`;
    const tac = c.tacos && `<b class="dash-mini-v">${c.tacos.v == null ? dashNa('no sales recorded this week yet') : dashCu(c.tacos.v, 'pctInt', 'tacos')}</b><span class="dash-mini-d">${dashChg(c.tacos.chg, 'last week', 'down', 'pt')}</span>`;
    return `<div class="dash-minis">`
      + card('Yesterday', s, yest, 'Yesterday\'s sales (one US Pacific day, as the Sales Dashboard) against the same weekday last year')
      + card('Year to date', s, ytd, 'Sales from 1 January to now; the % compares complete days with the same dates last year, as the Sales Dashboard')
      + card('TACoS', a, tac, 'Ad spend ÷ all sales in the latest week of PPC & Organic, against the week before — lower is better')
      + '</div>';
  },
};
// The five points of the brand on view (each source's state handed over as the builders take it).
function dashPoints() {
  return brfPoints({ inv: dashView('inv'), ads: dashView('ads'), sa: dashView('sa'), lc: dashView('lc'), brands: dashBrandsOf(DASH.brand), now: Date.now() });
}
const dashPointWhen = src => { const v = dashView(src); return v.state === 'ok' ? v.when || '' : ''; };

/* ================= DRAWING ================= */
// Today's date and time, as the top bar says it.
const dashNowText = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  + ' · ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function dashClock() {
  const t = dashNowText();
  if (t === DASH.clock) return;
  DASH.clock = t;
  const el = document.querySelector('#paneDash .dash-now');
  if (el) el.textContent = t;
}
// The top bar: the logo, the tagline, the date and time, "Updated", the brand switch.
function dashTopHtml() {
  const brand = (v, t) => `<button type="button" data-dash-brand="${v}" aria-pressed="${DASH.brand === v}">${t}</button>`;
  DASH.clock = dashNowText();
  return `<header class="dash-top"><div class="dash-logo"><svg class="dash-logo-mark" width="34" height="14" viewBox="0 0 86 30" aria-hidden="true">`
    + '<path class="logo-arc" d="M4 21 C20 30, 62 30, 78 20" stroke-width="7" stroke-linecap="round" fill="none"/><path class="logo-tip" d="M78 20 l-1.5 7.5 l7 -4.5 z"/></svg>'
    + '<b class="dash-logo-name">Sellora</b><span class="dash-logo-tag">· your end-to-end seller partner</span></div>'
    + `<div class="dash-top-r"><span class="dash-now">${dashEsc(DASH.clock)}</span><span class="dash-upd"></span>`
    + `<div class="dash-seg dash-brands" role="group" aria-label="Brand">${brand('SP', 'Ridhi')}${brand('CPC', 'CPC')}${brand('ALL', 'All')}</div></div></header>`;
}
// "Good afternoon, Vansh. Here is your business in two minutes."
function dashHelloText() {
  const hour = new Date().getHours();
  const who = dashWho();
  return (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening') + (who ? ', ' + who : '') + '. Here is your business in two minutes.';
}
// Draw these slots. mode 'intro' = the page arriving; 'brand' = another brand picked (numbers count over); 'swap' = new figures for
// slots already on screen (they count over; a skeleton fades into its figure; nothing else moves).
function dashPaint(ids, mode) {
  const eng = DASH.eng || 'none';
  ids.forEach(id => {
    const el = $('dash-' + id);
    if (!el) return;
    let html;
    try { html = DASH_PAINT[id](); } catch (e) { html = dashNa('could not be drawn'); }
    const was = DASH.was[id];
    DASH.was[id] = /dash-sk/.test(html) ? 'sk' : html ? 'ok' : 'none';
    el.classList.toggle('is-empty', !html);
    el.innerHTML = html;
    try { dashAnim(id, el, mode, eng, was); } catch (e) { /* shown as it is */ }
  });
}
// The whole page.
function dashRender() {
  const root = $('dashRoot');
  if (!root) return;
  dashStop();
  DASH.memo = {};
  DASH.shown = {};
  DASH.was = {};
  DASH.drawn = {};
  const eng = DASH.eng = dashEngine();
  $('paneDash').classList.toggle('dash-fx', eng === 'css');
  const slot = (id, tag) => `<${tag || 'div'} class="dash-slot" id="dash-${id}"></${tag || 'div'}>`;
  root.innerHTML = dashTopHtml()
    + '<div class="dash-body">'
    + `<section class="dash-left" aria-label="The briefing"><p class="dash-hello">${dashEsc(dashHelloText())}</p>${slot('headline')}${slot('points')}</section>`
    + '<aside class="dash-right" aria-label="The pulse"><h3 class="dash-ok-h">Are we OK today?</h3>'
    + `${slot('ring')}${slot('cards')}`
    + (dashMay('sales') ? '<button type="button" class="dash-cta" data-dash-open="sales">Open the full Sales story <span aria-hidden="true">→</span></button>' : '')
    + '</aside></div>';
  DASH.rendered = true;
  dashUpdated();
  dashPaint(DASH_SLOTS, 'intro');
}
// "Updated HH:MM" — the time of the newest figure that arrived (amber "Showing saved figures" until one does).
function dashUpdated() {
  const el = document.querySelector('#paneDash .dash-upd');
  if (!el) return;
  const busy = Object.values(DASH.st).some(s => s.s === 'loading');
  el.textContent = DASH.lastFresh ? 'Updated ' + dashHm(DASH.lastFresh) + (busy ? ' · updating…' : '') : busy ? 'Loading…' : 'Showing saved figures';
  el.classList.toggle('is-old', !DASH.lastFresh);
}

/* ================= MOTION — CSS only; nothing when ✨ is off or the computer asks for reduced motion ================= */
// One slot: its numbers count; the first time it holds figures (or a skeleton turns into them) it fades in; the ring draws once.
function dashAnim(id, el, mode, eng, was) {
  dashNumbers(id, el, mode, eng);
  if (eng === 'none') return;
  const first = !DASH.drawn[id] && DASH.was[id] === 'ok';
  if (DASH.was[id] === 'ok') DASH.drawn[id] = true;
  const reveal = mode === 'swap' && was === 'sk';
  el.classList.remove('is-in', 'is-draw');
  if (first || reveal) { void el.offsetWidth; el.classList.add('is-in'); if (first) el.classList.add('is-draw'); }
}
// The numbers: from 0 on arrival (or from what was on screen for a brand change / new data), always ending on the exact text.
function dashNumbers(id, el, mode, eng) {
  el.querySelectorAll('[data-cu]').forEach(n => {
    const v = Number(n.dataset.cu), fmt = DASH_FMT[n.dataset.fmt], k = n.dataset.k;
    const prev = k in DASH.shown ? DASH.shown[k] : null;
    DASH.shown[k] = v;
    if (!fmt || eng === 'none') return;
    const from = mode === 'intro' || prev == null ? 0 : prev;
    if (from === v) return;
    const end = n.textContent;
    const delay = mode === 'intro' ? 120 + 60 * Math.max(0, DASH_SLOTS.indexOf(id)) : 0;
    n.textContent = fmt(from);
    DASH.cu.push({ el: n, from, v, fmt, end, t0: performance.now() + delay });
  });
  if (DASH.cu.length && !DASH.raf) DASH.raf = requestAnimationFrame(dashTick);
  // the safety net: whatever happens to the frames, every number shows its exact text within 3 s
  clearTimeout(DASH.safety);
  DASH.safety = setTimeout(dashStop, 3000);
}
function dashTick(t) {
  DASH.raf = 0;
  DASH.cu = DASH.cu.filter(x => {
    if (!x.el.isConnected) return false;
    const p = Math.min(1, Math.max(0, (t - x.t0) / 800));
    if (p >= 1) { x.el.textContent = x.end; return false; }
    x.el.textContent = x.fmt(x.from + (x.v - x.from) * (1 - Math.pow(1 - p, 3)));
    return true;
  });
  if (DASH.cu.length) DASH.raf = requestAnimationFrame(dashTick);
}
// Stop the counting: every number its exact text, now.
function dashStop() {
  if (DASH.raf) cancelAnimationFrame(DASH.raf);
  DASH.raf = 0;
  DASH.cu.forEach(x => { x.el.textContent = x.end; });
  DASH.cu = [];
  clearTimeout(DASH.safety);
}

/* ================= OPENING A SCREEN FROM A POINT OR THE BUTTON ================= */
// The brand on view goes with it where the screen has a brand picker that holds it.
function dashOpen(tab) {
  if (!dashMay(tab)) return;
  if (tab === 'health') {
    const el = $('hBrandView');
    if (el && el.options && [...el.options].some(o => o.value === DASH.brand)) el.value = DASH.brand;
  }
  showTab(tab);
}

/* ================= THE SCREEN, THE SWITCH, THE LOGO, SIGN-IN ================= */
// Opening the Dashboard: drawn at once (fresh, cached or skeleton figures); the loads already running fill it as they land.
async function ensureDash() {
  if (!DASH_READY) return;
  dashPrefetch();
  if ($('paneDash').classList.contains('hide')) return;
  try { dashRender(); } catch (e) { /* the page stays as it was */ }
}
(() => {
  try {
    const saved = dashGet(DASH_LS.brand);
    if (saved === 'ALL' || saved === 'SP' || saved === 'CPC') DASH.brand = saved;
  } catch (e) { /* All */ }
  const pane = $('paneDash');
  if (pane) pane.addEventListener('click', e => {
    const b = e.target.closest('[data-dash-brand]');
    if (b) {
      if (DASH.brand === b.dataset.dashBrand) return;
      DASH.brand = b.dataset.dashBrand;
      dashSet(DASH_LS.brand, DASH.brand);
      pane.querySelectorAll('[data-dash-brand]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      dashPaint(DASH_SLOTS, 'brand');
      return;
    }
    const o = e.target.closest('[data-dash-open]');
    if (o && !o.disabled) dashOpen(o.dataset.dashOpen);
  });
  // another screen, or the tab hidden: every count ends where it was going (nothing keeps running unseen)
  const settle = () => { if (!dashShown() || document.visibilityState === 'hidden') dashStop(); };
  if (pane && typeof MutationObserver === 'function') new MutationObserver(settle).observe(pane, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', settle);
  // ✨: aria-pressed = the choice. It is the one motion switch of the menu, the top bar and the cards too (core/reveal.js, which
  // does not read the computer's reduced-motion setting); the title says when the Dashboard's and Sales' own charts still do.
  const btn = $('fxBtn');
  const sync = () => {
    if (!btn) return;
    const on = dashFxSaved();
    btn.setAttribute('aria-pressed', String(on));
    btn.title = 'Animation: ' + (on ? 'on' + (dashReduce() ? ' (the Dashboard and Sales charts stay still: your computer asks for reduced motion)' : '') : 'off');
  };
  if (btn) btn.addEventListener('click', () => {
    dashSet(DASH_LS.fx, dashFxSaved() ? '0' : '1');
    sync();
    if (dashShown()) dashRender();
  });
  try {
    const mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq && mq.addEventListener) mq.addEventListener('change', () => { sync(); if (dashShown()) dashRender(); });
  } catch (e) { /* the setting is read again on every draw */ }
  sync();
  // The Sellora logo opens the Dashboard (the menu's close button beside it keeps its own job).
  document.querySelectorAll('#sideNav .brandtile, #sideNav .brandname').forEach(el => el.addEventListener('click', () => {
    if (dashMay('dash')) showTab('dash');
  }));
  // SIGN-IN: the loads start as soon as the account's rights are known (core/access.js applyPerms), whatever screen opens first.
  try {
    onAuthStateChanged(auth, async user => {
      if (!user) return;
      DASH.t0 = performance.now();
      const email = String(user.email || '').toLowerCase();
      for (let i = 0; i < 300 && !(ME.email === email && dashMay('dash')); i++) await dashSleep(25);
      dashPrefetch();
    });
  } catch (e) { /* the loads then start when the Dashboard opens */ }
  DASH_READY = true;
})();
