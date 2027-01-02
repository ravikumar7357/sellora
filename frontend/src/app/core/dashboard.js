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
 * Look: the app's tokens only (light and dark), Inter for the figures, Fraunces for the headline.
 * MOTION (21 Dec 2026) — the app's one switch, ✨ (selloraDashFx), and no reduced motion; every time is core/reveal.js RV_MS
 *   (cascade, count, draw, flash, pulse, drift, card, stagger, open), the CSS reads the same numbers as --mv-*:
 *     background  the Sales Dashboard's story background, its own code: the glow, its wave lines (sales-charts.js sdcLinePaths)
 *                 drawing in and drifting slowly, its rising dots (sdcDotsRun) — the dots stop while the tab is hidden, on a phone
 *                 and when another screen is open; it never takes a click
 *     arriving    the top bar fades in; the greeting rises; the headline word by word; the story fades; the five points one after
 *                 another; the Pulse slides in; the numbers count up once; the ring draws to its share, then breathes a soft glow
 *     later       a brand picked: the numbers count to the new values and the ring re-draws from where it was; fresh figures after
 *                 the saved ones: only the numbers that changed flash once; a skeleton turning into figures rises in
 *     hover       the points and the small cards lift a little with a soft border glow, the arrow slides right; a press sinks back
 *   ✨ off (or reduced motion): none of it — everything is simply there, the background still. Only transform and opacity move
 *   (and the ring's stroke); every entrance gives only its FROM state, so if it fails or is cut short the page is just in place;
 *   a redraw while the page is still arriving continues each move where it was. Every count ends on the exact text.
 * Main functions: ensureDash, dashPrefetch, dashRun, dashWatch, dashData, dashView, dashRender, dashPaint. */

// var, not const: core/nav.js's load-time showTab calls ensureDash before this file has run (it waits for this).
var DASH_READY = false;
const DASH_LS = { brand: 'selloraDashBrand', fx: 'selloraDashFx', cache: 'selloraDash.v5' };
const DASH_TIMEOUT = 15000;
const DASH = { brand: 'ALL', st: {}, memo: {}, sigUsed: {}, shown: {}, was: {}, html: {}, timing: {}, t0: 0, weekly: null, rsv: null, sa: null,
  eng: 'none', cu: new Map(), raf: 0, safety: 0, rendered: false, lastFresh: 0, watchT: 0, clock: '',
  enter: {}, introT0: 0, ringFrom: null, bg: { dots: null, dotsRaf: 0, colour: '', n: 0 } };
const DASH_NUM = new Intl.NumberFormat('en-US');
const DASH_FMT = {
  money: v => '$' + DASH_NUM.format(Math.round(v)),         // the Sales Dashboard's sdMoney: whole dollars
  compact: v => brfCompact(v),
  num: v => DASH_NUM.format(Math.round(v)),
  pctInt: v => Math.round(v) + '%',
  pct: v => (v > 0.05 ? '+' : v < -0.05 ? '−' : '') + Math.abs(v).toFixed(1) + '%',
  chg: v => brfPct(v),                                      // the ring's "+74%" vs last year
};
// The page's slots: the Briefing (headline + story, the five points), the Pulse (the ring, the three cards).
// (2 Jan 2027: and above them, only when a source could not be read, one line that says which, why, and "Try again": dashUnread.)
const DASH_SLOTS = ['why', 'headline', 'points', 'ring', 'cards'];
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
// What that line calls them.
const DASH_WHAT = { sales: 'the sales figures', ads: 'the advertising figures', inv: 'the stock figures', sa: 'the colours of Sales Analysis', lc: 'the listing counts' };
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
// The timings: core/reveal.js RV_MS and its easing RV_OUT, the app's one place for them. That file runs after this one, so they are
// read only while the page runs; without them (a test sandbox, a failed load) nothing moves.
const dashMv = k => { try { return RV_MS[k]; } catch (e) { return undefined; } };
const dashMvOk = () => { try { return !!(RV_MS && RV_MS.count && RV_MS.cascade && RV_MS.draw); } catch (e) { return false; } };
const dashEase = () => { try { return RV_OUT; } catch (e) { return 'ease-out'; } };
// How the Dashboard moves right now: 'css' (✨ on, the timings there), or 'none' (✨ off / reduced motion).
const dashEngine = () => (dashFxOn() && dashMvOk() ? 'css' : 'none');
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
  sales: () => [SD && SD.at, SD && SD.d, SD_LIVE, typeof T_MATCH !== 'undefined' && T_MATCH.biz, typeof tLiveAt === 'function' ? tLiveAt() : 0, sdToday()],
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
      // Early in the week (this week has no complete day yet: "$0 (0/7 days)"): the last complete week instead, against the one before it.
      const run = per[per.length - 1];
      const early = per.length >= 2 && !!run && !run.done && wDaysIn(run.w) < 1;
      const sh = early ? per.slice(0, -1) : per;
      const last = sh[sh.length - 1], prev = sh[sh.length - 2];
      return { per, last, wk: early ? 'last' : 'this', tacos: last && last.rev ? Math.round(last.spend / last.rev * 100) : null, days: last && !last.done ? wDaysIn(last.w) : 7,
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
  // ensureSales never throws: it keeps the reason for its own screen (SD_BAD)
  if (!SD.at && SD_BAD.hist) throw new Error(SD_BAD.hist === 'none yet' ? 'the nightly run has not made any yet' : SD_BAD.hist);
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
  const L = await vinsLoad(!!(typeof VINS !== 'undefined' && VINS.L && !VINS.L.stockOk));   // read without its stock before: read again
  if (!L) throw new Error((typeof VINS !== 'undefined' && VINS.err) || 'Variation Insights could not load');
  const rsv = {};
  let bad = null;
  await Promise.all(L.brands.map(async b => {
    try { const s = await stockSnap(b); const d = s && s.exists() ? s.data() : null; rsv[b] = d && d.rsv && typeof d.rsv === 'object' ? d.rsv : null; }
    catch (e) { rsv[b] = null; bad = e; }
  }));
  DASH.rsv = rsv;
  if (!L.stockOk && bad) throw bad;                        // not "no stock saved yet": it could not be read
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
  if (LM.meta) return;
  if (DASH.st.lc && DASH.st.lc.was) await lmRefresh();     // "Try again": ask the backend now, not at its own next time
  if (!LM.meta && LM.state === 'err') throw new Error(LM.err);
}
const DASH_LOAD = { sales: dashLoadSales, ads: dashLoadAds, inv: dashLoadInv, sa: dashLoadSa, lc: dashLoadLc };

// A source's data changed: work its figures out again, and redraw its slots when the Dashboard is on screen.
function dashChanged(key) {
  delete DASH.memo[key];
  if (DASH_KEYS[key] && dashShown() && DASH.rendered) dashPaint(['why', ...new Set(DASH_KEYS[key].slots)], 'swap');
}
// Load one source: its own 15-second clock, its slots redrawn when it lands (or fails), its figures kept in this browser.
function dashRun(key) {
  if (!dashMayKey(key)) return null;
  const st = DASH.st[key];
  if (st && (st.s === 'loading' || st.s === 'ok')) return null;
  DASH.st[key] = { s: 'loading', t0: dashMs(), was: st ? dashWhyNot(st) : '' };   // was: it failed before, and is read again now
  dashChanged(key);
  const timer = setTimeout(() => { if (DASH.st[key].s === 'loading') { DASH.st[key].s = 'timeout'; dashChanged(key); } }, DASH_TIMEOUT);
  return Promise.resolve().then(DASH_LOAD[key]).then(() => { DASH.st[key] = { s: 'ok', ms: dashMs() }; DASH.lastFresh = Date.now(); },
    e => { DASH.st[key] = { s: 'fail', why: readErrWhy(e) }; })
    .then(() => { clearTimeout(timer); delete DASH.memo[key]; if (DASH.st[key].s === 'ok') dashStore(key); dashChanged(key); dashUpdated();
      if (typeof ncSoon === 'function') ncSoon(key); });   // Numbers Check runs again on what just loaded (sales/sales-check.js)
}
// Why a source has no fresh figures: '' while it loads for the first time, or once it is read.
const dashWhyNot = st => (st.s === 'timeout' ? 'it took longer than 15 seconds' : st.s === 'fail' ? st.why : st.s === 'loading' ? st.was || '' : '');
// The sources that could not be read, for the line above the headline: [{ key, what, why }]. (One being tried again stays in it till its answer is in.)
const dashUnread = () => Object.keys(DASH_KEYS).filter(k => DASH.st[k] && dashMayKey(k))
  .map(k => ({ key: k, what: DASH_WHAT[k], why: dashWhyNot(DASH.st[k]) })).filter(x => x.why);
const dashAgain = () => Promise.all(dashUnread().map(x => dashRun(x.key)));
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
  if (dashShown() && DASH.rendered) { dashClock(); dashHello(); }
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
  return { state: 'none', why: "couldn't load just now" + (d.why ? ' (' + String(d.why).slice(0, 120) + ')' : ''), say: "couldn't load just now" };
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
  // what could not be read, why, and "Try again" — in words, for a phone has no mouse tip; nothing at all when everything was read
  why: () => {
    const bad = dashUnread();
    if (!bad.length) return '';
    const text = pkUnread(bad) + (bad.some(x => dashData(x.key).state === 'cached') ? ' The figures in amber are the last ones read.' : '');
    return `<p class="dash-why"><span${pkAloud('dash', text)}>${dashEsc(text)}</span> ${pkRetryBtn('dash', dashAgain)}</p>`;
  },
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
    if (s.state === 'none') return `<div class="dash-ring">${svg(null)}<div class="dash-ring-c"><b class="dash-ring-v">${dashNa(s.why)}</b><span class="dash-ring-sub">${dashEsc(s.say || s.why)}</span></div></div>`;
    const r = brfRing(s.v);
    if (r.none) {
      return `<div class="dash-ring" role="img" aria-label="Month sales ${dashEsc(DASH_FMT.money(s.v.mtd))}; ${dashEsc(r.none)}">${svg(null)}<div class="dash-ring-c">`
        + `<b class="dash-ring-v">${dashCu(s.v.mtd, 'compact', 'ringv')}</b><span class="dash-ring-sub">${brfNaSay(r.none)}</span></div></div>`;
    }
    const chg = r.chg == null ? `<span class="dash-ring-chg">${dashNa('no last-year figures to compare with')} vs LY</span>`
      : `<span class="dash-ring-chg ${r.chg <= -2 ? 'is-dn' : r.chg >= 2 ? 'is-up' : 'is-flat'}">${dashCu(r.chg, 'chg', 'ringc')} vs LY</span>`;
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
        : src.state === 'none' || !body ? `<b class="dash-mini-v">${dashNa(src.why || 'not available')}</b><span class="dash-mini-d"><span class="dash-vs">${dashEsc(src.say || src.why || 'not available')}</span></span>` : body;
      return `<article class="dash-mini${src.old ? ' is-old' : ''}" title="${dashEsc(tip + (src.state === 'ok' ? ' · ' + src.when : ''))}"><span class="dash-mini-l">${dashEsc(lbl)}</span>${inner}</article>`;
    };
    const yest = c.yest && `<b class="dash-mini-v">${dashCu(c.yest.v, 'money', 'yest')}</b><span class="dash-mini-d">${dashChg(c.yest.chg, dashDay(c.yest.day) + ' last year', 'up')}</span>`;
    const ytd = c.ytd && `<b class="dash-mini-v">${dashCu(c.ytd.v, 'compact', 'ytd')}</b><span class="dash-mini-d">${dashChg(c.ytd.chg, 'last year', 'up')}</span>`;
    // early in the week (no complete day of this week yet): the last complete week, against the one before it
    const lastWk = !!(c.tacos && c.tacos.wk === 'last');
    const tac = c.tacos && `<b class="dash-mini-v">${c.tacos.v == null ? dashNa(lastWk ? 'no sales recorded last week' : 'no sales recorded this week yet') : dashCu(c.tacos.v, 'pctInt', 'tacos')}</b>`
      + `<span class="dash-mini-d">${lastWk ? '<span class="dash-vs">last week</span>' : ''}${dashChg(c.tacos.chg, lastWk ? 'the week before' : 'last week', 'down', 'pt')}</span>`;
    return `<div class="dash-minis">`
      + card('Yesterday', s, yest, 'Yesterday\'s sales (one US Pacific day, as the Sales Dashboard) against the same weekday last year')
      + card('Year to date', s, ytd, 'Sales from 1 January to now; the % compares complete days with the same dates last year, as the Sales Dashboard')
      + card('TACoS', a, tac, lastWk
        ? 'Ad spend ÷ all sales in the last complete week of PPC & Organic (this week has no complete day yet), against the week before — lower is better'
        : 'Ad spend ÷ all sales in the latest week of PPC & Organic, against the week before — lower is better')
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
  return `<header class="dash-top"><div class="dash-logo"><svg class="dash-logo-mark" width="24" height="28" aria-hidden="true"><use href="#selloraS"/></svg>`
    + '<b class="dash-logo-name">Sellora</b><span class="dash-logo-tag">· your end-to-end seller partner</span></div>'
    + `<div class="dash-top-r"><span class="dash-now">${dashEsc(DASH.clock)}</span><span class="dash-upd"></span>`
    + `<div class="dash-seg dash-brands" role="group" aria-label="Brand">${brand('SP', 'Ridhi')}${brand('CPC', 'CPC')}${brand('ALL', 'All')}</div></div></header>`;
}
// "Good afternoon, Vansh. Here is your business in two minutes." — no name known: "Good afternoon. Here is …" (no comma).
function dashHelloText() {
  const hour = new Date().getHours();
  const who = dashWho();
  return (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening') + (who ? ', ' + who : '') + '. Here is your business in two minutes.';
}
// The greeting again, when it reads differently: the page can be drawn before the signed-in account is known (core/nav.js opens the
// Dashboard at load; the name comes with sign-in), and the hour moves on. Called on sign-in and every 2 s (dashWatch).
function dashHello() {
  const el = document.querySelector('#paneDash .dash-hello');
  if (!el) return;
  const t = dashHelloText();
  if (el.textContent !== t) el.textContent = t;
}
// Draw these slots. mode 'intro' = the page arriving; 'brand' = another brand picked (numbers count over, the ring re-draws); 'swap' =
// new figures for slots already on screen (only the numbers that changed move, and flash; a skeleton rises into its figures). A
// slot whose drawing is the same as the one on screen is left as it is (nothing restarts, nothing flickers).
function dashPaint(ids, mode) {
  ids.forEach(id => {
    const el = $('dash-' + id);
    if (!el) return;
    let html;
    try { html = DASH_PAINT[id](); } catch (e) { html = dashNa('could not be drawn'); }
    if (mode === 'swap' && id in DASH.html && html === DASH.html[id]) return;
    const was = DASH.was[id];
    DASH.was[id] = /dash-sk/.test(html) ? 'sk' : html ? 'ok' : 'none';
    DASH.html[id] = html;
    if (id === 'ring') DASH.ringFrom = dashRingNow(el);
    el.classList.toggle('is-empty', !html);
    el.innerHTML = html;
    try { dashAnim(id, el, mode, was); } catch (e) { /* shown as it is */ }
  });
}
// The background: the Sales Dashboard's story background, its own code and CSS (sales/sales-charts.js sdcLinePaths, the same seed as its
// first chapter; .sdx-bg / .sdx-glow / .sdx-lines in styles.css). Behind everything, faint, never a click.
function dashBgHtml() {
  let lines = '';
  try { if (typeof sdcLinePaths === 'function') lines = sdcLinePaths(sdcSeeded(7)); } catch (e) { lines = ''; }
  return '<div class="sdx-bg dash-bg" aria-hidden="true"><div class="sdx-glow"></div>'
    + `<svg class="sdx-lines" viewBox="0 0 1200 420" preserveAspectRatio="none" focusable="false">${lines}</svg><canvas id="dashDots"></canvas></div>`;
}
// The whole page.
function dashRender() {
  const root = $('dashRoot');
  if (!root) return;
  dashStop();
  dashDotsStop();
  DASH.memo = {};
  DASH.shown = {};
  DASH.was = {};
  DASH.html = {};
  DASH.enter = {};
  DASH.ringFrom = null;
  const eng = DASH.eng = dashEngine();
  $('paneDash').classList.toggle('dash-fx', eng === 'css');
  const slot = (id, tag) => `<${tag || 'div'} class="dash-slot" id="dash-${id}"></${tag || 'div'}>`;
  root.innerHTML = dashBgHtml() + dashTopHtml()
    + '<div class="dash-body">'
    + `<section class="dash-left" aria-label="The briefing"><p class="dash-hello">${dashEsc(dashHelloText())}</p>${slot('why')}${slot('headline')}${slot('points')}</section>`
    + '<aside class="dash-right" aria-label="The pulse"><h3 class="dash-ok-h">Are we OK today?</h3>'
    + `${slot('ring')}${slot('cards')}`
    + (dashMay('sales') ? '<button type="button" class="dash-cta" data-dash-open="sales">Open the full Sales story <span aria-hidden="true">→</span></button>' : '')
    + '</aside></div>';
  DASH.rendered = true;
  DASH.introT0 = performance.now();
  dashUpdated();
  dashPaint(DASH_SLOTS, 'intro');
  try { dashIntro(root); } catch (e) { /* shown as it is */ }
  dashDots();
}
// "Updated HH:MM" — the time of the newest figure that arrived (amber "Showing saved figures" until one does).
function dashUpdated() {
  const el = document.querySelector('#paneDash .dash-upd');
  if (!el) return;
  const busy = Object.values(DASH.st).some(s => s.s === 'loading');
  el.textContent = DASH.lastFresh ? 'Updated ' + dashHm(DASH.lastFresh) + (busy ? ' · updating…' : '') : busy ? 'Loading…' : 'Showing saved figures';
  el.classList.toggle('is-old', !DASH.lastFresh);
}

/* ================= MOTION — ✨ on and no reduced motion (DASH.eng 'css'); every time from core/reveal.js RV_MS ================= */
const DASH_RISE = [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }];
const DASH_SLIDE = [{ opacity: 0, transform: 'translateX(20px)' }, { opacity: 1, transform: 'none' }];
// From a state to the element's own (offset 0: a lone keyframe without it would be the END state, a fade OUT)
const DASH_FADE = [{ opacity: 0, offset: 0 }];       // up to whatever opacity the element has (the glow keeps its faint one)
const DASH_SOFT = [{ opacity: 0.35, offset: 0 }];    // another brand: the words settle in
// When each part starts as the page arrives, in ms after the first paint: steps of RV_MS.cascade.
function dashPlan(id) {
  const c = dashMv('cascade');
  return ({ top: 0, hello: c, headline: 2 * c, right: 2 * c, ring: 3 * c, cards: 4 * c, points: 4 * c })[id] || 0;
}
// When a slot's entrance is over (its words, its points one after another, its count): a redraw before then continues it.
const dashEnd = e => e.t0 + e.base + dashMv('card') + 6 * dashMv('cascade') + 16 * dashMv('stagger');
/* One entrance on el, planned to start `at` ms after t0 and last dur ms. A redraw while it runs picks it up where it was (a negative
   delay); one already over does nothing. Only its FROM state is held (fill backwards), so whatever happens the element ends in place. */
function dashMove(el, frames, t0, at, dur) {
  if (!el || DASH.eng !== 'css' || typeof el.animate !== 'function' || !dur) return null;
  const delay = t0 + at - performance.now();
  if (delay + dur <= 0) return null;
  try { return el.animate(frames, { duration: dur, delay, easing: dashEase(), fill: 'backwards' }); } catch (e) { return null; }
}
// The page arriving: the top bar fades in, the greeting rises, the Pulse slides in, the background's glow fades up and its lines draw
// in. (The slots move themselves: dashEnter.)
function dashIntro(root) {
  if (DASH.eng !== 'css') return;
  const t0 = DASH.introT0, card = dashMv('card'), c = dashMv('cascade'), draw = dashMv('draw');
  dashMove(root.querySelector('.dash-top'), DASH_FADE, t0, dashPlan('top'), card);
  dashMove(root.querySelector('.dash-hello'), DASH_RISE, t0, dashPlan('hello'), card);
  dashMove(root.querySelector('.dash-right'), DASH_SLIDE, t0, dashPlan('right'), card);
  dashMove(root.querySelector('.dash-bg .sdx-glow'), DASH_FADE, t0, 0, draw);
  root.querySelectorAll('.dash-bg .sdx-lines path').forEach((p, i) => dashMove(p, [{ strokeDashoffset: '1px' }, { strokeDashoffset: '0px' }], t0, i * 2 * c, 2 * draw));
}
// A slot's entrance — its turn as the page arrives, or its first figures after a skeleton. e = { t0, base }.
function dashEnter(id, el, e) {
  const card = dashMv('card'), c = dashMv('cascade'), st = dashMv('stagger');
  if (id === 'headline') {
    const h = el.querySelector('.dash-headline');
    if (h && !h.children.length) {
      // word by word: the same words, each in a span (the headline reads exactly as before)
      const words = h.textContent.split(' ');
      h.innerHTML = words.map(w => `<span class="dash-w">${dashEsc(w)}</span>`).join(' ');
      h.querySelectorAll('.dash-w').forEach((w, i) => dashMove(w, DASH_RISE, e.t0, e.base + i * st, card));
      el.querySelectorAll('.dash-story, .dash-asof').forEach(x => dashMove(x, DASH_FADE, e.t0, e.base + words.length * st + c, card));
    } else dashMove(el.firstElementChild, DASH_FADE, e.t0, e.base, card);
  } else if (id === 'points') {
    el.querySelectorAll('.dash-points > li').forEach((li, i) => dashMove(li, DASH_RISE, e.t0, e.base + i * c, card));
  } else if (id === 'cards') {
    el.querySelectorAll('.dash-mini').forEach((m, i) => dashMove(m, DASH_RISE, e.t0, e.base + i * c, card));
  } else if (id === 'ring') {
    dashMove(el.querySelector('.dash-ring-c'), DASH_FADE, e.t0, e.base, card);
  }
}
// One slot just drawn: its entrance if it has one running (or its first figures just replaced a skeleton), its numbers, its ring.
function dashAnim(id, el, mode, was) {
  if (DASH.eng !== 'css') { dashNumbers(id, el, mode, null); return; }
  const now = performance.now();
  let e = DASH.enter[id];
  if (mode === 'intro') e = DASH.enter[id] = { t0: DASH.introT0, base: dashPlan(id) };
  else if (was === 'sk' && DASH.was[id] !== 'sk' && !(e && now < e.t0 + e.base)) e = DASH.enter[id] = { t0: now, base: 0 };
  const live = !!e && now < dashEnd(e) ? e : null;
  if (live) dashEnter(id, el, live);
  else if (mode === 'brand' && (id === 'headline' || id === 'points')) dashMove(el, DASH_SOFT, now, 0, dashMv('open'));
  dashNumbers(id, el, mode, live);
  if (id === 'ring') dashRing(el, live);
}
/* The numbers. Arriving: up from 0, in their slot's turn. Another brand: from what was on screen. Fresh figures after the saved ones:
   only a number that changed counts over, with a short highlight. A count still running when its slot is redrawn goes on from where
   it is. Every count ends on the exact text, and within 3 s whatever happens. e = the slot's entrance running, or null. */
const dashCuAt = (x, t) => { const p = Math.min(1, Math.max(0, (t - x.start) / x.dur)); return x.from + (x.v - x.from) * (1 - Math.pow(1 - p, 3)); };
function dashNumbers(id, el, mode, e) {
  const now = performance.now(), dur = dashMv('count');
  el.querySelectorAll('[data-cu]').forEach(n => {
    const v = Number(n.dataset.cu), fmt = DASH_FMT[n.dataset.fmt], k = n.dataset.k;
    const prev = k in DASH.shown ? DASH.shown[k] : null;
    DASH.shown[k] = v;
    const old = DASH.cu.get(k);
    DASH.cu.delete(k);
    if (!fmt || DASH.eng !== 'css' || !dur) return;
    let from, start;
    if (old) { from = dashCuAt(old, now); start = Math.max(now, old.start); }
    else if (e && (mode === 'intro' || prev == null)) { from = 0; start = e.t0 + e.base + dashMv('cascade'); }
    else if (prev != null && prev !== v) { from = prev; start = now; if (mode === 'swap' && !e) n.classList.add('dash-flash'); }
    else return;
    if (from === v) return;
    const end = n.textContent;
    n.textContent = fmt(from);
    DASH.cu.set(k, { el: n, from, v, fmt, end, start, dur });
  });
  if (DASH.cu.size && !DASH.raf) DASH.raf = requestAnimationFrame(dashTick);
  // the safety net: whatever happens to the frames, every number shows its exact text within 3 s
  clearTimeout(DASH.safety);
  if (DASH.cu.size) DASH.safety = setTimeout(dashStop, 3000);
}
function dashTick(t) {
  DASH.raf = 0;
  DASH.cu.forEach((x, k) => {
    if (!x.el.isConnected) { DASH.cu.delete(k); return; }
    if (t - x.start >= x.dur) { x.el.textContent = x.end; DASH.cu.delete(k); return; }
    const s = x.fmt(dashCuAt(x, t));
    if (x.el.textContent !== s) x.el.textContent = s;
  });
  if (DASH.cu.size) DASH.raf = requestAnimationFrame(dashTick);
}
// Stop the counting: every number its exact text, now.
function dashStop() {
  if (DASH.raf) cancelAnimationFrame(DASH.raf);
  DASH.raf = 0;
  DASH.cu.forEach(x => { x.el.textContent = x.end; });
  DASH.cu.clear();
  clearTimeout(DASH.safety);
}
// The ring's arc right now (mid-move too), read just before a redraw replaces it, so the next draw starts from there.
function dashRingNow(el) {
  const fg = DASH.eng === 'css' && el.querySelector ? el.querySelector('.dash-ring-fg') : null;
  if (!fg) return null;
  try { const v = parseFloat(getComputedStyle(fg).strokeDashoffset); return isFinite(v) ? v : null; } catch (e) { return null; }
}
// The ring drawing: as the page arrives (or its first figures land) from empty, in its turn; for another brand or new figures, from
// where it was to its new share. (Then the CSS breathes its soft glow: .dash-ring::before.)
function dashRing(el, e) {
  const fg = el.querySelector('.dash-ring-fg');
  if (!fg || DASH.eng !== 'css') return;
  const off = parseFloat(fg.style.getPropertyValue('--off')), len = parseFloat(fg.style.getPropertyValue('--len'));
  if (!isFinite(off) || !isFinite(len)) return;
  let from = DASH.ringFrom, t0 = performance.now(), at = 0;
  if (e) { from = len; t0 = e.t0; at = e.base + dashMv('cascade'); } else if (from == null) from = len;
  if (Math.abs(from - off) < 0.5) return;
  dashMove(fg, [{ strokeDashoffset: from + 'px' }, { strokeDashoffset: off + 'px' }], t0, at, dashMv('draw'));
}
// The background's rising dots: the Sales Dashboard's own loop (sales/sales-charts.js sdcDotsRun) on this page's canvas. It runs only
// while the Dashboard is on screen with ✨ on, the tab showing and not on a phone; it stops by itself otherwise (and is started again
// when the Dashboard or the tab comes back). The dot colour is the theme's --sx-dot, read again about once a second.
const dashBgMotion = () => DASH.rendered && DASH.eng === 'css' && dashShown() && !(typeof sdcPhone === 'function' && sdcPhone());
function dashDots() {
  const cv = $('dashDots'), pane = $('paneDash');
  if (!cv || !pane || typeof sdcDotsRun !== 'function' || !dashBgMotion() || document.hidden) return;
  const colour = () => {
    if (!DASH.bg.colour || ++DASH.bg.n % 60 === 0) DASH.bg.colour = getComputedStyle(pane).getPropertyValue('--sx-dot').trim() || 'transparent';
    return DASH.bg.colour;
  };
  try { sdcDotsRun({ cv, st: DASH.bg, alive: () => cv.isConnected && dashBgMotion(), colour }); } catch (e) { /* the background stays still */ }
}
function dashDotsStop() {
  if (DASH.bg.dotsRaf) cancelAnimationFrame(DASH.bg.dotsRaf);
  DASH.bg.dotsRaf = 0;
  DASH.bg.colour = '';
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
  // another screen, or the tab hidden: every count ends where it was going, the dots stop and the CSS loops pause (nothing keeps
  // running unseen); back on screen, the dots start again
  const settle = () => {
    const hidden = document.visibilityState === 'hidden';
    if (pane) pane.classList.toggle('dash-paused', hidden);
    if (!dashShown() || hidden) { dashStop(); dashDotsStop(); } else dashDots();
  };
  if (pane && typeof MutationObserver === 'function') new MutationObserver(settle).observe(pane, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', settle);
  // from a phone's width back to a laptop's: the dots come back (they stop by themselves on a phone)
  let resizeT = 0;
  window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (dashShown()) dashDots(); }, dashMv('fold') || 0); });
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
  // SIGN-IN: the loads start as soon as the account's rights are known (core/access.js applyPerms), whatever screen opens first —
  // but an Advertising page that opens first gets its own figures before them (adsSettled, ads/ads-loading.js; 22 Dec 2026).
  try {
    onAuthStateChanged(auth, async user => {
      if (!user) return;
      DASH.t0 = performance.now();
      const email = String(user.email || '').toLowerCase();
      for (let i = 0; i < 300 && !(ME.email === email && dashMay('dash')); i++) await dashSleep(25);
      dashHello();                                  // the page may have been drawn before the account was known: greet by name now
      if (typeof adsSettled === 'function') await adsSettled();
      dashPrefetch();
    });
  } catch (e) { /* the loads then start when the Dashboard opens */ }
  DASH_READY = true;
})();
