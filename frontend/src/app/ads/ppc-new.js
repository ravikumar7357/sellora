/* ================= ADS · PPC & ORGANIC · NEW: the redesigned PPC & Organic page (test) =================
 * Screens: PPC & Organic · New (tab 'ppcn', pane panePpcn — an empty div this file fills; core/nav.js calls
 * ensurePpcn). Everything on it is drawn by pxRender: the toolbar (Range report / Columns by date, brand,
 * Parent / Child, search, Columns, Download), the quick-filter chips and column sets, the six boxes of
 * totals, the date chips or the column set-up bar, and the table. The three pop-ups (dates, columns, show
 * columns) are drawn inside it. One set of delegated listeners (pxWire) handles every click, key and change.
 * Does: keeps NO store of its own — it reads WEEKLY and WDAY (filled by loadWeekly / wNightly in
 * ads/ppc-organic.js) plus the second worker's caches for orders and ad units (pxExtra → PXN). pxPlan decides
 * which store answers a date range (per-day from WDAY.from, whole weeks before, else nothing); pxSumAsin and
 * pxStats add an ASIN or a list of ASINs up over a plan (memoised per render) and pxDerive works the ratios out
 * from the totals; pxEntities builds the parents or children in view; pxCtx works out everything one render
 * needs; pxRangeTable and pxColTable draw the two table shapes; pxCsv downloads what is on screen. The user's
 * choices (never dates) are remembered in localStorage (PX_KEY, pxSave).
 * Main functions: pxSave, pxFmtRange, pxColLabel, pxRange, pxDefEnd, pxCols, pxColsDesc, pxSaleWeeks, pxPlan,
 * pxExtra, pxAcctOrders, pxSessions, pxSumAsin, pxDerive, pxStats, pxLookup, pxImages, pxPic, pxEntities, pxCtx,
 * pxVal, pxChange, pxSorted, pxDelta, pxProd, pxRangeCells, pxKids, pxKidBar, pxRangeTable, pxColTable, pxDatePop,
 * pxColsPop, pxShowPop, pxChartBuckets, pxSeries, pxChartSvg, pxChartTip, pxChartCard, pxWeekCell,
 * pxAlertRows, pxAlertsCard, pxBoxes, pxRender, pxFit, pxStick, pxCsv, pxWire, ensurePpcn.
 * 12 Nov 2026 (UI pass, after the Ad Console): the trend chart (organic / ad sales, ad spend, TACoS), change pills on
 * the strip and the period cards, ROAS / CPC / Unit session % beside "Ad CVR" (renamed from "Conv. rate" — it is
 * ad orders ÷ clicks, not the old tab's units ÷ sessions), Last week / Last 4 weeks chips and 13 / 26 week column
 * set-ups (the ranges that carry sessions), when each part of the nightly landed, and "What moved" — the old tab's
 * alerts (W_ALERT). Second pass, same day: renamed Product Performance; "Why did it move?" (ads/product-why.js — the
 * side panel, opened from any product's name and the "Why?" on rows that fell 30%+), whose six-way split also names the
 * main cause in What moved; sparklines on the strip, day bars on the period cards, the 8-week trend column, and the
 * biggest falls and gains.
 * 13 Nov 2026 (Vishesh): the top of the page is the PPC & Organic · New layout again — the five period cards and
 * the six totals, plain, only bigger and coloured, the date row Today … Last month · Custom (Last week / Last 4
 * weeks are quick picks inside Custom), 14 days by default (18 Nov: the last 7 complete days) and the original table columns (the 8-week trend,
 * Unit session %, ROAS and CPC are still in Columns). New above the period cards: one card per brand with its
 * parents and child ASINs (pxBrandCards — the same count as the table's All row), how many of them sold in the
 * dates, and how many Listing Health holds. The chart, the trend lines and What moved moved to the end of the
 * page, under the table ("Trends & what moved").
 * Second pass, 13 Nov: an (i) on every block and graph (pxI / pxInfoShow — what it shows, what it compares, against which
 * dates, worked out for what is on screen; pxCmp gives the words), captions over the brand and period cards, the Custom
 * dates pop-up with the whole-week picks as cards and a live "you will see / compared with" (pxDateLiveHtml), and
 * "Why did it move?" inside the page instead of a panel over it (pxWhyRow; see ads/product-why.js).
 * 22 Dec 2026 (Vishesh, Palak ma'am's comments): the dates and the six totals (All sales, Units, Organic share, Ad spend, ACoS,
 * TACoS: pxBoxes) right under the date buttons, each with its change and its line, so the second row of the same totals at the end
 * of the page is gone. The table opens on six figures (PX_MAIN: Sales, Change, Ad spend, Share of ad spend, ACoS, Organic share),
 * the product is its picture, category (Amazon's product type, pxCatOf) and ASIN in about 250 px, the All products row says how many
 * active parents and children there are, the dates stand again under the table, and NOTHING SCROLLS SIDEWAYS (pxFit: columns a
 * window has no room for wait behind ‹ ›). "What moved" is a folded card of its own under the table (pxAlertsCard).
 * 23 Dec 2026 (Vishesh): the "By brand" and "Periods" cards of 13 Nov, and the Summary fold that held them, are gone: the table stands
 * right under the six boxes. The bar's Brand switch and date buttons show one brand or one period. What only the cards said has moved:
 * how many products sold is in the All products row's tip (pxSold), and an unfinished day's order items stand beside the units of the
 * same read in the Units box (pxOrderPair).
 * 25 Dec 2026 (Vishesh): a switch right over the table, CATEGORY | SUB-CATEGORY (PX.nm, kept in this browser): what the rows call a
 * product. Category is what the page opens on, as before; sub-category is the product's own name (pxNameOf: the one typed by hand, else
 * Amazon's for the parent, made short) with a pencil beside it, Listing Audit's own name editor. */

/* ================= PPC & ORGANIC · NEW (test) =================
 * The redesigned PPC & Organic, BESIDE the old tab rather than over it (Ravi, 2026-10-29): one toolbar
 * row, date chips above the products, columns built as N × X days, a picture on every row.
 *
 * READS ONLY WHAT THE OLD TAB READS, and keeps no store of its own. WEEKLY and WDAY are filled by the
 * same loadWeekly + wNightly the old tab uses — same ten-minute throttle — so the two tabs can never
 * disagree, and opening this one costs nothing the old one does not.
 *
 * Who sees it: everyone who holds PPC & Organic (TAB_INHERIT in nav.js). The Firestore rules gate
 * these documents on `weekly`, so granting this tab on its own would only ever open an empty screen.
 *
 * Which store answers a date range — decided by the dates, exactly as wRangePlan decides it:
 *   · on or after WDAY.from          → the per-day store (sales, units, ad spend, ad sales)
 *   · whole Sunday→Saturday weeks     → the weekly store
 *   · anything else                   → nothing, and the screen says why instead of guessing
 */
// localStorage key of the remembered choices, and how many rows one "Show more" adds.
/* 'pxState2' (13 Nov): the page went back to the PPC & Organic · New layout (Vishesh) with the extras moved to the
 * end and four columns hidden by default — a new key, so everybody starts from those defaults rather than a
 * remembered "show every column" from the busier version. */
const PX_KEY = 'pxState2';
const PX_PAGE = ADS_ROWS;
// The page's state. mode: range / cols; level: parent / child; dkey: the date chip ('custom' = lo..hi); pc: the
// column set-up; hide: hidden columns; q: the search; chip: the quick filter; sk / sd: sort key and direction;
// open: opened parents; kidN: sizes shown per parent; pop: the open pop-up; draft: the pop-up's unsaved values.
// cgran: the trend chart's bars ('auto' / 'day' / 'week'); chart: the chart is open; alertWk: which finished week
// the "What moved" card reads (0 = the last one); alertAll: that card shows every row, not the first few.
// PX_MAIN: the figures the table opens on (22 Dec 2026, Palak ma'am's comments): Sales, Change, Ad spend, Share of ad spend, ACoS,
// Organic share. Every other one is in "Show" and "Columns". cOff: the first figure column on view when they do not all fit (pxFit;
// null: the first ones, or the newest dates in Columns by date). moved: "What moved" is open.
const PX_MAIN = ['rev', 'vp', 'spend', 'sh', 'acos', 'op'];
let PX = {
  mode: 'range', level: 'parent', brand: 'ALL', metric: 'rev', dkey: 'd7', lo: '', hi: '',
  pc: { n: 4, len: 7, end: '', preset: null }, hide: ['tr', 'se', 'usp', 'o', 'vpO', 'u', 'vpSp', 'adSales', 'roas', 'adO', 'adU', 'cl', 'cpc', 'cr', 'vpCr', 'vpAc', 'tacos', 'ou', 'os'], q: '', recOpen: false, recF: new Set(), recAll: new Set(), chip: 'all', sk: 'rev', sd: -1,
  open: new Set(), kidN: {}, pop: null, draft: null, show: PX_PAGE, msg: '', loading: false, night: false, anim: false,
  cgran: 'auto', chart: true, alertWk: 0, alertAll: false,
  // why: the "Why did it move?" panel when open — { key, n (weeks compared), end (the last week's Sunday), fit }
  why: null, whyAnim: false,
  cOff: null, cKey: '', moved: false,
  nm: 'cat',   // what a product is called: 'cat' its category, 'sub' its sub-category (pxCalled)
};
/* An opened parent shows its biggest sizes first and only this many — a 246-size tablecloth opened in
 * full buries every other product under it. Per parent; 0 means all. (b20ba1a, 29 Oct; restored 2 Nov.) */
const PX_KID_STEPS = [10, 20, 50, 100, 0];
const pxKidLimit = key => (PX.kidN[key] != null ? PX.kidN[key] : 10);
// Only the choices are remembered, never dates: a remembered "12–26 Oct" would be stale by Monday.
// PX_SAVED_KNOWN: the range-report columns that existed when the choices were saved (see pxSaveKnown below).
let PX_SAVED_KNOWN = null;
const PX_HIDE0 = PX.hide;
try {
  const s = JSON.parse(localStorage.getItem(PX_KEY) || '{}');
  ['mode', 'level', 'metric', 'dkey', 'hide', 'cgran', 'chart', 'nm'].forEach(k => {
    if (s[k] != null) PX[k] = s[k];
  });
  if (s.pc) PX.pc = { n: s.pc.n || 4, len: s.pc.len || 7, end: '', preset: s.pc.preset || null };
  // "Last 3 months" (3 × 30 days) could only ever fill its newest column — older days exist only as whole
  // Sunday–Saturday weeks — so a remembered one becomes the 13 weeks it was trying to show (12 Nov).
  if (PX.pc.preset === 'm3') PX.pc = { n: 13, len: 7, end: '', preset: 'w13' };
  if (Array.isArray(s.known)) PX_SAVED_KNOWN = s.known;
  /* OPEN ON THE LAST 7 DAYS (the TrainAdz comparison, 18 Nov 2026: "Product Performance opens on Today, where every cell is a
   * dash because ad data runs to the day before yesterday"). The page never opens on Today or Yesterday, and a choice saved
   * before this (most often the old 14-day default, saved with everything else) opens once on the new one. The 7 days end
   * yesterday like every other range (22 Dec 2026); "Last 7 complete days" (c7), which ended a day earlier whenever the ad report
   * did, is no longer a choice. */
  if (['c7', 'custom', 'today', 'yest'].includes(PX.dkey) || (!s.c7 && PX.dkey === 'd14')) PX.dkey = 'd7';
  /* THE SHORT TABLE, ONCE (22 Dec 2026): every drawing saves the columns, so the 17 the table opened on until now are in every
   * browser as if they had been picked. Exactly those open on the new ones (PX_MAIN); columns somebody really picked stay theirs. */
  if (!s.main && Array.isArray(s.hide) && s.hide.slice().sort().join() === 'cpc,roas,tr,usp,vpCr,vpO,vpSp') { PX.hide = PX_HIDE0; PX_SAVED_KNOWN = null; }
} catch (e) { /* storage off — defaults */ }
// A remembered choice this version no longer has would break every render — fall back to the defaults.
if (!['range', 'cols'].includes(PX.mode)) PX.mode = 'range';
if (!['parent', 'child'].includes(PX.level)) PX.level = 'parent';
if (!['cat', 'sub'].includes(PX.nm)) PX.nm = 'cat';
if (!Array.isArray(PX.hide)) PX.hide = [];
if (!['auto', 'day', 'week'].includes(PX.cgran)) PX.cgran = 'auto';
PX.chart = PX.chart !== false;
// Remember the choices (mode, level, metric, date chip, hidden columns, column set-up, chart, category or sub-category) in localStorage.
function pxSave() {
  try {
    localStorage.setItem(PX_KEY, JSON.stringify({
      mode: PX.mode, level: PX.level, metric: PX.metric, cgran: PX.cgran, chart: PX.chart, nm: PX.nm,
      dkey: PX.dkey, hide: PX.hide, known: PX_RCOLS.map(x => x[0]), c7: 1, main: 1,
      pc: { n: PX.pc.n, len: PX.pc.len, preset: PX.pc.preset } }));
  } catch (e) { /* fine */ }
}

/* ---------- formatting ---------- */
// HTML-escape; money to whole dollars; percent to one decimal; signed percent; short money ($1.2k); days in a range.
const pxEsc = s => String(s == null ? '' : s)
  .replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const pxMoney = v => (v == null ? '—' : '$' + Math.round(v).toLocaleString('en-US'));
const pxPct = v => (v == null ? '—' : v.toFixed(1) + '%');
const pxSgn = v => (v == null ? '—' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(1) + '%');
const pxShort = v => (v == null ? '—'
  : v >= 10000 ? '$' + (v / 1000).toFixed(0) + 'k'
  : v >= 1000 ? '$' + (v / 1000).toFixed(1) + 'k'
  : '$' + Math.round(v));
const pxLen = (lo, hi) => Math.round((Date.parse(hi) - Date.parse(lo)) / 86400000) + 1;
// "3 Aug" and "Aug 3" from an ISO date.
function pxDM(iso) {
  const d = wDate(iso);
  return d.getUTCDate() + ' ' + W_MON[d.getUTCMonth()];
}
function pxMD(iso) {
  const d = wDate(iso);
  return W_MON[d.getUTCMonth()] + ' ' + d.getUTCDate();
}
// A date range for reading: "3–9 Aug 2026", "28 Jul – 3 Aug 2026", or one day.
function pxFmtRange(lo, hi) {
  if (!lo || !hi) return '—';
  const y = ' ' + hi.slice(0, 4);
  if (lo === hi) return pxDM(lo) + y;
  return lo.slice(0, 7) === hi.slice(0, 7)
    ? wDate(lo).getUTCDate() + '–' + pxDM(hi) + y
    : pxDM(lo) + ' – ' + pxDM(hi) + y;
}
// The same without the year, for a date button: "3–9 Aug", "28 Jul–3 Aug".
const pxDays = (lo, hi) => (lo === hi ? pxDM(lo) : (lo.slice(0, 7) === hi.slice(0, 7) ? wDate(lo).getUTCDate() : pxDM(lo)) + '–' + pxDM(hi));
// A column header's dates: "Aug 3–9", "Jul 28 – Aug 3", or one day.
function pxColLabel(lo, hi) {
  if (lo === hi) return pxMD(lo);
  return lo.slice(0, 7) === hi.slice(0, 7)
    ? pxMD(lo) + '–' + wDate(hi).getUTCDate()
    : pxMD(lo) + ' – ' + pxMD(hi);
}

/* ---------- dates ---------- */
// PT, the marketplace's day — sdToday() is what every other date on this app is measured against.
/* pxToday: sdToday(), asked at most once a second. sdToday converts the clock to Pacific time through toLocaleString,
 * which is slow, and one render asked it once per product (pxStats' "is this period finished?") — 3,700 times at child
 * level, the biggest single cost of a redraw (12 Nov profile). The day cannot change between two calls a second apart
 * in any way that matters to one render. */
let PX_TD = { at: 0, v: '' };
function pxToday() {
  const n = Date.now();
  if (n - PX_TD.at > 1000 || !PX_TD.v) PX_TD = { at: n, v: sdToday() };
  return PX_TD.v;
}
// The last day the per-day ad figures reach — Amazon's ad report runs a day or two behind the sales: the newest day any product
// has an ad figure on, in the per-day store (worked out once per read of it); before that store is read, the day before
// yesterday. Never after yesterday.
let PX_ADLAST = { key: '', v: '' };
function pxAdLast(t) {
  const y = sdShift(t, -1), rows = WDAY.rows || {}, key = WDAY.at + '|' + Object.keys(rows).length;
  if (PX_ADLAST.key !== key) {
    let hi = '';
    Object.values(rows).forEach(r => Object.keys((r && r.days) || {}).forEach(d => { if (d > hi && r.days[d].spend != null) hi = d; }));
    PX_ADLAST = { key, v: hi };
  }
  const v = PX_ADLAST.v || sdShift(t, -2);
  return v > y ? y : v;
}
// The date chips: key → [label, today → [lo, hi], tip, not a chip]. EVERY RANGE ENDS YESTERDAY, the last finished day (22 Dec 2026);
// "Today" alone is the day so far. The page opens on 7 days. c7, the 7 days that are over AND have ad figures, is not a chip: the
// recommendations read it when the dates in view are too short for them.
const PX_DATES = {
  c7:     ['Last 7 complete days', t => { const e = pxAdLast(t); return [sdShift(e, -6), e]; }, '', true],
  today:  ['Today', t => [t, t]],
  yest:   ['Yesterday', t => [sdShift(t, -1), sdShift(t, -1)]],
  d7:     ['7 days', t => [sdShift(t, -7), sdShift(t, -1)]],
  d14:    ['14 days', t => [sdShift(t, -14), sdShift(t, -1)]],
  d30:    ['30 days', t => [sdShift(t, -30), sdShift(t, -1)]],
  // WHOLE Sunday–Saturday weeks (12 Nov). Amazon's sessions come one report per brand per such week, so these
  // are the ranges where Sessions and Unit session % fill in — every other chip shows "—" there.
  lwk:    ['Last week', t => [sdShift(wKeyOfDate(t), -7), sdShift(wKeyOfDate(t), -1)]],
  w4:     ['Last 4 weeks', t => [sdShift(wKeyOfDate(t), -28), sdShift(wKeyOfDate(t), -1)]],
  w13:    ['13 weeks', t => [sdShift(wKeyOfDate(t), -91), sdShift(wKeyOfDate(t), -1)], '13 whole Sunday–Saturday weeks, up to last Saturday'],
  month:  ['This month', t => [t.slice(0, 8) + '01', sdShift(t, -1)], 'The 1st to yesterday, compared with the same dates last month'],
  lmonth: ['Last month', t => {
    const e = sdShift(t.slice(0, 8) + '01', -1);
    return [e.slice(0, 8) + '01', e];
  }],
};
// On the 1st no day of this month is over yet: its chip waits, and a page left on it shows 7 days (columns: last month).
const pxMon1 = () => pxToday().slice(8) === '01';
function pxDatesFit() {
  if (!pxMon1()) return;
  if (PX.dkey === 'month') PX.dkey = 'd7';
  if (PX.pc.preset === 'month') PX.pc = Object.assign({}, PX.pc, { preset: 'lmonth' });
}
// The [lo, hi] of the chosen date chip, or the custom dates.
function pxRange() {
  return PX.dkey === 'custom' ? [PX.lo, PX.hi] : (PX_DATES[PX.dkey] || PX_DATES.d7)[1](pxToday());
}

// Column set-ups. A month splits into weeks of that month (1–7, 8–14 …); the rest are N × X days. 'sat' = the
// columns are whole Sunday–Saturday weeks ending last Saturday — the old tab's week grid, with sessions in it.
// (12 Nov: "Last 3 months" as 3 × 30 days is gone: before the per-day window only whole weeks can be answered, so
// two of its three columns always said "no data". 13 and 26 weeks replace it.)
const PX_COLP = [
  ['d7x1', 'Last 7 days, day by day', 7, 1],
  ['month', 'This month'],
  ['lmonth', 'Last month'],
  ['w13', 'Last 13 weeks', 13, 7, 'sat'],
  ['w26', 'Last 26 weeks', 26, 7, 'sat']];
// The default last day of a column set-up: last Saturday for the week presets, else yesterday.
function pxDefEnd(pc) {
  const p = PX_COLP.find(x => x[0] === pc.preset), t = pxToday();
  return p && p[4] === 'sat' ? sdShift(wKeyOfDate(t), -1) : sdShift(t, -1);
}
// The [lo, hi] of each column for a column set-up: the weeks of a month, or n columns of len days ending on end.
function pxCols(pc) {
  const t = pxToday();
  if (pc.preset === 'month' || pc.preset === 'lmonth') {
    const [lo, hi] = PX_DATES[pc.preset][1](t), out = [];
    for (let a = lo; a <= hi; a = sdShift(a, 7)) {
      const b = sdShift(a, 6);
      out.push([a, b < hi ? b : hi]);
    }
    return out;
  }
  const end = pc.end || pxDefEnd(pc), out = [];
  for (let k = pc.n - 1; k >= 0; k--) {
    const hi = sdShift(end, -k * pc.len);
    out.push([sdShift(hi, -(pc.len - 1)), hi]);
  }
  return out;
}
// Words for a column set-up: "This month · week by week", "Last 13 weeks · Sun–Sat" or "4 columns × 7 days".
function pxColsDesc(pc) {
  const p = PX_COLP.find(x => x[0] === pc.preset);
  if (pc.preset === 'month' || pc.preset === 'lmonth') return p[1] + ' · week by week';
  if (p && p[4] === 'sat') return p[1] + ' · Sun–Sat';
  return pc.n + ' columns × ' + pc.len + (pc.len === 1 ? ' day' : ' days');
}

/* ---------- which store answers a range ---------- */
let PX_SALEWK = null;                          // 'brand|week' → that brand has sales figures for that week
// The set of 'brand|week' with sales figures in WEEKLY, built once per render.
function pxSaleWeeks() {
  if (PX_SALEWK) return PX_SALEWK;
  PX_SALEWK = new Set();
  Object.values(WEEKLY.rows).forEach(r => Object.entries(r.weeks || {}).forEach(([w, c]) => {
    if (c && (c.rev || c.u) && r.brand) PX_SALEWK.add(r.brand + '|' + w);
  }));
  return PX_SALEWK;
}
// The oldest week that EVERY brand in view has sales figures for ('' when none).
const pxOldestSaleWeek = () => {
  const bs = PX.brand === 'ALL' ? adBrands() : [PX.brand];
  // the oldest week EVERY brand in view has, since a range needs them all
  return bs.map(b => [...pxSaleWeeks()].filter(k => k.startsWith(b + '|')).map(k => k.slice(b.length + 1)).sort()[0] || '')
    .sort().reverse()[0] || '';
};
// The plan for a date range: { src: 'day' | 'week' | 'none', keys, lo, hi, id } — which store answers it, and with which keys.
function pxPlan(lo, hi) {
  if (!lo || !hi || lo > hi) return { src: 'none', lo, hi, id: 'x' };
  if (WDAY.from && lo >= WDAY.from) return { src: 'day', keys: wDaysBetween(lo, hi), lo, hi, id: 'd' + lo + hi };
  const after = sdShift(hi, 1);
  if (wKeyOfDate(lo) === lo && wKeyOfDate(after) === after) {
    const keys = [];
    for (let w = lo; w <= hi; w = sdShift(w, 7)) keys.push(w);
    // Only weeks that have SALES figures, for every brand in view: an older week can still hold a stray cell
    // from an earlier pull (sessions, ads) with no sales in it, which added up to Units "0" beside real orders
    // (2 Nov, April). Judged by the figures, not by "26 weeks from today": the stored weeks reach back past that.
    const have = pxSaleWeeks(), bs = PX.brand === 'ALL' ? adBrands() : [PX.brand];
    if (keys.some(k => bs.some(b => !have.has(b + '|' + k))))
      return { src: 'none', why: 'old', lo, hi, id: 'o' + lo + hi };
    return { src: 'week', keys, lo, hi, id: 'w' + lo + hi };
  }
  return { src: 'none', lo, hi, id: 'n' + lo + hi };
}
// The plan a plan is compared with: the same number of days just before; one day with the same weekday last week, as on the Overview (a
// Sunday against a Saturday says more about the weekend than about the ads); "This month" (p.mon) with the same days of last month.
const pxPrevPlan = p => {
  if (p.mon) return pxPlan(tMonthsBack(p.lo, 1), tMonthsBack(p.hi, 1));
  const L = pxLen(p.lo, p.hi);
  return L === 1 ? pxPlan(sdShift(p.lo, -7), sdShift(p.hi, -7)) : pxPlan(sdShift(p.lo, -L), sdShift(p.lo, -1));
};
/* THE SAME NUMBER OF DAYS ON BOTH SIDES, FOR THE ADS TOO (22 Dec 2026). When the ad report stops before the dates do (adTo), the
 * ad figures of 6 days stood beside those of 7 days before: spend looked 15% down with nothing changed. The figures before are
 * then the ad figures of as many days (f(plan) → totals: pxStats or pxTotStats); sales and orders keep the whole range. */
const PX_ADF = ['spend', 'adSales', 'adO', 'adU', 'cl', 'cr', 'acos', 'tacos', 'roas', 'cpc', 'os', 'op', 'ou'];
function pxPrevOf(f, p, pp, adTo) {
  const q = f(pp);
  if (!adTo || adTo >= p.hi) return q;
  const ap = adTo < p.lo ? null : pxPlan(pp.lo, sdShift(pp.lo, pxLen(p.lo, adTo) - 1));
  const a = ap && ap.src !== 'none' ? f(ap) : null;
  PX_ADF.forEach(k => { q[k] = a && a.has ? a[k] : null; });
  return q;
}

/* ---------- orders and ad units: figures the old tab never carried ----------
 * Written by the SECOND worker (V2Nightly.gs) into its own caches, so the main nightly and every old page
 * are untouched: orders per ASIN at [2] of 'v2_weekly' / 'v2_dailyAsin', ad units at [5] of 'v2_adsAsin' /
 * 'v2_adsAsinDay'. The account's UNIQUE orders come from [2] of the main 'daily' cache, as before.
 * A cache that is missing or lacks the position stores nothing, and the page shows "—", never 0. */
// wk / day: asin → key → [orders, ad units]; acct: brand → day → unique orders; own: brand → day → [sales, units, unique orders]; miss: ad windows Amazon did not
// deliver; cov: the first date each figure exists for; run: when this was last read.
let PXN = { wk: {}, day: {}, acct: {}, own: {}, miss: [], cov: { oWk: '', oDay: '', ad: '' }, oAt: '', run: 0 };
// Read the second worker's caches (and the main daily cache) into PXN, all at the same time.
async function pxExtra() {
  const brands = adBrands(), wk = {}, day = {}, acct = {}, own = {}, miss = [], bad = [];
  let oAt = '';                                // when the second worker read the order items (v2_dailyAsin's stamp)
  // --- helpers ---
  const put = (store, a, key, i, v) => {
    if (v == null) return;
    const r = store[a] || (store[a] = {}), c = r[key] || (r[key] = [null, null]);
    c[i] = v;
  };
  const read = async (name, fn) => {
    try {
      const r = await baCall({ cache: name });
      fn(r.data || {});
    } catch (e) { const why = adsKit(() => pkUnreadWhy(e)); if (why) bad.push({ what: /^v2_ads/.test(name) ? 'the units sold by ads' : 'the orders', why }); /* that piece shows "—" */ }
  };
  const each = (src, fn) => brands.forEach(b => Object.entries(src[b] || {}).forEach(([a, byK]) =>
    Object.entries(byK || {}).forEach(([k, v]) => fn(a, k, v || [], b))));
  // A window Amazon would not deliver (`missing`, per brand) gives that brand NO ad units on those dates —
  // a week touching it included — so the page shows "—" there rather than a total that is quietly short.
  const gap = (d, b, lo, hi) => (d.missing || []).some(m => m.brand === b && lo <= m.end && hi >= m.start);
  const wkEnd = k => new Date(Date.parse(k + 'T00:00:00Z') + 6 * 86400000).toISOString().slice(0, 10);
  // COVERAGE: the first date each figure exists for. A range starting earlier would add up only the part
  // inside, so it gets no figure at all ("—"): orders begin at the oldest week / day the worker keeps, ad units
  // at the ~93 days Amazon keeps (counted from the day the ad cache was written).
  const cov = { oWk: '', oDay: '', ad: '' };
  const minKey = src => {
    let m = '';
    brands.forEach(b => Object.values(src[b] || {}).forEach(byK => Object.keys(byK || {}).forEach(k => {
      if (!m || k < m) m = k;
    })));
    return m;
  };
  // --- load data: the five caches at once ---
  await Promise.all([
    // [2]: the units of the SAME snapshot as the order items (v[0]) — see "one snapshot" at pxOrderPair.
    read('v2_weekly', d => {
      cov.oWk = minKey(d.rows || {});
      each(d.rows || {}, (a, k, v) => { put(wk, a, k, 0, v[2]); put(wk, a, k, 2, v[0]); });
    }),
    read('v2_dailyAsin', d => {
      cov.oDay = d.from || minKey(d.d || {});
      oAt = d.at || '';
      each(d.d || {}, (a, k, v) => { put(day, a, k, 0, v[2]); put(day, a, k, 2, v[0]); });
    }),
    read('v2_adsAsin', d => {
      const at = String(d.at || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(at)) cov.ad = sdShift(at, -92);
      miss.push(...(d.missing || []));
      each(d.d || {}, (a, k, v, b) => { if (!gap(d, b, k, wkEnd(k))) put(wk, a, k, 1, v[5]); });
    }),
    read('v2_adsAsinDay', d => {
      miss.push(...(d.missing || []));
      each(d.d || {}, (a, k, v, b) => { if (!gap(d, b, k, k)) put(day, a, k, 1, v[5]); });
    }),
    read('daily', d => brands.forEach(b => {
      const o = acct[b] = {};
      own[b] = (d.d || {})[b] || {};
      Object.entries((d.d || {})[b] || {}).forEach(([k, v]) => { if (v && v[2] != null) o[k] = v[2]; });
    })),
  ]);
  PXN = { wk, day, acct, own, miss, cov, oAt, run: Date.now(), bad };
}
/* The account's UNIQUE orders over a plan — never ASIN orders added up (an order holding two sizes is
 * one order). Only for whole brands: a searched list has no unique count to give, so "—". */
// The account's unique orders over a plan for the brands in view, or null when any day is missing.
function pxAcctOrders(p) {
  if (!p || p.src === 'none' || pxPart()) return null;
  const bs = PX.brand === 'ALL' ? adBrands() : [PX.brand];
  let n = 0;
  // EVERY day of the range for every brand, or no figure: a day the nightly has not written yet (or one
  // before its window) would otherwise be silently left out. Today is the exception — it is still running,
  // and whatever the nightly has for it is all there is.
  const today = pxToday();
  let any = false;
  for (const d of wDaysBetween(p.lo, p.hi)) {
    for (const b of bs) {
      const v = (PXN.acct[b] || {})[d];
      if (v == null) {
        if (d >= today) continue;
        return null;
      }
      n += v;
      any = true;
    }
  }
  return any ? n : null;                       // nothing written yet (today, first thing) is "—", not 0
}

// pxSumAsin's results for this render ('asin|plan id' → totals), and the fields that simply add up.
let PX_MEMO = new Map();
const PX_ADD = ['o', 'adO', 'adU', 'cl', 'se'];
/* Sessions come from Amazon's Sales & Traffic report: ONE report per brand per whole Sunday–Saturday week —
 * there is no per-day figure. So a range has sessions only when it is made of whole weeks, and only when the
 * brand's report for EVERY one of those weeks has arrived; otherwise "—", never a part-total.
 * Within a week whose report did arrive, a size with no row in it simply had no sessions recorded and counts
 * 0 (2 Nov: treating that as "unknown" blanked 528 of 713 parents, a 374-size parent being bound to have one). */
// Is a plan made of whole Sunday–Saturday weeks?
// Worked out once per plan and kept on it: pxSessions asks it for every ASIN.
const pxWholeWeeks = p => (p._ww != null ? p._ww : (p._ww = p.src !== 'none' && wKeyOfDate(p.lo) === p.lo
  && wKeyOfDate(sdShift(p.hi, 1)) === sdShift(p.hi, 1)));
let PX_SESS = null;                            // 'brand|week' → the brand's traffic report for that week is in
// The set of 'brand|week' whose traffic report (sessions) is in WEEKLY, built once per render.
function pxSessWeeks() {
  if (PX_SESS) return PX_SESS;
  PX_SESS = new Set();
  Object.values(WEEKLY.rows).forEach(r => Object.entries(r.weeks || {}).forEach(([w, c]) => {
    if (c && c.sessions != null && r.brand) PX_SESS.add(r.brand + '|' + w);
  }));
  return PX_SESS;
}
// One ASIN's sessions over a whole-weeks plan, or null when any week's report for its brand is not in.
function pxSessions(a, p) {
  if (!pxWholeWeeks(p)) return null;
  const r = WEEKLY.rows[a] || {}, b = r.brand || (pxLookup()[a] || {}).brand,
    wks = r.weeks || {}, have = pxSessWeeks();
  let n = 0;
  for (let w = p.lo; w <= p.hi; w = sdShift(w, 7)) {
    if (!have.has(b + '|' + w)) return null;                 // that brand's report for that week is not in
    n += (wks[w] && wks[w].sessions) || 0;
  }
  return n;
}
// One ASIN's totals over a plan — units, sales, ad spend, ad sales, orders, ad orders, ad units, clicks,
// sessions — from the store the plan names, memoised for the render.
/* ---------- how far the ad report reaches ----------
 * The nightly brings sales up to yesterday but the ad report a day behind (13 Nov: sales to 12 Nov, ads to 11 Nov).
 * Adding ad spend over the days it exists and sales over every day made TACoS, organic sales and organic share wrong
 * for any dates ending yesterday — so those three are worked out over the days the ad report covers ONLY, and the
 * page says "ads to …". PX_ADEND: brand → the last day any of its ASINs has an ad figure ('' = none); worked out once
 * per render from the per-day store. */
let PX_ADEND = null;
function pxAdEnd(b) {
  if (!PX_ADEND) {
    PX_ADEND = {};
    const look = pxLookup();
    Object.keys(WDAY.rows).forEach(a => {
      const br = (WEEKLY.rows[a] && WEEKLY.rows[a].brand) || (look[a] && look[a].brand) || '';
      const days = WDAY.rows[a].days || {};
      Object.keys(days).forEach(d => {
        const c = days[d];
        if (c && (c.spend != null || c.adSales != null) && d > (PX_ADEND[br] || '')) PX_ADEND[br] = d;
      });
    });
  }
  return PX_ADEND[b] || '';
}
// The last day with ad figures for every brand in view (the earliest of them), or '' when there is no per-day store.
function pxAdEndView() {
  const bs = PX.brand === 'ALL' ? adBrands() : [PX.brand];
  const ends = bs.map(pxAdEnd).filter(Boolean);
  return ends.length ? ends.sort()[0] : '';
}
function pxSumAsin(a, p) {
  const k = a + '|' + p.id;
  if (PX_MEMO.has(k)) return PX_MEMO.get(k);
  const o = { u: 0, rev: 0, spend: null, adSales: null, o: null, oU: null, adO: null, adU: null, cl: null, se: null,
    has: false, revA: 0, uA: 0, adTo: '' };
  if (p.src !== 'none') {
    // --- add the days or weeks up ---
    const store = p.src === 'day' ? (WDAY.rows[a] || {}).days : (WEEKLY.rows[a] || {}).weeks;
    const xs = (p.src === 'day' ? PXN.day : PXN.wk)[a] || {};
    // The days the ad report covers for this ASIN's brand: sales on them (revA, uA) are what the ad ratios use.
    const br = (WEEKLY.rows[a] || {}).brand || (pxLookup()[a] || {}).brand;
    const end = pxAdEnd(br);
    const covered = key => !end || (p.src === 'day' ? key <= end : sdShift(key, 6) <= end);
    if (end && p.hi > end) o.adTo = end;
    if (store) p.keys.forEach(key => {
      const c = store[key];
      if (!c) return;
      o.has = true;
      o.u += c.u || 0;
      o.rev += c.rev || 0;
      if (covered(key)) {
        o.revA += c.rev || 0;
        o.uA += c.u || 0;
      }
      if (c.spend != null) o.spend = (o.spend || 0) + c.spend;
      if (c.adSales != null) o.adSales = (o.adSales || 0) + c.adSales;
      if (c.adOrders != null) o.adO = (o.adO || 0) + c.adOrders;
      if (c.clicks != null) o.cl = (o.cl || 0) + c.clicks;
      const x = xs[key];
      if (x && x[0] != null) o.o = (o.o || 0) + x[0];
      if (x && x[2] != null) o.oU = (o.oU || 0) + x[2];   // the order items' own units (the same snapshot)
      if (x && x[1] != null) o.adU = (o.adU || 0) + x[1];
    });
    // --- blank what cannot be a whole figure ---
    // Any part of these dates inside a window Amazon did not deliver for this ASIN's brand: the total
    // would be short, so there is no ad-units figure for the range at all — and the flag carries that to
    // every total this ASIN is part of (a parent, "Both" brands), which would otherwise add up the rest.
    const b = (WEEKLY.rows[a] || {}).brand || (pxLookup()[a] || {}).brand;
    if (PXN.miss.some(m => m.brand === b && p.lo <= m.end && p.hi >= m.start)) {
      o.adU = null;
      o.adGap = true;
    }
    // Dates before the new figures begin: no part-totals (see `cov` in pxExtra).
    const oStart = p.src === 'day' ? PXN.cov.oDay : PXN.cov.oWk;
    if (!oStart || p.lo < oStart) o.o = o.oU = null;
    if (!PXN.cov.ad || p.lo < PXN.cov.ad) {
      o.adU = null;
      o.adGap = true;
    }
    o.se = pxSessions(a, p);
  }
  PX_MEMO.set(k, o);
  return o;
}
// Summed field by field, ratios worked out afterwards from the totals — never an average of ratios.
// Add the ratios to a totals object: conversion rate, organic sales / units / share, ACoS, TACoS.
function pxDerive(o) {
  if (!o.has) {
    return Object.assign(o, { os: null, op: null, acos: null, tacos: null, ou: null, cr: null, roas: null, cpc: null,
      usp: null });
  }
  // AD CVR: ad orders ÷ clicks — the share of ad clicks that became an order. The Ad Console's "CVR" is this
  // same sum. The OLD PPC tab's "CVR" is a different one, units ÷ sessions, which is `usp` below; the two were
  // both called conversion rate and read 4.0% against 2.5% for the same fortnight (12 Nov).
  o.cr = o.cl == null || !o.cl || o.adO == null ? null : o.adO / o.cl * 100;
  // Unit session % — Seller Central's name for units ÷ sessions; only where sessions are known (whole weeks).
  o.usp = o.se == null || !o.se ? null : o.u / o.se * 100;
  // ROAS and CPC, as the Ad Console works them out: ad sales ÷ spend, spend ÷ clicks.
  o.roas = o.spend == null || !o.spend || o.adSales == null ? null : o.adSales / o.spend;
  o.cpc = o.spend == null || o.cl == null || !o.cl ? null : o.spend / o.cl;
  // Organic and TACoS set ad figures against sales over the SAME days: the days the ad report covers (revA / uA,
  // pxAdEnd). Where every day is covered they are simply the sales and units.
  const rA = o.revA != null ? o.revA : o.rev, uA = o.uA != null ? o.uA : o.u;
  o.os = o.adSales == null ? null : Math.max(0, rA - o.adSales);
  o.ou = o.adU == null ? null : Math.max(0, uA - o.adU);
  o.op = o.os == null || !rA ? null : o.os / rA * 100;
  o.acos = o.spend == null || !o.adSales ? null : o.spend / o.adSales * 100;
  o.tacos = o.spend == null || !rA ? null : o.spend / rA * 100;
  return o;
}
// The totals of a list of ASINs over a plan, with the ratios, and (withPrev) the change in sales against the
// same number of days before.
function pxStats(asins, p, withPrev) {
  const o = { u: 0, rev: 0, spend: null, adSales: null, o: null, oU: null, adO: null, adU: null, cl: null, se: null,
    has: false, revA: 0, uA: 0, adTo: '' };
  let seGap = false, adGap = false;
  // --- add the ASINs up ---
  asins.forEach(a => {
    const s = pxSumAsin(a, p);
    // Sessions and the gap flags count even for a size with no sales in the range: it can still have had
    // visitors (and its brand's missing ad report still makes the total short).
    if (s.se != null) o.se = (o.se || 0) + s.se;
    else if (pxWholeWeeks(p)) seGap = true;
    if (s.adGap) adGap = true;
    if (s.adTo && (!o.adTo || s.adTo < o.adTo)) o.adTo = s.adTo;
    if (!s.has) return;
    o.has = true;
    o.u += s.u;
    o.rev += s.rev;
    o.revA += s.revA;
    o.uA += s.uA;
    if (s.spend != null) o.spend = (o.spend || 0) + s.spend;
    if (s.adSales != null) o.adSales = (o.adSales || 0) + s.adSales;
    PX_ADD.forEach(k => { if (k !== 'se' && s[k] != null) o[k] = (o[k] || 0) + s[k]; });
    if (s.oU != null) o.oU = (o.oU || 0) + s.oU;
  });
  if (seGap) o.se = null;                      // one brand's weekly report missing: no part-total
  if (adGap) o.adU = null;                     // one brand's ad report missing, or dates before ~93 days
  pxDerive(o);
  // --- vs prev ---
  // "vs prev" only for finished periods: today or this month so far, set beside a whole period before
  // them, reads as a collapse (and fills the "Falling" chip) when nothing has fallen.
  if (withPrev) {
    const q = p.hi >= pxToday() ? null : pxPrevOf(pl => pxStats(asins, pl, false), p, pxPrevPlan(p), o.adTo);
    o.vp = q && o.has && q.has && q.rev ? (o.rev - q.rev) / q.rev * 100 : null;
    pxChgFill(o, q);
  }
  return o;
}
// The other change columns of a totals object o against q, its same number of days just before (null: nothing to compare —
// a period still running, or no figures before): o.pv = q's figures, and vpO / vpSp / vpCr / vpAc as numbers (per cent, or
// points for a ratio) for sorting and the downloads. 'vp' is worked out by its own line above, as it always was.
function pxChgFill(o, q) {
  o.pv = q && q.has && o.has ? q : null;
  Object.entries(PX_CHG).forEach(([k, [f, kind]]) => {
    if (k === 'vp') return;
    const a = o.pv ? o[f] : null, b = o.pv ? q[f] : null;
    o[k] = a == null || b == null ? null : kind === 'pt' ? a - b : b ? (a - b) / b * 100 : null;
  });
  return o;
}

/* SHARE OF AD SPEND (22 Dec 2026, Palak ma'am: "show % of ad spend"): a product's SP ad spend ÷ all SP ad spend of the brand(s) in
 * view over the same dates, from the products' own ad report on both sides, so the rows add up to 100%. The whole is every product
 * (pxCtx: ctx.adAll), not the searched ones: a search does not change a product's share, and the All products row then says how much
 * of the ad spend the products found take. */
const pxShare = (spend, all) => (spend == null || !all ? null : spend / all * 100);
// The totals of one row (a product, or a size) for the dates in view, with its share.
function pxRowStats(asins, ctx) {
  const o = pxStats(asins, ctx.span, true);
  o.sh = pxShare(o.spend, ctx.adAll);
  return o;
}

/* ---------- Seller Central's own totals for whole brands (16 Nov 2026) ----------
 * The rows above add up the Orders workbooks per ASIN (v2_dailyAsin / WDAY), and a workbook saved before Amazon had
 * finished a day stays short (5 Oct, Ridhi: $16,827 / 428 units against Seller Central's $16,944.03 / 432). The Sales
 * Dashboard and the Ad Console already lay Seller Central's Business Report by date (matchBiz — T_MATCH, tMatchEnsure,
 * tMatchBizDays in ads/account-trends.js) over their days. This does the same for every WHOLE-BRAND figure here — the
 * All row, the six boxes and "vs prev": Sales, Units, Order items (Total Order Items, as Seller Central counts), and
 * Sessions when every day of the range is published.
 * DAY BY DAY AND BRAND BY BRAND (2 Jan 2027), exactly as the other two screens (tAmzDays): a day the Business Report does not
 * hold yet comes from Amazon's Sales API, else from the account's own day in the sheets. Before, the products' sheets filled the
 * newest days (and a sheet that lacked a day made every range holding it read low), one brand's late day took the other brand's
 * report away with it, and 13 weeks lost Amazon's totals altogether while last Saturday was not published. Nothing is laid over a
 * searched list or one parent (pxPart: not a whole brand), nor over a range with an older day that nobody holds.
 * The ad figures of the same whole-brand totals take Campaign manager's Sponsored Products days (matchAds, 7-day sales,
 * as the console shows them) — the products' own ad report (AdsApi.gs) asks Amazon for 30-day sales, which read
 * 7–15% higher (5 Oct, Ridhi: $14,454 against the console's $13,404.08).
 * The product rows still add up the workbooks and the 30-day ad report; pxAmzGapTxt says so behind the table's (i). */
// Is the list narrowed by the search or to one parent? Then its totals are not a whole brand's.
const pxPart = () => !!(PX.q.trim() || PX.par);
/* The whole brands' days from lo to hi, added up, or null when nothing of Amazon's is here, or when an older day is nowhere:
 *   s     [sales, units, order items, sessions, page views]; the last three are the Business Report's days only
 *   cut   the last day in a row the Business Report has for every brand in view ('' when not even the first)
 *   late  [brand, day, orders, units, sheet] of each day taken from elsewhere: the Sales API, or (sheet) the account's day in the sheets
 *   miss  [brand, day] of each newest day nobody has a figure for: the sum is short by it */
function pxAmzDays(lo, hi) {
  if (typeof T_MATCH === 'undefined' || !(T_MATCH.biz || tLiveAt())) return null;
  const bs = PX.brand === 'ALL' ? adBrands() : [PX.brand];
  const maps = bs.map(b => [b, tMatchBizDays(b), tAmzDays(b, (PXN.own || {})[b]), tLiveSales(b).d]), fresh = sdShift(pxToday(), -3);
  const out = { s: [0, 0, 0, 0, 0], cut: '', late: [], miss: [] };
  for (const d of wDaysBetween(lo, hi)) {
    for (const [b, biz, any, live] of maps) {
      const v = any[d];
      if (biz[d]) for (let i = 0; i < 5; i++) out.s[i] += Number(biz[d][i]) || 0;
      else if (v) {
        out.s[0] += Number(v[0]) || 0;
        out.s[1] += Number(v[1]) || 0;
        out.late.push([b, d, Number(v[2]) || 0, Number(v[1]) || 0, !live[d] || live[d][1] !== v[1]]);
      } else if (d < fresh) return null;       // a hole in the older days: not "not published yet" — no overlay
      else out.miss.push([b, d]);
    }
    if (!out.late.length && !out.miss.length) out.cut = d;
  }
  return out;
}
// The order items of the days the Business Report does not hold, and the units of the same counts: the products' own order items where they
// have that brand's day, else its orders. [order items, units]
function pxLateItems(asins, late) {
  const look = pxLookup(), own = {}, t = [0, 0];
  late.forEach(([b, d, orders, units]) => {
    if (!own[b]) own[b] = asins.filter(a => ((WEEKLY.rows[a] || {}).brand || (look[a] || {}).brand) === b);
    const x = late.length <= 14 ? pxStats(own[b], pxPlan(d, d)) : {};
    const has = !!x.o && x.oU != null;
    t[0] += has ? x.o : orders;
    t[1] += has ? x.oU : units;
  });
  return t;
}
// Lay Amazon's own totals over a whole-brand totals object `o` (from pxStats, with o.o already the account's orders)
// for plan p, then work the ratios out again. Returns o.amz ({ cut, dRev, dU, late, miss }, cut and late empty when only the ads
// were laid over) or null when nothing was.
//  - Sales and units: every day's own total (pxAmzDays). Order items: Seller Central's over its days, pxLateItems' after them.
//    Sessions: Seller Central's, when it has every day.
//  - Campaign manager (matchAds, Sponsored Products — the ads this page counts — on 7-day sales as the console shows
//    them): spend, ad sales, ad orders and clicks over the days the ad report covers here (to o.adTo), and only when
//    every one of those days is in for every brand in view. Ad units stay the products' own (Amazon's campaign report
//    has none).
function pxAmzOver(o, asins, p) {
  if (!o || !p || p.src === 'none' || pxPart()) return null;
  const amz = pxAmzDays(p.lo, p.hi);
  // a day the products' sheets do not have at all still has its total (the rows below then show none of it)
  if (!o.has && !(amz && amz.s[1])) return null;
  o.has = true;
  let did = false;
  if (amz) {
    const dRev = amz.s[0] - o.rev, dU = amz.s[1] - o.u;
    o.rev = amz.s[0];
    o.u = amz.s[1];
    // The ad ratios set ad figures against sales over the days the ad report covers (revA / uA, see pxDerive).
    const A = o.adTo && o.adTo < p.hi ? o.adTo >= p.lo && pxAmzDays(p.lo, o.adTo) : amz;
    if (A) { o.revA = A.s[0]; o.uA = A.s[1]; }
    const more = amz.late.length ? pxLateItems(asins, amz.late) : [0, 0];
    o.o = amz.s[2] + more[0];
    o.oU = amz.s[1] - amz.late.reduce((t, x) => t + x[3], 0) + more[1];
    // Sessions (and page views): Seller Central's daily Sessions - Total, only when every day is published.
    if (amz.cut === p.hi) {
      o.se = amz.s[3];
      o.pv = amz.s[4];
      o.seAmz = true;
    }
    o.amz = { cut: amz.cut, dRev, dU, late: amz.late, miss: amz.miss };
    did = true;
  }
  // Campaign manager's figures go in whether or not the products' own ad report has come in (17 Nov 2026: when it had
  // not, the All row showed "—" beside an Ad Console full of figures). Their days run to the last one every brand in
  // view has in matchAds; ratios set them against the sales of those same days, Amazon's own where published.
  const aEnd = pxTypeEnd(), hiAd = aEnd && aEnd < p.hi ? aEnd : p.hi;
  const ad = aEnd && hiAd >= p.lo ? pxAmzAds(p.lo, hiAd) : null;
  if (ad) {
    o.adOwnMissing = o.spend == null;              // the product rows have no ad figures for these dates
    o.cl = ad[1];
    o.spend = ad[2];
    o.adSales = ad[3];
    o.adO = ad[4];
    o.adAmz = true;
    o.adTo = hiAd < p.hi ? hiAd : '';
    if (hiAd < p.hi) {
      const a3 = pxAmzDays(p.lo, hiAd), sub = a3 ? { rev: a3.s[0], u: a3.s[1] } : pxStats(asins, pxPlan(p.lo, hiAd));
      o.revA = sub.rev;
      o.uA = sub.u;
    } else {
      o.revA = o.rev;
      o.uA = o.u;
    }
    // All three types over the same days — the Ad Console's figure — for the table's (i) and the Organic share box's.
    const ts = pxTypeSums(p.lo, hiAd);
    if (ts) o.allTypes = [0, 1, 2, 3, 4].map(i => ts.sp[i] + ts.sb[i] + ts.sd[i]);
    if (!o.amz) o.amz = { cut: '', dRev: 0, dU: 0, late: [], miss: [] };
    did = true;
  }
  if (!did) return null;
  pxDerive(o);
  return o.amz;
}
// Campaign manager's Sponsored Products figures for the brands in view over lo..hi — [impressions, clicks, cost,
// sales7d, purchases7d] added up — or null unless every day is in for every brand.
function pxAmzAds(lo, hi) {
  if (typeof T_MATCH === 'undefined' || !T_MATCH.ads || !T_MATCH.ads.d || !lo || !hi || lo > hi) return null;
  const bs = PX.brand === 'ALL' ? adBrands() : [PX.brand], s = [0, 0, 0, 0, 0];
  for (const d of wDaysBetween(lo, hi)) {
    for (const b of bs) {
      const k = (T_MATCH.ads.d[b] || {})[d];
      if (!k || !k.sp) return null;
      for (let i = 0; i < 5; i++) s[i] += Number(k.sp[i]) || 0;
    }
  }
  return s;
}
// A whole-brand totals object for a plan — the products added up, then Amazon's own totals laid over (pxAmzOver).
// Its order count is ORDER ITEMS either way (the products' own, or Seller Central's), never unique orders: the label
// says "Order items" (16 Nov 2026; until then the All row counted unique orders under "Total orders").
function pxTotStats(asins, p) {
  const o = pxStats(asins, p);
  pxAmzOver(o, asins, p);
  return o;
}
// Some brand-days in words, "Ridhi 29 Dec to 31 Dec, Cotton Print Club 31 Dec": each brand's first and last day.
const pxDaysOf = xs => [...new Set(xs.map(x => x[0]))].map(b => {
  const ds = xs.filter(x => x[0] === b).map(x => x[1]).sort(), z = ds[ds.length - 1];
  return `${BRAND_NAME[b] || b} ${pxDM(ds[0])}${z === ds[0] ? '' : ' to ' + pxDM(z)}`;
}).join(', ');
// Behind the table's (i) (a row of its own under the All row until 22 Dec 2026): which of that row's figures are Amazon's own, and
// how far the product rows are from them.
function pxAmzGapTxt(tot) {
  const g = tot && tot.amz;
  if (!g) return '';
  const parts = [];
  if (g.cut || g.late.length) {
    const more = g.dRev >= 0 ? 'more' : 'less', u = Math.round(Math.abs(g.dU)), sheet = g.late.filter(x => x[4]), live = g.late.filter(x => !x[4]);
    parts.push('Sales and units are added up day by day, for each brand: '
      + ['Seller Central’s own (Business Reports)' + (g.cut ? `, to ${pxEsc(pxDM(g.cut))} at least` : ''), live.length ? `Amazon’s live sales for the days the report does not have yet (${pxEsc(pxDaysOf(live))})` : '',
        sheet.length ? `the order sheets where Amazon’s figure is not here (${pxEsc(pxDaysOf(sheet))})` : ''].filter(Boolean).join('; ') + '.'
      + (Math.abs(g.dRev) >= 1 || g.dU ? ` That is <b>${pxMoney(Math.abs(g.dRev))}</b> and <b>${u.toLocaleString('en-US')}</b> unit${u === 1 ? '' : 's'} ${more}`
        + ' than the products below add up to: orders Amazon counts that the Orders workbooks do not have yet.' : ''));
  }
  if (g.miss.length) parts.push(`<b>No sales figure yet for ${pxEsc(pxDaysOf(g.miss))}</b>: the total is short by ${g.miss.length === 1 ? 'that day' : 'those days'}.`);
  if (tot.adAmz) {
    const at = tot.allTypes;
    parts.push('SP ad spend, ad sales and ad orders are Campaign manager’s (Sponsored Products, 7-day sales, as the console'
      + ' shows them)' + (tot.adTo ? `, to ${pxEsc(pxDM(tot.adTo))}` : '') + '; '
      + (tot.adOwnMissing ? 'the products’ own ad figures for these dates have not come in yet, so the rows below show none.'
        : 'the products below count ad sales over 30 days, so theirs add up to more.')
      + (at ? ` All ad types together — the Ad Console’s figure — spend <b>${pxMoney(at[2])}</b>, ad sales <b>${pxMoney(at[3])}</b>,`
        + ` ${pxN(at[4])} ad orders (Ads by campaign type, below).` : ''));
  }
  return parts.map(x => `<p>${x}</p>`).join('');
}

/* ---------- ads by campaign type: Sponsored Products, Brands and Display apart (16 Nov 2026) ----------
 * The page's ad columns are Sponsored Products only, and the Ad Console shows the three types added up — nowhere said
 * what each type did. This card reads the same matchAds days the Ad Console adds up (Campaign manager's campaign
 * reports, per type, per day — Pricing-API/AmazonMatch.gs) and lays the three types side by side for the dates and
 * brand(s) in view, each with its funnel (impressions → clicks → orders) and how its sales are counted:
 *   sp: [impressions, clicks, cost, sales7d, purchases7d, sales14d, purchases14d, sales30d, purchases30d, spend]
 *   sb / sd: [impressions, clicks, cost, sales*, orders*, salesAll, ordersAll, salesClicks, ordersClicks]
 *     * the console's rule: vCPM campaigns count sales from views too, CPC campaigns from clicks only.
 * Campaign reports are whole-brand: a search does not narrow this card. */
// The last day every brand in view has campaign figures for ('' when none).
function pxTypeEnd() {
  if (typeof T_MATCH === 'undefined' || !T_MATCH.ads || !T_MATCH.ads.d) return '';
  const bs = PX.brand === 'ALL' ? adBrands() : [PX.brand];
  const ends = bs.map(b => Object.keys(T_MATCH.ads.d[b] || {}).filter(d => (T_MATCH.ads.d[b][d] || {}).sp).sort().pop() || '');
  return ends.some(e => !e) ? '' : ends.sort()[0];
}
// The three types added up over lo..hi for the brands in view: { sp, sb, sd } arrays, or null when a day is missing.
function pxTypeSums(lo, hi) {
  if (!lo || !hi || lo > hi) return null;
  const bs = PX.brand === 'ALL' ? adBrands() : [PX.brand];
  const out = { sp: Array(10).fill(0), sb: Array(9).fill(0), sd: Array(9).fill(0) };
  for (const d of wDaysBetween(lo, hi)) {
    for (const b of bs) {
      const k = (T_MATCH.ads.d[b] || {})[d];
      if (!k || !k.sp) return null;                       // Sponsored Products is always there on a day that is in
      ['sp', 'sb', 'sd'].forEach(t => (k[t] || []).forEach((v, i) => { if (i < out[t].length) out[t][i] += Number(v) || 0; }));
    }
  }
  return out;
}
/* SP SALES OVER 7, 14 AND 30 DAYS AFTER THE CLICK (30 Nov audit: all three read $156,313 / 3,484). Sellora copies nothing: the
 * backend asks Amazon for sales7d, sales14d and sales30d in three columns (AmazonMatch.gs) and this card reads three slots.
 * But a later window can only hold as much or more, and on a real account 30 days reads several % above 7 — three equal
 * totals with sales in them mean the stored report holds ONE window. Then the other two are "not available", never the copy.
 * sp: [impressions, clicks, cost, sales7d, orders7d, sales14d, orders14d, sales30d, orders30d, …] added up. */
function pxSpWindows(sp) {
  const one = sp[3] > 0 && sp[5] === sp[3] && sp[7] === sp[3] && sp[6] === sp[4] && sp[8] === sp[4];
  return one ? '7-day, as the console · 14-day and 30-day <span class="px-na" title="The stored campaign report has the same figure in its 7-, 14- and 30-day columns: it holds one window only, so the other two are not shown.">not available</span>'
    : `7-day, as the console · 14-day ${pxMoney(sp[5])} / ${pxN(sp[6])} · 30-day ${pxMoney(sp[7])} / ${pxN(sp[8])}`;
}
function pxTypeCard(ctx) {
  const p = ctx.span;
  if (!p || p.src === 'none' || typeof T_MATCH === 'undefined' || !T_MATCH.ads) return '';
  const end = pxTypeEnd();
  const hi = end && end < p.hi ? end : p.hi;
  const who = PX.brand === 'ALL' ? 'Both brands' : BRAND_NAME[PX.brand] || PX.brand;
  const head = sub => `<div class="px-sech px-types-h"><b>Ads by campaign type</b><span>${sub}</span>`
    + pxI('types', 'Ads by campaign type', '<p>Amazon’s Campaign manager, one row per campaign type, for the dates and brand(s) in view — the figures Ads console → Campaign manager shows when you filter by type. <b>All types</b> is what the Ad Console page adds up.</p>'
      + '<ul><li><b>Sponsored Products</b>: sales and orders within <b>7 days</b> of the click, as the console counts them. Under it, the same clicks counted over 14 and 30 days — the product rows of this page still count 30 days, which is why they add up to more.</li>'
      + '<li><b>Sponsored Brands / Display</b>: the console counts sales from <b>clicks</b>, and for vCPM (pay-per-thousand-views) campaigns from <b>views</b> too. Under each: what came from clicks, and what came from views.</li></ul>'
      + '<p><b>Funnel</b>: impressions → clicks (CTR = clicks ÷ impressions) → orders (CVR = orders ÷ clicks). <b>TACoS</b> sets all ad spend against Seller Central’s own sales for the same days.</p>'
      + '<p>Campaign reports are whole-brand: searching the table does not narrow this card. The newest day comes with tonight’s run.</p>') + '</div>';
  const sums = pxTypeSums(p.lo, hi);
  if (!sums) {
    const why = !end ? 'no campaign figures yet' : p.lo > end ? `the ad report reaches ${pxEsc(pxDM(end))} — these dates come with tonight’s run`
      : 'not every day of these dates is in (Amazon keeps about 95 days of campaign reports)';
    return `<div class="px-card px-types">${head(pxEsc(who) + ' · ' + pxEsc(pxFmtRange(p.lo, p.hi)))}<p class="px-dim px-types-none">${why}</p></div>`;
  }
  const { sp, sb, sd } = sums;
  // [impressions, clicks, spend, sales (console), orders (console)] per row; All = the three added up.
  const row = a => a.slice(0, 5);
  const all = [0, 1, 2, 3, 4].map(i => sp[i] + sb[i] + sd[i]);
  const biz = pxAmzDays(p.lo, hi), allSales = biz && !biz.miss.length ? biz.s[0] : null;
  const pctOf = (a, b) => (b ? a / b * 100 : null);
  const views = (a, i, j) => Math.max(0, a[i] - a[j]);          // all sales/orders − those from clicks
  const tr = (cls, name, f, note) => {
    const [im, cl, sp$, s$, o] = f;
    return `<tr class="${cls}"><td class="l"><b>${name}</b>${note ? `<small>${note}</small>` : ''}</td>`
      + `<td>${pxN(im)}</td><td>${pxN(cl)}</td><td>${pxPct(pctOf(cl, im))}</td><td>${pxC2(cl ? sp$ / cl : null)}</td>`
      + `<td><b>${pxMoney(sp$)}</b></td><td>${pxPct(pctOf(sp$, all[2]))}</td>`
      + `<td><b>${pxMoney(s$)}</b></td><td>${pxN(o)}</td><td>${pxPct(pctOf(o, cl))}</td>`
      + `<td>${pxPct(pctOf(sp$, s$))}</td><td>${s$ && sp$ ? pxX(s$ / sp$) : '—'}</td></tr>`;
  };
  const spNote = pxSpWindows(sp);
  const vNote = a => `from clicks ${pxMoney(a[7])} / ${pxN(a[8])} · from views ${pxMoney(views(a, 5, 7))} / ${pxN(views(a, 6, 8))}`
    + (a[5] - a[3] >= 0.5 ? ` · views of CPC campaigns not counted: ${pxMoney(a[5] - a[3])}` : '');
  const allNote = allSales != null
    ? `TACoS ${pxPct(pctOf(all[2], allSales))} of Seller Central’s ${pxMoney(allSales)} · ad sales ${pxPct(pctOf(all[3], allSales))} of all sales`
    : 'the Ad Console page’s figure';
  const sub = `${pxEsc(who)} · ${pxEsc(pxFmtRange(p.lo, hi))}${hi < p.hi ? ` · <span class="px-adto">ads to ${pxEsc(pxDM(hi))}</span>` : ''}${PX.q.trim() ? ' · whole brand (the search does not narrow it)' : ''}`;
  return `<div class="px-card px-flush px-types">${head(sub)}<div class="px-tw"><table class="px-tbl px-ttbl"><thead><tr>`
    + '<th class="l">Campaign type</th><th>Impressions</th><th>Clicks</th><th>CTR</th><th>CPC</th><th>Spend</th><th>Share of spend</th>'
    + '<th>Ad sales</th><th>Ad orders</th><th>CVR</th><th>ACoS</th><th>ROAS</th></tr></thead><tbody>'
    + tr('px-t-sp', 'Sponsored Products', row(sp), spNote)
    + tr('px-t-sb', 'Sponsored Brands', row(sb), vNote(sb))
    + tr('px-t-sd', 'Sponsored Display', row(sd), vNote(sd))
    + tr('px-total', 'All types', all, allNote)
    + '</tbody></table></div></div>';
}

/* ---------- products: parents, children, names, SKUs, pictures ---------- */
let PX_LOOK = null;          // asin → { brand, sku } from the Listing Health snapshot
// asin → { brand, sku } over both brands' Listing Health rows, built once (reset when health reloads).
function pxLookup() {
  if (PX_LOOK) return PX_LOOK;
  PX_LOOK = {};
  ['SP', 'CPC'].forEach(b => (HEALTH[b]?.rows || []).forEach(r => {
    const a = String(r.asin || '').trim().toUpperCase();
    if (a && !PX_LOOK[a]) PX_LOOK[a] = { brand: b, sku: r.sku || '' };
  }));
  return PX_LOOK;
}
/* Pictures come from Image Manager's snapshot, which the rules open only to Image Manager and Listing
 * Errors. Anyone else gets a lettered tile — never an error, since a missing picture loses nothing. */
let PX_IMG = null;
// Load the pictures (asin → { u: url, c: colour, z: size }) from Image Manager's lists when allowed, then redraw.
async function pxImages() {
  if (PX_IMG) return;
  PX_IMG = {};
  if (!(ME.admin || ME.tabs.includes('img') || ME.tabs.includes('lerr'))) return;
  for (const b of adBrands()) {
    try {
      if (!(b in IML)) await imListLoad(b);
      (IML[b]?.items || []).forEach(x => {
        const a = String(x.asin || '').trim().toUpperCase();
        if (!a || PX_IMG[a]) return;
        PX_IMG[a] = { u: (x.live || {}).MAIN || (x.img || {}).MAIN || '', c: x.c || '', z: x.z || '' };
      });
    } catch (e) { /* no pictures for that brand — tiles instead */ }
  }
  if (TAB_NOW === 'ppcn') pxRender();
}
// The picture tile for a product: the first ASIN with a picture, else a lettered tile.
// tip: the words shown when the mouse is on it (the table: the long title, which the row no longer spells out).
function pxPic(asins, label, small, tip) {
  const hit = asins.map(a => PX_IMG && PX_IMG[a]).find(x => x && x.u);
  const cls = 'px-pic' + (small ? ' px-sm' : ''), t = String(tip || '').replace(/^~\s*/, '');
  const say = t ? ` role="img" aria-label="${pxEsc(t)}" title="${pxEsc(t)}"` : '';
  if (hit) return `<span class="${cls}"${say}><img src="${pxEsc(imThumb(hit.u))}" alt="" loading="lazy" decoding="async"></span>`;
  return `<span class="${cls} px-noimg"${say || ' aria-hidden="true"'}>${pxEsc((label || '?').replace(/^~\s*/, '').charAt(0).toUpperCase())}</span>`;
}
// "colour · size" of one ASIN from the pictures snapshot, or ''.
function pxSize(a) {
  const x = PX_IMG && PX_IMG[a];
  return x ? [x.c, x.z].filter(Boolean).join(' · ') : '';
}

/* ---------- category: Amazon's product type (22 Dec 2026, Palak ma'am: "picture, parent ASIN and category are enough") ----------
 * Amazon's own word for what a listing is (TABLECLOTH, PLACEMAT …), from the listing cache every Listing screen reads
 * (listing/listing-match.js LM: one record per SKU, its product type in `pt`). Read once the page has its own figures (pxCatFill), and
 * kept in this browser (PX_CAT_KEY), so the next visit has it from the first drawing. A product whose type is not known (yet) shows
 * its title, as before. PX_CAT: asin → product type. */
const PX_CAT_KEY = 'pxCats';
let PX_CAT = null, PX_CATM = new Map(), PX_CAT_BUSY = false;
function pxCats() {
  if (PX_CAT) return PX_CAT;
  PX_CAT = {};
  try {
    Object.entries((JSON.parse(localStorage.getItem(PX_CAT_KEY) || 'null') || {}).v || {}).forEach(([pt, as]) => String(as).split(' ').forEach(a => { PX_CAT[a] = pt; }));
  } catch (e) { /* nothing kept: read below */ }
  return PX_CAT;
}
// "TABLE_RUNNER" → "Table runner".
const pxCatName = pt => { const t = String(pt || '').replace(/_/g, ' ').trim().toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
// A row's category: the type most of its ASINs have ('' when none is known, and for the row that gathers old listings).
function pxCatOf(e) {
  if (!e || e.old) return '';
  const key = e.key + '|' + e.asins.length;
  if (PX_CATM.has(key)) return PX_CATM.get(key);
  const C = pxCats(), n = {};
  [e.key].concat(e.asins).forEach(a => { if (C[a]) n[C[a]] = (n[C[a]] || 0) + 1; });
  const v = pxCatName(Object.keys(n).sort((a, b) => n[b] - n[a])[0]);
  PX_CATM.set(key, v);
  return v;
}
/* ---------- sub-category: the product's own name (25 Dec 2026, Vishesh: "I need updated names here") ----------
 * Many families share one category ("Decorative pillow cover") while Sellora has a name of its own for them. In this order:
 *   1. the name typed by hand (PNAME, parentnames/{brand}: Listing Audit, or the pencil beside the name here);
 *   2. Amazon's own name for the parent (Listing Health's parentNames), without the brand, the size, the pack and the filler words;
 *   3. '' = none, so the row keeps its category: a listing with no parent, or a parent known only by a size's title.
 * Cotton Print Club's start with "CPC", as most of the typed ones do: both brands have a Round Tablecloth and a Ruffle Pillow Cover.
 * A size shows its parent's name. */
const PX_BRANDW = /^(?:ridhi|cpc|cotton print club|(?:(?:the|my) )?whims\w+ corner)\b[\s,:–-]*/i;
const PX_FILLW = /\b(?:hand )?block print(?:ed)?\b|\b100% (?:pure )?cotton\b|\b(?:set|pack) of \d+\b|\b\d+(?:\.\d+)?["”]?(?:\s*x\s*\d+(?:\.\d+)?["”]?)+(?:\s*(?:inches|inch|in)\b)?/gi;
function pxNameCut(t) {
  let x = String(t || '').trim(), was;
  do { was = x; x = x.replace(PX_BRANDW, ''); } while (x !== was);
  x = x.split(/\s*[|,]|\s+[-–]\s+|\s+(?:for|with)\s+/i)[0].replace(PX_FILLW, ' ').replace(/\s+/g, ' ').trim();
  if (x.length > 44) x = x.slice(0, 44).replace(/\s+\S*$/, '');
  return x.charAt(0).toUpperCase() + x.slice(1);
}
function pxNameOf(e) {
  if (!e || e.old) return '';
  const p = e.parent || e.key, n = PNAME[e.brand]?.[p]?.v || pxNameCut(HEALTH[e.brand]?.parentNames?.[p]);
  return n && e.brand === 'CPC' && !/^cpc\b/i.test(n) ? 'CPC ' + n : n;
}
// What the rows call a product, as the switch over the table says (PX.nm): its category (Palak ma'am's of 22 Dec, what the page opens
// on) or its sub-category. "What moved" and a sort by Product follow it; the search finds both words whichever is on.
const pxCalled = e => (PX.nm === 'sub' && pxNameOf(e)) || pxCatOf(e) || String((e && (e.title || e.key)) || '').replace(/^~\s*/, '');
// The pencil beside a sub-category: Listing Audit's own editor, so there is one list of names. Shown with the mouse on the row, and by keyboard.
const pxPen = (e, name) => (PX.nm !== 'sub' || typeof openParentNameEditor !== 'function' || !e || e.old ? ''
  : `<button type="button" class="px-ren" data-pxren="${pxEsc(e.brand + '|' + (e.parent || e.key))}" title="Correct this name" aria-label="Correct the name ${pxEsc(name)}">✎</button>`);

// Take the product types from the listing cache: this browser's copy of it, then the backend's when that one has none. Redraws
// when they changed something. Never in the page's way: it starts when the page has its figures.
async function pxCatFill() {
  if (PX_CAT_BUSY || typeof lmEnsure !== 'function' || typeof LM === 'undefined') return;
  PX_CAT_BUSY = true;
  try {
    await adsSettled();
    await lmEnsure();
    if (!LM.list.SP && !LM.list.CPC) await lmSettled();
    const now = Object.assign({}, pxCats());
    let changed = false;
    ['SP', 'CPC'].forEach(b => { if (LM.list[b]) LM.list[b].forEach(r => {
      const a = String((r && r.asin) || '').toUpperCase(), pt = String((r && r.pt) || '').toUpperCase();
      if (a && pt && now[a] !== pt) { now[a] = pt; changed = true; }
    }); });
    if (!changed) return;
    PX_CAT = now;
    PX_CATM = new Map();
    const v = {};
    Object.keys(now).forEach(a => { v[now[a]] = (v[now[a]] ? v[now[a]] + ' ' : '') + a; });
    try { localStorage.setItem(PX_CAT_KEY, JSON.stringify({ at: Date.now(), v })); } catch (e) { /* this visit only */ }
    if (TAB_NOW === 'ppcn') pxRender();
  } catch (e) { /* the titles stay */ } finally { PX_CAT_BUSY = false; }
}

// The key of the row that gathers a brand's ASINs whose parent nobody knows ('OLD:' + brand).
const PX_OLD = 'OLD:';

/* ---------- each ASIN's parent: Listing Health first, then Amazon's catalogue ----------
 * 13 Nov (Vishesh, with Updated_Parent_Ridhi_CPC_Nov.xlsx): Listing Health keeps FBA listings only (scope.kept 2,431
 * of 2,668 Ridhi, 1,385 of 1,589 CPC), so merchant-fulfilled families such as Small Lamp Shade, Big Lamp Shade and
 * Hanging Ornaments were missing, and 13 Taffy Pink tablecloth sizes carry the parent "N/A". Every ASIN Listing Health
 * does not place under a parent is now asked of Amazon's catalogue through the backend's `parents=` route (Research.gs
 * catParents_, the same call the Master Database fills its Parent ASIN column from), 20 a call, and the answers kept
 * in this browser for a week (PX_AMZ_KEY). Only what Amazon cannot answer either (a deleted ASIN) stays "parent not
 * known". PX_AMZP: asin → parent ASIN, '' = Amazon lists it with no parent (it is its own), null = not found. */
const PX_AMZ_KEY = 'pxAmzParents', PX_AMZ_TTL = 7 * 864e5;
let PX_AMZP = (() => {
  try {
    const x = JSON.parse(localStorage.getItem(PX_AMZ_KEY) || 'null');
    return x && x.at && Date.now() - x.at < PX_AMZ_TTL && x.v ? x.v : {};
  } catch (e) { return {}; }
})();
let PX_AMZ_BUSY = false;
// An ASIN's parent. AMAZON FIRST: Listing Health's parents come from the Catalog sheet, not from Amazon, and on
// 13 Nov 246 ASINs disagreed with Amazon's catalogue (e.g. the rectangle scalloped placemat sizes filed under the
// Round parent — Amazon lists them under B0HL97V2WT, checked with the children= route). Then Listing Health's, for an
// ASIN not asked yet. '' from Amazon = it has no parent, so it is its own; null = nobody knows (deleted on Amazon).
function pxParentOf(a) {
  const look = pxLookup(), lh = look[a] ? wParentOf(a) : '';
  const lhOk = lh && lh !== a && !pxNoParent(lh);
  if (a in PX_AMZP) {
    if (PX_AMZP[a]) return PX_AMZP[a];
    if (PX_AMZP[a] === '') return a;
    return lhOk ? lh : null;                       // Amazon does not know it: Listing Health's, if it has one
  }
  if (lhOk) return lh;
  return look[a] && !pxNoParent(lh) ? a : null;
}
/* DISCONTINUED (13 Nov, Vishesh): products the team has stopped. Their whole Amazon family (the parent of any ASIN here,
 * and every size under it) is shown last, tagged "Discontinued", and counted apart — never as a parent and never in the
 * recommendations. Their sales stay in every total. Add an ASIN (any size, or the parent) to retire its family. */
const PX_DISC = new Set([
  'B0D9BRTJCN', 'B0D9BS7TMB', 'B0D79C95TR',      // Fabricrush summer dresses (Tulip Pink, Steel Blue, Floral maxi)
]);
// Every ASIN of the allowed brands: its parent (parOf) and what it is (kind: 'fam' = in a family, 'solo' = a current
// stand-alone listing, 'disc' = discontinued, 'old' = inactive or deleted). Worked out once per render, for the
// count and the rows alike.
let PX_KIND = null;
function pxClassify() {
  if (PX_KIND) return PX_KIND;
  const look = pxLookup(), allowed = adBrands();
  const brandOf = a => (WEEKLY.rows[a] && WEEKLY.rows[a].brand) || (look[a] && look[a].brand) || '';
  const parOf = {}, fam = {}, brand = {};
  new Set([...Object.keys(WEEKLY.rows), ...Object.keys(WDAY.rows)]).forEach(a => {
    const b = brandOf(a);
    if (!allowed.includes(b)) return;
    brand[a] = b;
    const p = pxParentOf(a);
    parOf[a] = p;
    if (p && p !== a) fam[b + '|' + p] = true;
  });
  // A discontinued ASIN retires its whole family: its parent, and every ASIN under that parent.
  const discPar = new Set();
  PX_DISC.forEach(a => {
    discPar.add(a);
    if (parOf[a]) discPar.add(parOf[a]);
  });
  const kinds = {};
  Object.keys(parOf).forEach(a => {
    const p = parOf[a], b = brand[a];
    kinds[a] = PX_DISC.has(a) || discPar.has(a) || (p && discPar.has(p)) ? 'disc'
      : p && fam[b + '|' + p] ? 'fam' : p && (look[a] || pxActive30(a)) ? 'solo' : 'old';
  });
  PX_KIND = { parOf, brand, kinds, kind: a => kinds[a] || 'old' };
  return PX_KIND;
}
// Sold or advertised in the last 30 days, from the per-day store: what keeps a stand-alone listing on its own row.
function pxActive30(a) {
  const days = (WDAY.rows[a] || {}).days;
  if (!days) return false;
  const lo = sdShift(pxToday(), -30);
  return Object.keys(days).some(d => d >= lo && ((days[d].rev || 0) > 0 || (days[d].spend || 0) > 0));
}
// Ask Amazon for the parent of every ASIN in the stores that Listing Health does not place under one (and that was
// not asked this week), then redraw. Runs in the background; the page shows them as "parent not known" meanwhile.
async function pxAmzFill() {
  if (PX_AMZ_BUSY || !API || !API.url) return;
  const look = pxLookup(), want = { SP: [], CPC: [] };
  new Set([...Object.keys(WEEKLY.rows), ...Object.keys(WDAY.rows)]).forEach(a => {
    if (!/^[A-Z0-9]{10}$/.test(a) || a in PX_AMZP) return;
    const b = (WEEKLY.rows[a] && WEEKLY.rows[a].brand) || (look[a] && look[a].brand) || '';
    if (want[b]) want[b].push(a);
  });
  const jobs = [];
  Object.entries(want).forEach(([b, as]) => { for (let i = 0; i < as.length; i += 20) jobs.push([b, as.slice(i, i + 20)]); });
  if (!jobs.length) return;
  PX_AMZ_BUSY = true;
  let i = 0, done = 0;
  const say = () => {
    PX.msg = `Checking each ASIN's parent on Amazon (${Object.values(want).reduce((n, x) => n + x.length, 0).toLocaleString('en-US')} ASINs, once a week)… ${Math.round(done / jobs.length * 100)}%`;
    const f = document.querySelector('#panePpcn .px-fresh');
    if (f) f.textContent = PX.msg;
  };
  say();
  const worker = async () => {
    while (i < jobs.length) {
      const [b, as] = jobs[i++];
      try {
        const d = await tCall({ parents: as.join(','), brand: b });
        Object.entries(d.parents || {}).forEach(([a, p]) => { PX_AMZP[a] = String(p).toUpperCase(); });
        (d.single || []).forEach(a => { PX_AMZP[a] = ''; });
        (d.notFound || []).forEach(a => { PX_AMZP[a] = null; });
      } catch (e) { /* asked again next time */ }
      done++;
      say();
    }
  };
  try {
    await Promise.all([worker(), worker(), worker()]);
    try { localStorage.setItem(PX_AMZ_KEY, JSON.stringify({ at: Date.now(), v: PX_AMZP })); } catch (e) { /* this visit only */ }
  } finally {
    PX_AMZ_BUSY = false;
    PX.msg = '';
    if (TAB_NOW === 'ppcn') pxRender();
  }
}
// A parent written as a placeholder in Listing Health ("N/A" on 13 Taffy Pink tablecloth sizes, 13 Nov) is no parent.
const pxNoParent = p => /^(N\/?A|NONE|NULL|-+|0)$/i.test(String(p || '').trim());
// The rows in view before filtering: one per child ASIN, or one per parent with its ASINs, for the brand(s) chosen.
function pxEntities() {
  const look = pxLookup(), allowed = adBrands();
  const brandOf = a => (WEEKLY.rows[a] && WEEKLY.rows[a].brand) || (look[a] && look[a].brand) || '';
  // --- every ASIN of the brands in view ---
  const all = new Set([...Object.keys(WEEKLY.rows), ...Object.keys(WDAY.rows)]);
  const keep = [];
  all.forEach(a => {
    const b = brandOf(a);
    if (!allowed.includes(b) || (PX.brand !== 'ALL' && b !== PX.brand)) return;
    keep.push([a, b]);
  });
  // --- every ASIN's parent, and which parents are families (a parent with at least one other ASIN under it) ---
  // 13 Nov (Vishesh: "767 parents"; his sheet has 50 Ridhi / 42 CPC): a PARENT is a family. An ASIN Amazon lists with
  // no parent is a STAND-ALONE listing: its own row when it is in Listing Health or sold / was advertised in the last
  // 30 days, otherwise it goes — with ASINs Amazon no longer knows — into one "inactive or deleted listings" row per
  // brand. Their sales are real and stay in every total; they are never counted as parents.
  const { parOf, kind } = pxClassify();
  // --- child level: one row each ---
  if (PX.level === 'child') {
    return keep.map(([a, b]) => {
      const k = kind(a, b);
      return { key: a, brand: b, asins: [a], title: wTitle(a) || '', sku: (look[a] || {}).sku || '',
        size: pxSize(a), parent: k === 'fam' || k === 'disc' ? parOf[a] || '' : '', old: k === 'old', solo: k === 'solo', disc: k === 'disc' };
    });
  }
  // --- parent level: grouped, with the hand-corrected name when there is one ---
  const g = {};
  keep.forEach(([a, b]) => {
    const k = kind(a, b);
    if (k === 'old') {
      const key = PX_OLD + b;
      const o = g[key] || (g[key] = { key, brand: b, asins: [], old: true, find: ' inactive deleted stand-alone',
        title: `${BRAND_NAME[b] || b} · inactive or deleted listings` });
      o.asins.push(a);
      o.find += ' ' + a;
      return;
    }
    const p = parOf[a] || a;
    const o = g[p] || (g[p] = { key: p, brand: b, asins: [], title: '', find: '', solo: k === 'solo', disc: k === 'disc' });
    o.asins.push(a);
    o.find += ' ' + a + ' ' + ((look[a] || {}).sku || '');    // a size's ASIN or SKU finds its parent
    if (!o.title) {
      const own = PNAME[b]?.[p]?.v || HEALTH[b]?.parentNames?.[p] || '';
      o.title = own || (wTitle(a) ? '~ ' + wTitle(a) : '');
    }
  });
  return Object.values(g);
}

/* ---------- filters, columns, sort ---------- */
// The quick-filter chips: key → [label, test on a row's totals].
/* "SP ACoS OVER TARGET" IS ONE RULE (30 Nov audit: the quick filter counted 9, the Recommendation 5): SP ACoS above the product's own brand's
 * target (atgOf, ads/ads-numbers.js; it was 55% for every product until 23 Dec 2026) on at least $50 of SP ad spend. The filter had no spend floor, so a product with $4 of spend at 60% counted there and not in the
 * Recommendation. Both read pxAcosHigh now; both leave out discontinued and inactive products, and each says its dates. */
const PX_ACOS_HI = { spend: 50 };
// b: the product's brand (a row's totals carry it: pxCtx).
const pxAcosHigh = (o, b) => !!o && o.spend >= PX_ACOS_HI.spend && atgIs(o.acos, atgOf(b || o.brand)) === 'high';
// The brands in view, and the range they are judged by, in words. "over target", or "over 35%" while none has a target.
const pxBrands = () => (PX.brand === 'ALL' ? adBrands() : [PX.brand]);
const pxOverTxt = () => { const W = atgWords(pxBrands()); return W.set ? 'over target' : 'over ' + W.top; };
// The same for TACoS: over the target TACoS of the product's own brand, the red ones of the table; a brand with none typed in: 30% or more, as before.
function pxTacHigh(o, b) {
  const g = ttgOf(b || o.brand);
  return o.tacos != null && (g.set ? ttgHigh(o.tacos, g) : o.tacos >= 30);
}
const pxTacOver = () => (pxBrands().some(b => ttgOf(b).set) ? 'over target' : '30%+');
// The spend above what the target allows.
const pxOverSp = (o, b) => Math.max(0, o.spend - o.adSales * atgOf(b || o.brand).high / 100);
const PX_FILTERS = {
  all:  ['All', () => true],
  get cut() { return ['SP ACoS ' + pxOverTxt(), pxAcosHigh]; },
  get tac() { return ['SP TACoS ' + pxTacOver(), pxTacHigh]; },
  org:  ['Organic 70%+', o => o.op != null && o.op >= 70],
  fall: ['Falling 30%+', o => o.vp != null && o.vp <= -30],
  grow: ['Growing', o => o.vp != null && o.vp > 0],
};
// The range report's columns, in order: [key, title].
// LABELS SAY WHAT THEY COUNT (16 Nov 2026): every ad figure on this page is Sponsored Products alone (the per-product ad
// report is SP only) — so each says "SP"; "Organic" is sales not credited to an SP click, which includes what Sponsored
// Brands and Display sold — so its group says so; and the order count is order items (an order holding two products is
// two), as Seller Central's Total Order Items. The other ad types are in "Ads by campaign type".
/* "VS PREVIOUS" COLUMNS (UI 4, 17 Dec 2026): the change against the same number of days just before (pxPrevPlan, the rule the
 * Sales 'vp' always had), right after its figure — Order items, Sales, SP ad spend, SP conv. rate, SP ACoS — each coloured
 * good or bad (pxDelta: a fall in ACoS is green, spend is neither). 'vp' keeps its key (saved choices, sorting, the
 * "Falling" chip); the other four are new and only Sales and ACoS are on by default (PX_CHG says what each compares). */
const PX_RCOLS = [['tr', '8-week trend'], ['se', 'Sessions'], ['usp', 'Unit session %'], ['o', 'Order items'], ['vpO', 'Order items vs prev'], ['u', 'Units'],
  ['rev', 'Sales'], ['vp', 'Sales vs prev'],
  ['spend', 'SP ad spend'], ['vpSp', 'SP ad spend vs prev'], ['sh', 'Share of ad spend'], ['adSales', 'SP ad sales'], ['roas', 'SP ROAS'], ['adO', 'SP ad orders'], ['adU', 'SP ad units'],
  ['cl', 'SP clicks'], ['cpc', 'SP CPC'], ['cr', 'SP conv. rate'], ['vpCr', 'SP conv. rate vs prev'],
  ['acos', 'SP ACoS'], ['vpAc', 'SP ACoS vs prev'], ['tacos', 'SP TACoS'],
  ['ou', 'Organic units'], ['os', 'Organic sales'], ['op', 'Organic share']];
// The same names over the table, short: its ad figures are Sponsored Products', which the line under the table (and the group over
// the ad columns) says once. The picker, the downloads and the tips keep the full names.
const PX_HEAD = { vp: 'Change', vpO: 'Orders change', spend: 'Ad spend', vpSp: 'Spend change', adSales: 'Ad sales', roas: 'ROAS', adO: 'Ad orders', adU: 'Ad units',
  cl: 'Clicks', cpc: 'CPC', cr: 'Conv. rate', vpCr: 'Conv. change', acos: 'ACoS', vpAc: 'ACoS change', tacos: 'TACoS' };
// Each change column: [the figure it compares, 'pt' for a ratio (percentage points) or '' for per cent, which way is good].
const PX_CHG = { vpO: ['o', '', 'up'], vp: ['rev', '', 'up'], vpSp: ['spend', '', ''], vpCr: ['cr', 'pt', 'up'], vpAc: ['acos', 'pt', 'down'] };
const pxIsChg = k => Object.prototype.hasOwnProperty.call(PX_CHG, k);
// What each column is, on hover over its header — the sums, so nobody has to guess which "conversion" this is.
const PX_TIPS = {
  tr: 'Weekly sales over the last 8 finished Sunday–Saturday weeks; the last bar is red when it fell 30%+ below the 7 before it, green when 10%+ above',
  se: 'Sessions — Amazon\'s Sales & Traffic report. One report per brand per whole Sunday–Saturday week, so only whole-week ranges have them.',
  usp: 'Unit session % = units ÷ sessions (what the old PPC tab called CVR). Whole weeks only.',
  o: 'Order items: orders counted per product — an order holding two products is two, as Seller Central\'s Total Order Items. The All row is Seller Central\'s own figure for the days Amazon has published.',
  u: 'Units ordered, all channels on Amazon (MCF excluded)', rev: 'Total sales',
  spend: 'Sponsored Products spend only (Brands and Display: Ads by campaign type)',
  sh: 'Share of ad spend = the product\'s SP ad spend ÷ all SP ad spend of the brand(s) in view, for the dates picked. A search does not change it',
  adSales: 'Sales Amazon credits to a Sponsored Products click. All row: within 7 days of the click, as the Ads console. Product rows: within 30 days, and including other products bought after the click — so they add up to more',
  roas: 'SP ROAS = SP ad sales ÷ SP ad spend', adO: 'Orders credited to a Sponsored Products click (All row 7-day, product rows 30-day)',
  adU: 'Units credited to a Sponsored Products click, within 30 days (all rows)',
  cl: 'Sponsored Products clicks', cpc: 'SP CPC = SP ad spend ÷ SP clicks',
  cr: 'SP conv. rate = SP ad orders ÷ SP clicks — the share of ad clicks that became an order. Units ÷ sessions is Unit session %, in Columns', acos: 'SP ACoS = SP ad spend ÷ SP ad sales',
  tacos: 'SP TACoS = Sponsored Products spend ÷ total sales (all ad types together: Ads by campaign type)', ou: 'Organic units = units − SP ad units. Includes units sold through Sponsored Brands and Display ads',
  os: 'Organic sales = sales − SP ad sales (never below 0). Includes sales credited to Sponsored Brands and Display ads', op: 'Organic share = organic sales ÷ sales (organic here includes Sponsored Brands and Display sales)',
  vp: 'Sales against the same number of days just before',
  vpO: 'Order items against the same number of days just before (green = more)',
  vpSp: 'SP ad spend against the same number of days just before (neither good nor bad: spending more is a choice)',
  vpCr: 'SP conv. rate against the same number of days just before, in percentage points (green = higher)',
  vpAc: 'SP ACoS against the same number of days just before, in percentage points (green = lower: a falling ACoS is good)',
};
// The header groups over those columns, as in the design (Traffic · Ads · Organic).
const PX_GROUPS = [
  ['', ['tr']],
  ['Traffic', ['se', 'usp', 'o', 'vpO', 'u', 'rev', 'vp']],
  ['Sponsored Products ads', ['spend', 'vpSp', 'sh', 'adSales', 'roas', 'adO', 'adU', 'cl', 'cpc', 'cr', 'vpCr', 'acos', 'vpAc', 'tacos']],
  ['Organic (incl. SB / SD sales)', ['ou', 'os', 'op']]];
// Ready-made column sets, as in the design. 'all' shows everything; the others are what each view is for.
// 'all' is the PPC & Organic · New table (13 Nov): the 8-week trend, Unit session %, ROAS and CPC are extras a
// person turns on in Columns — they are never part of a ready-made set, so a set looks exactly as it always did.
// 'main' is what the page opens on (PX_MAIN).
const PX_SETS = [
  ['main', 'Main', PX_MAIN],
  ['all', 'All', ['se', 'o', 'u', 'rev', 'spend', 'sh', 'adSales', 'adO', 'adU', 'cl', 'cr', 'acos', 'tacos', 'ou', 'os', 'op', 'vp', 'vpAc']],
  ['overview', 'Overview', ['u', 'rev', 'spend', 'sh', 'acos', 'tacos', 'op', 'vp', 'vpAc']],
  ['ads', 'Ads', ['spend', 'sh', 'adSales', 'adO', 'adU', 'cl', 'cr', 'acos', 'tacos', 'vpAc']],
  ['organic', 'Organic', ['se', 'o', 'u', 'ou', 'os', 'op', 'vp']]];
// Columns added since the choices were saved: somebody who had picked their columns gets them hidden, so a
// chosen set stays as it was; somebody showing everything just sees them.
(() => {
  if (!PX.hide.length || PX.hide === PX_HIDE0) return;
  const known = PX_SAVED_KNOWN || ['se', 'o', 'u', 'rev', 'spend', 'adSales', 'adO', 'adU', 'cl', 'cr', 'acos', 'tacos',
    'ou', 'os', 'op', 'vp'];
  // (the ACoS change column comes on with the ACoS column, Share of ad spend with the ad spend it is a share of)
  PX_RCOLS.forEach(([k]) => { if (!known.includes(k) && !PX.hide.includes(k) && !(k === 'vpAc' && !PX.hide.includes('acos')) && !(k === 'sh' && !PX.hide.includes('spend'))) PX.hide.push(k); });
})();
// Which column set the visible columns amount to ('custom' when none).
const pxSetNow = () => {
  const on = PX_RCOLS.map(x => x[0]).filter(k => !PX.hide.includes(k)).join();
  const s = PX_SETS.find(([, , ks]) => (ks
    ? PX_RCOLS.map(x => x[0]).filter(k => ks.includes(k)).join()
    : PX_RCOLS.map(x => x[0]).join()) === on);
  return s ? s[0] : 'custom';
};
// The metrics a column can show in Columns by date, and how each kind is formatted.
// Sessions and Unit session % fill only columns that are whole Sunday–Saturday weeks (the 13 / 26 week set-ups).
const PX_METRICS = { rev: 'Sales', u: 'Units', o: 'Order items', se: 'Sessions', usp: 'Unit session %', adU: 'SP ad units',
  ou: 'Organic units', spend: 'SP ad spend', roas: 'SP ROAS', cl: 'SP clicks', cr: 'SP conv. rate', op: 'Organic %', acos: 'SP ACoS',
  tacos: 'SP TACoS' };
const pxIsPct = m => m === 'op' || m === 'sh' || m === 'acos' || m === 'tacos' || m === 'cr' || m === 'usp';
const pxIsCount = m => m === 'u' || m === 'o' || m === 'adO' || m === 'adU' || m === 'ou' || m === 'cl'
  || m === 'se';
const pxLowGood = m => m === 'acos' || m === 'tacos' || m === 'cpc';
const pxN = v => (v == null ? '—' : Math.round(v).toLocaleString('en-US'));
const pxX = v => (v == null ? '—' : v.toFixed(2));                       // ROAS: "3.48"
const pxC2 = v => (v == null ? '—' : '$' + v.toFixed(2));                // CPC: "$0.83"
const pxFmtM = (m, v) => (v == null ? '—'
  : m === 'roas' ? pxX(v)
  : pxIsPct(m) ? v.toFixed(1) + '%'
  : pxIsCount(m) ? pxN(v)
  : pxShort(v));
/* A change, as a small pill: ▲ / ▼ and the size. kind 'pt' = percentage points (for a ratio), else per cent.
 * good: 'up' (a rise is good), 'down' (a fall is good) or '' (neither — spend going up is a choice, not a
 * result). Empty when either side is unknown: no pill says more than a made-up one. */
// Coloured good or bad through the page kit's pkDiff (px-dl-up is the good colour, px-dl-dn the bad one, px-dl-0 grey).
const PX_DL = { good: 'px-dl px-dl-up', bad: 'px-dl px-dl-dn', neutral: 'px-dl px-dl-0', flat: 'px-dl px-dl-0' };
// Which way is good for one of the page's measures: lower for ACoS, TACoS and CPC, neither for spend, higher for the rest.
const pxGood = m => (pxLowGood(m) ? 'down' : m === 'spend' ? '' : 'up');
function pxDelta(a, b, kind, good) {
  if (a == null || b == null) return '';
  return pkDiff(a, b, { pts: kind === 'pt', good: good || '', cls: PX_DL });
}

/* ---------- little pictures: sparklines and mini bars (12 Nov) ---------- */
// A sparkline of vals (a null breaks the line), coloured by cls through currentColor; the last point is marked.
function pxSpark(vals, cls, w = 112, h = 30) {
  const v = vals.filter(x => x != null);
  if (v.length < 2) return '';
  const mx = Math.max(...v), mn = Math.min(...v), rg = mx - mn || 1;
  const X = i => (i / (vals.length - 1) * (w - 6) + 3).toFixed(1), Y = x => (h - 4 - (x - mn) / rg * (h - 8)).toFixed(1);
  let d = '', on = false;
  vals.forEach((x, i) => {
    if (x == null) {
      on = false;
      return;
    }
    d += (on ? 'L' : 'M') + X(i) + ' ' + Y(x);
    on = true;
  });
  const first = vals.findIndex(x => x != null), li = vals.length - 1 - [...vals].reverse().findIndex(x => x != null);
  const area = vals.some(x => x == null) ? '' : `<path class="px-sp-a" d="${d}L${X(li)} ${h}L${X(first)} ${h}Z"/>`;
  return `<svg class="px-sp ${cls || ''}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${area}<path class="px-sp-l" d="${d}"/><circle cx="${X(li)}" cy="${Y(vals[li])}" r="2.6"/></svg>`;
}
// Mini bars for vals; on(i) marks the bars that are the period itself (the rest are context, faded).
function pxBars(vals, on, cls, h = 26) {
  const n = vals.length, mx = Math.max(1, ...vals.filter(x => x != null)), bw = 100 / n;
  return `<svg class="px-mb ${cls || ''}" viewBox="0 0 100 ${h}" preserveAspectRatio="none" height="${h}" aria-hidden="true">`
    + vals.map((v, i) => (v == null ? '' : `<rect class="${on(i) ? 'on' : ''}" x="${(i * bw + bw * 0.14).toFixed(2)}" y="${(h - Math.max(1.5, v / mx * h)).toFixed(2)}" width="${(bw * 0.72).toFixed(2)}" height="${Math.max(1.5, v / mx * h).toFixed(2)}" rx="0.8"/>`)).join('')
    + '</svg>';
}
// The last 8 FINISHED Sunday weeks, oldest first.
const pxLast8 = () => {
  const e = sdShift(wKeyOfDate(pxToday()), -7);
  return Array.from({ length: 8 }, (_, i) => sdShift(e, -7 * (7 - i)));
};
// The 8-week trend cell: weekly sales of a list of ASINs as eight bars, the last one coloured by how it compares.
function pxTrend8(asins) {
  const wks = pxLast8();
  const v = wks.map(k => {
    let s = 0;
    asins.forEach(a => {
      const c = ((WEEKLY.rows[a] || {}).weeks || {})[k];
      if (c && c.rev) s += c.rev;
    });
    return s;
  });
  const avg = v.slice(0, 7).reduce((a, b) => a + b, 0) / 7, last = v[7];
  const cls = !avg && !last ? 'px-tr-0' : last < avg * 0.7 ? 'px-tr-dn' : last > avg * 1.1 ? 'px-tr-up' : '';
  const tip = `Weekly sales, ${pxColLabel(wks[0], sdShift(wks[0], 6))} to ${pxColLabel(wks[7], sdShift(wks[7], 6))}: last week ${pxMoney(last)} against ${pxMoney(avg)} a week before it`;
  return `<span class="px-tr ${cls}" title="${pxEsc(tip)}">${pxBars(v, i => i === 7, '', 22)}</span>`;
}
const pxShown = k => !PX.hide.includes(k);

/* ---------- render ---------- */
// The two toolbar icons (calendar, columns).
const PX_IC_RANGE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">'
  + '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
const PX_IC_COLS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">'
  + '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16M15 4v16"/></svg>';

// Everything one render needs: the rows (ents), the ones matching the search (found, each with its totals in
// st), the span the filters judge by, and the column plans in Columns by date.
function pxCtx() {
  // Everything one render needs, worked out once.
  const ents = pxEntities();
  const q = PX.q.trim().toLowerCase();
  // A whole ASIN typed (any case) also finds a child row by its parent ASIN; other text as before.
  const qa = /^[a-z0-9]{10}$/.test(q) ? q.toUpperCase() : '';
  pxDatesFit();
  let found = q
    ? ents.filter(e => (e.title + ' ' + e.key + ' ' + (e.sku || '') + ' ' + (e.size || '') + (e.find || '') + ' ' + pxNameOf(e) + ' ' + pxCatOf(e)).toLowerCase().includes(q)
      || (qa && (e.parent === qa || e.asins.includes(qa))))
    : ents;
  // THE PARENT ASIN FILTER (3 Dec 2026, the toolbar's select): one parent and its sizes only. Its list: the parents in view
  // (families; a stand-alone listing is its own parent); a parent the brand no longer has is let go.
  const pars = pxParList(ents);
  if (PX.par && !pars.some(p => p[0] === PX.par)) PX.par = '';
  if (PX.par) found = found.filter(e => (PX.level === 'child' ? e.parent || e.key : e.key) === PX.par);
  let span, cols = null;
  if (PX.mode === 'cols') {
    cols = pxCols(PX.pc).map(([lo, hi]) => pxPlan(lo, hi));
    span = pxPlan(cols[0].lo, cols[cols.length - 1].hi);
    if (span.src === 'none') span = cols[cols.length - 1];     // filters fall back to the newest column
  } else {
    const [lo, hi] = pxRange();
    span = pxPlan(lo, hi);
    if (PX.dkey === 'month') span.mon = true;     // compared with the same days of last month (pxPrevPlan)
  }
  const ctx = { ents, found, span, cols, pars, adAll: pxStats(ents.flatMap(e => e.asins), span).spend };
  found.forEach(e => { e.st = pxRowStats(e.asins, ctx); e.st.brand = e.brand; });
  return ctx;
}
// The parents a row can be narrowed to: [[parent ASIN, title, ASINs under it]], families first, then stand-alone listings.
function pxParList(ents) {
  const m = new Map();
  ents.forEach(e => {
    if (e.old) return;
    const p = PX.level === 'child' ? e.parent || e.key : e.key;
    const x = m.get(p) || m.set(p, [p, PX.level === 'child' && e.parent ? '' : String(e.title || '').replace(/^~\s*/, ''), 0]).get(p);
    x[2] += e.asins.length;
  });
  return [...m.values()].sort((a, b) => (b[2] > 1) - (a[2] > 1) || a[0].localeCompare(b[0]));
}
// The toolbar's parent ASIN select.
function pxParSel(ctx) {
  const o = (ctx.pars || []).map(([p, t, n]) => `<option value="${pxEsc(p)}"${PX.par === p ? ' selected' : ''}>${pxEsc(p)}${n > 1 ? ` · ${n} sizes` : ''}${t ? ' · ' + pxEsc(t.slice(0, 32)) : ''}</option>`).join('');
  return `<select id="pxPar" class="px-btn" aria-label="Parent ASIN" title="Only one parent ASIN and its sizes"><option value="">All parent ASINs</option>${o}</select>`;
}
// A row's value for a sort key: what the row is called, SKU, one column's metric ('c:n'), the change ('chg'), or a totals field.
function pxVal(e, k, ctx) {
  if (k === 't') return pxCalled(e);
  if (k === 'sku') return e.sku || '';
  if (k.startsWith('c:')) return pxStats(e.asins, ctx.cols[+k.slice(2)])[PX.metric];
  if (k === 'chg') {
    const c = pxChange(e, ctx);
    return c ? c.v : null;
  }
  return e.st[k];
}
/* The last FINISHED column against the one before it. A column still running today is skipped, as
 * wWeekDone skips a running week on the old tab: two days set beside seven reads as a collapse. */
// { v: change, pt: true for percentage points } between the last two finished columns, or null.
function pxChange(e, ctx) {
  const cs = ctx.cols || [], today = pxToday();
  let i = cs.length - 1;
  // (nor a column with fewer days than the one before it: the last week of a month)
  while (i >= 0 && (cs[i].hi >= today || (i > 0 && pxLen(cs[i].lo, cs[i].hi) < pxLen(cs[i - 1].lo, cs[i - 1].hi)))) i--;
  if (i < 1) return null;
  const f = c => (e.total ? pxTotStats(e.asins, c) : pxStats(e.asins, c)), A = f(cs[i]);
  const a = A[PX.metric], b = pxPrevOf(f, cs[i], cs[i - 1], A.adTo)[PX.metric];
  if (a == null || b == null) return null;
  return pxIsPct(PX.metric) ? { v: a - b, pt: true } : b ? { v: (a - b) / b * 100 } : null;
}
// Each row's sort value is worked out ONCE, not on every comparison: in columns mode at child level that
// was ~6,000 rows × log n comparisons × two pxStats each.
// The rows sorted by PX.sk in direction PX.sd; blanks last.
function pxSorted(list, ctx) {
  return list.map(e => ({ e, v: pxVal(e, PX.sk, ctx) })).sort((x, y) => {
    // Discontinued products always at the end, then the "inactive or deleted" rows; the sort applies within each.
    const rank = o => (o.e.old ? 2 : o.e.disc ? 1 : 0);
    if (rank(x) !== rank(y)) return rank(x) - rank(y);
    const a = x.v, b = y.v;
    if (a == null && b == null) return 0;
    if (a == null) return 1;
    if (b == null) return -1;
    const c = typeof a === 'string' ? a.localeCompare(b) : a - b;
    // (many products share a category: among the same words the biggest seller first)
    return c * PX.sd || (PX.sk === 't' ? (y.e.st.rev || 0) - (x.e.st.rev || 0) : 0);
  }).map(x => x.e);
}

// A sortable header cell; an ACoS value as a coloured pill; an organic-share bar; the TACoS colour class.
/* ---------- the (i) notes (13 Nov, Vishesh) ----------
 * Every block and every graph carries an (i): what it shows, what it compares, and against which dates — worked out
 * for what is on screen now, not a fixed help text. pxI draws the button and files its note in PX_INFO; the open
 * note (PX.info) is one card drawn over the page by pxInfoShow, so no card's rounded clip cuts it off. */
let PX_INFO = {};
function pxI(id, title, html) {
  PX_INFO[id] = [title, html];
  return `<button type="button" class="px-i" data-pxinfo="${id}" aria-expanded="${PX.info === id}" aria-label="About: ${pxEsc(title)}" title="What is this?">`
    + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.6" r=".6" fill="currentColor"/></svg></button>';
}
// Show (or move) the open note under its button, kept inside the page's width; take it away when none is open.
function pxInfoShow() {
  const pane = $('panePpcn'), main = pane && pane.querySelector('.px-main');
  if (!main) return;
  main.querySelectorAll('.px-ipop').forEach(x => x.remove());
  pane.querySelectorAll('.px-i[aria-expanded="true"]').forEach(x => x.setAttribute('aria-expanded', 'false'));
  const id = PX.info, note = id && PX_INFO[id];
  const btn = note && pane.querySelector(`.px-i[data-pxinfo="${id}"]`);
  if (!btn) {
    PX.info = null;
    return;
  }
  btn.setAttribute('aria-expanded', 'true');
  const pop = document.createElement('div');
  pop.className = 'px-ipop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', note[0]);
  pop.innerHTML = `<div class="px-ipop-h"><span class="px-ipop-ic">i</span><b>${pxEsc(note[0])}</b><button type="button" class="px-ipop-x" data-pxinfo="${id}" aria-label="Close">✕</button></div><div class="px-ipop-b">${note[1]}</div>`;
  main.appendChild(pop);
  const r = btn.getBoundingClientRect(), m = main.getBoundingClientRect(), w = pop.offsetWidth;
  const left = Math.max(4, Math.min(r.left - m.left - 24, m.width - w - 4));
  pop.style.left = left + 'px';
  pop.style.top = (r.bottom - m.top + 10) + 'px';
  pop.style.setProperty('--px-arrow', Math.max(14, Math.min(w - 20, r.left - m.left - left + r.width / 2 - 6)) + 'px');
}
const pxTh = (label, k, cls, sub, tip, extra) => `<th class="px-th ${cls || ''}" tabindex="0" data-pxsort="${k}"${tip ? ` title="${pxEsc(tip)}"` : ''}${PX.sk === k ? ` data-dir="${PX.sd > 0 ? 'asc' : 'desc'}"` : ''}>${label}${extra || ''}${sub ? `<small>${sub}</small>` : ''}</th>`;
// An ACoS against its brand's target (atgOf): red above it, green up to it.
const pxAcos = (v, b) => (v == null ? '<span class="px-dim">—</span>' : `<span class="px-pill ${atgIs(v, atgOf(b)) === 'high' ? 'px-bad' : 'px-ok'}">${pxPct(v)}</span>`);
const pxObar = v => (v == null ? '<span class="px-dim">—</span>'
  : `<span class="px-obar"><span>${pxPct(v)}</span><i style="--p:${Math.max(0, Math.min(100, v)).toFixed(0)}%"></i></span>`);
// Share of ad spend: the figure and a bar in the ads' colour, against the biggest share in the table (PX_SHMAX): one product
// rarely takes more than a fifth, so bars out of 100% would all look empty.
let PX_SHMAX = 0;
// The sales bar under a product's sales (23 Dec 2026, step 9 of the plan; drawn by ads/ads-cards.js): through ads, without ads, and a mark at the ad
// spend, against the biggest seller in the table (PX_REVMAX). The two parts are the row's own organic share, so the bar and that column agree.
let PX_REVMAX = 0;
const pxRevBar = o => (o.has && adsKit(() => adsSaleBar(o.rev, o.op == null ? null : o.rev * (1 - o.op / 100), o.spend, PX_REVMAX))) || '';
const pxSbar = v => (v == null ? '<span class="px-dim">—</span>'
  : `<span class="px-obar px-shbar"><span>${pxPct(v)}</span><i style="--p:${PX_SHMAX ? Math.min(100, v / PX_SHMAX * 100).toFixed(0) : 0}%"></i></span>`);
// The TACoS colour class: by its brand's target TACoS (ttgOf, ads/ads-numbers.js), green up to it, red above it; none typed in: green at 15% or less, red
// at 30% or more, as before. pxTacSay: the same in words, for the brands in view.
function pxTacC(v, b) {
  const g = ttgOf(b);
  return v == null ? 'px-dim' : g.set ? (ttgHigh(v, g) ? 'px-neg' : 'px-pos') : v >= 30 ? 'px-neg' : v <= 15 ? 'px-pos' : '';
}
function pxTacSay() {
  const on = pxBrands().filter(b => ttgOf(b).set), off = pxBrands().filter(b => !ttgOf(b).set), old = 'green at 15% or less, red at 30% or more';
  return !on.length ? `TACoS ${old}` : `TACoS green up to the brand’s target TACoS (${pxEsc(ttgEach(on))}), red above it${off.length ? `; ${pxEsc(off.map(adsBrandName).join(' and '))}, with none typed in: ${old}` : ''}`;
}

// A product's ASIN as a link to its Amazon page (the page kit's; plain text where the kit is not loaded), then its SKU when given.
function pxAsinTxt(a, sku) {
  return (a && typeof pkAsinLink === 'function' ? pkAsinLink(a) : pxEsc(a)) + (sku ? ` · ${pxEsc(sku)}` : '');
}
// The Product cell, narrow (22 Dec 2026): picture, category or sub-category (pxCalled; the title while neither is known) and ASIN; the
// long title shows with the mouse on the picture. A size shows its colour and size; a parent with several sizes gets the button.
function pxProd(e, kid, bare) {
  if (kid) {
    const label = pxSize(e.key) || e.title || e.key;
    return `<div class="px-prod">${pxPic([e.key], label, true, e.title || label)}<div><b class="px-name" data-pxwhy="${pxEsc(e.key)}" title="Why did it move?">${pxEsc(label)}</b><small>${pxAsinTxt(e.key, (pxLookup()[e.key] || {}).sku)}</small></div></div>`;
  }
  const oldTag = e.disc ? '<span class="px-oldtag px-disctag" title="Discontinued by the team: shown last, not counted as a parent, left out of the recommendations. Its sales stay in the totals.">Discontinued</span>'
    : e.solo ? '<span class="px-oldtag px-solotag" title="Amazon lists this ASIN with no parent: a stand-alone listing, not counted as a parent.">stand-alone</span>'
    : '<span class="px-oldtag" title="In no family, and with no sales or ads in 30 days (or no longer on Amazon). Its figures are real and are in every total.">inactive or deleted</span>';
  const name = pxCalled(e), pen = pxPen(e, name), nm = `<span class="px-name" data-pxwhy="${pxEsc(e.key)}" title="Why did it move?">${pxEsc(name)}</span>`;
  const named = pen && !bare ? `<span class="px-nm">${nm}${pen}</span>` : nm;
  if (PX.level === 'child') {
    return `<div class="px-prod">${pxPic([e.key], name, false, e.title || e.key)}<div><b>${named}${e.size ? `<span class="px-var">${pxEsc(e.size)}</span>` : ''}${e.old || e.solo || e.disc ? oldTag : ''}</b>`
      + `<small>${pxAsinTxt(e.key)}${e.parent && e.parent !== e.key ? ' · parent ' + pxAsinTxt(e.parent) : ''}</small></div></div>`;
  }
  const n = e.asins.length;
  if (e.old) {
    // The gathered old ASINs: their count, opened like a parent's sizes; no "Why?" — they are not one product.
    const t = bare ? `<span class="px-sizes px-sizes-q">${n} ASINs</span>`
      : `<button class="px-sizes" data-pxopen="${pxEsc(e.key)}" aria-expanded="${PX.open.has(e.key)}">${n} ASINs <i>▸</i></button>`;
    return `<div class="px-prod px-oldrow" title="ASINs in no family: stand-alone listings with no sales or ads in 30 days that are not in Listing Health, and ASINs Amazon no longer knows. Their sales are real and in every total; they are not counted as parents."><span class="px-pic px-noimg" aria-hidden="true">?</span><div><b><span>${pxEsc(e.title)}</span></b><small>${PX_AMZ_BUSY ? 'checking parents on Amazon…' : 'in the totals, not in the count'} ${t}</small></div></div>`;
  }
  // bare (the "What moved" card): the count only — its sizes open in the table, not there.
  const tag = n > 1 ? (bare ? `<span class="px-sizes px-sizes-q">${n} sizes</span>`
    : `<button class="px-sizes" data-pxopen="${pxEsc(e.key)}" aria-expanded="${PX.open.has(e.key)}">${n} sizes <i>▸</i></button>`) : '';
  return `<div class="px-prod">${pxPic([e.key].concat(e.asins), name, false, e.title || e.key)}<div><b>${named}${e.solo || e.disc ? oldTag : ''}</b><small>${pxAsinTxt(e.key)}${tag ? ' ' + tag : ''}</small></div></div>`;
}
// One change column's pill for a totals object (pxChgFill), or a dim dash.
function pxChgPill(o, k) {
  const [f, kind, good] = PX_CHG[k], pv = o.pv;
  const h = pv ? pxDelta(o[f], pv[f], kind, good) : '';
  return h || '<span class="px-dim">—</span>';
}
// The range report's figure cells for one totals object, visible columns only; tot = the All row.
// e (optional): the row's product — for its 8-week trend and its "Why?" button.
function pxRangeCells(o, tot, e) {
  const cnt = v => (v == null ? '<span class="px-dim">—</span>' : pxN(v));
  const pct = v => (v == null ? '<span class="px-dim">—</span>' : pxPct(v));
  // A row that fell 30%+ carries its "Why?" — the breakdown of the fall, one click away (12 Nov).
  const why = !tot && e && !e.old && !e.disc && o.vp != null && o.vp <= -30
    ? ` <button class="px-why" data-pxwhy="${pxEsc(e.key)}" title="Why did it fall? Traffic, conversion, price, ad spend, stock or Buy Box">Why?</button>` : '';
  const c = {
    tr: `<td class="px-trc">${pxShown('tr') && e ? pxTrend8(e.asins) : ''}</td>`,
    o: `<td>${cnt(o.o)}</td>`,
    se: `<td>${cnt(o.se)}</td>`,
    usp: `<td>${pct(o.usp)}</td>`,
    roas: `<td class="${tot || o.roas == null ? '' : o.roas > 0 && atgIs(o.acos, atgOf(o.brand)) !== 'high' ? 'px-pos' : 'px-neg'}">${o.roas == null ? '<span class="px-dim">—</span>' : pxX(o.roas)}</td>`,
    cpc: `<td class="px-dim">${pxC2(o.cpc)}</td>`,
    cl: `<td class="px-dim">${cnt(o.cl)}</td>`,
    cr: `<td>${pct(o.cr)}</td>`,
    adO: `<td class="px-dim">${cnt(o.adO)}</td>`,
    adU: `<td>${cnt(o.adU)}</td>`,
    ou: `<td>${cnt(o.ou)}</td>`,
    u: `<td>${o.has ? Math.round(o.u).toLocaleString('en-US') : '—'}</td>`,
    rev: `<td>${o.has ? (tot ? pxMoney(o.rev) : '<b>' + pxMoney(o.rev) + '</b>' + pxRevBar(o)) : '<span class="px-dim">—</span>'}</td>`,
    spend: `<td>${pxMoney(o.spend)}</td>`,
    sh: `<td>${tot ? pct(o.sh) : pxSbar(o.sh)}</td>`,
    adSales: `<td class="px-dim">${pxMoney(o.adSales)}</td>`,
    os: `<td>${pxMoney(o.os)}</td>`,
    op: `<td>${tot ? pct(o.op) : pxObar(o.op)}</td>`,
    acos: `<td>${tot ? pxPct(o.acos) : pxAcos(o.acos, o.brand)}</td>`,
    tacos: `<td class="${tot ? '' : pxTacC(o.tacos, o.brand)}">${pxPct(o.tacos)}</td>`,
    // the change columns: a pill coloured good or bad, against the same number of days just before; "—" when nothing to compare
    vp: `<td class="px-chg${tot ? '' : o.vp == null ? ' px-dim' : ' px-vp'}">${o.vp == null ? '—' : pkMove(o.vp, { good: 'up', cls: PX_DL })}${why}</td>`,
    vpO: `<td class="px-chg">${pxChgPill(o, 'vpO')}</td>`, vpSp: `<td class="px-chg">${pxChgPill(o, 'vpSp')}</td>`,
    vpCr: `<td class="px-chg">${pxChgPill(o, 'vpCr')}</td>`, vpAc: `<td class="px-chg">${pxChgPill(o, 'vpAc')}</td>`,
  };
  return PX_RCOLS.filter(x => pxShown(x[0])).map(x => c[x[0]]).join('');
}
/** The children of an opened parent: biggest sellers in the shown dates first, cut to the chosen count. */
// { kids, total } for an opened parent.
function pxKids(e, ctx) {
  const all = e.asins.map(a => ({ key: a, asins: [a], title: wTitle(a) }))
    .filter(k => k.key !== e.key || e.asins.length > 1)
    .map(k => Object.assign(k, { st: Object.assign(pxRowStats(k.asins, ctx), { brand: e.brand }) }))
    .sort((a, b) => (b.st.rev || 0) - (a.st.rev || 0));
  const n = pxKidLimit(e.key);
  return { kids: n ? all.slice(0, n) : all, total: all.length };
}
/** The "showing 10 of 246 sizes · 10 20 50 100 All" line under an opened parent. */
// That line as a table row, or '' when every size fits.
function pxKidBar(e, total) {
  if (total <= PX_KID_STEPS[0]) return '';
  const n = pxKidLimit(e.key), shown = n ? Math.min(n, total) : total;
  return `<tr class="px-kidbar"><td colspan="99"><div class="px-kidbar-in"><span>Showing <b>${shown}</b> of ${total} sizes, best sellers first</span>`
    + '<div class="px-seg px-segsm" role="group" aria-label="How many sizes">'
    + PX_KID_STEPS.filter(s => !s || s < total)
      .map(s => `<button data-pxkn="${pxEsc(e.key)}|${s}" aria-pressed="${n === s}">${s || 'All'}</button>`).join('')
    + '</div></div></td></tr>';
}
// The Range report table: group header, column header, the All row, then the rows (opened parents with their sizes).
// "Why did it move?" under its product's row: one cell across the table, its content held to the visible width.
function pxWhyRow(e, ctx) {
  if (!PX.why || PX.why.at !== 'table' || PX.why.anchor !== e.key) return '';
  return `<tr class="pw-row"><td colspan="99" class="l"><div class="pw-stick">${pwDrawer(ctx)}</div></td></tr>`;
}
// The All products row's words: ONE COUNT (22 Dec 2026, Palak ma'am), the active parents and the active children in view: the
// families of today's catalogue and the ASINs under them. How many of them sold (pxSold), and what is in the totals but not in the
// count (stand-alone, discontinued, inactive or deleted listings), is in the row's tip; the second is behind the table's (i) too.
const pxLive = ctx => ctx.found.filter(e => !e.old && !e.solo && !e.disc);
const pxFams = es => (PX.level === 'child' ? new Set(es.map(e => e.brand + '|' + (e.parent || e.key))).size : es.length);
function pxCount(ctx) {
  const live = pxLive(ctx);
  return { par: pxFams(live), kid: live.reduce((n, e) => n + e.asins.length, 0) };
}
// How many of them sold at least one unit in the dates in view: "sold in these dates: 40 parents, 212 children", or '' with no figures.
function pxSold(ctx) {
  if (!ctx.span || ctx.span.src === 'none') return '';
  const sold = a => pxQuickU(a, ctx.span) > 0, live = pxLive(ctx);
  const par = pxFams(live.filter(e => e.asins.some(sold))), kid = live.reduce((n, e) => n + e.asins.filter(sold).length, 0);
  return `sold in these dates: ${par.toLocaleString('en-US')} parent${par === 1 ? '' : 's'}, ${kid.toLocaleString('en-US')} child${kid === 1 ? '' : 'ren'}`;
}
// "5 stand-alone listings · discontinued: 6 ASINs in 2 families · 41 inactive or deleted listings", or ''.
function pxNotCounted(ctx) {
  const solo = ctx.found.filter(e => e.solo).length, old = ctx.found.filter(e => e.old).reduce((n, e) => n + e.asins.length, 0);
  // Discontinued: ASINs and families, both named (a row is a family at parent level, an ASIN at child level).
  const dRows = ctx.found.filter(e => e.disc);
  const disc = dRows.reduce((n, e) => n + e.asins.length, 0);
  const dFam = PX.level === 'child' ? new Set(dRows.map(e => e.brand + '|' + (e.parent || e.key))).size : dRows.length;
  return [solo ? `${solo.toLocaleString('en-US')} stand-alone listing${solo === 1 ? '' : 's'}` : '', disc ? `discontinued: ${pxDiscTxt(disc, dFam)}` : '',
    old ? `${old.toLocaleString('en-US')} inactive or deleted listing${old === 1 ? '' : 's'}` : '']
    .filter(Boolean).join(' · ');
}
function pxAllLabel(ctx) {
  const c = pxCount(ctx), more = pxNotCounted(ctx), sold = pxSold(ctx), n = (v, one, many) => `${v.toLocaleString('en-US')} active ${v === 1 ? one : many}`;
  const tip = [sold ? 'Of these, ' + sold : '', more ? 'Also in these totals, not in the count: ' + more : ''].filter(Boolean).join('. ');
  return `<span class="px-all"${tip ? ` title="${pxEsc(tip)}"` : ''}>All products <small class="px-allold">${n(c.par, 'parent', 'parents')} · ${n(c.kid, 'child', 'children')}</small></span>`;
}
// The small line under a column's name: why Sessions can be empty.
const pxColSub = (k, whole, tot) => ((k === 'se' || k === 'usp') && !whole && !(tot && tot.seAmz) ? 'whole weeks only' : '');
// Over how many days after the click a Sponsored Products figure counts its sales — the All row takes the console's 7 days
// (pxAmzOver), the product rows the per-product report's 30 days. In the column's tip and behind the table's (i) (22 Dec 2026).
const PX_7V30 = ['adSales', 'adO', 'acos', 'roas', 'cr', 'os', 'op'];
const pxColTip = (k, tot) => PX_TIPS[k] + (PX_7V30.includes(k) && tot && tot.adAmz ? '. All products: sales within 7 days of the click; the rows: within 30 days' : '');
function pxRangeTable(rows, ctx, tot) {
  const sku = PX.level === 'child', vis = PX_RCOLS.filter(x => pxShown(x[0]));
  PX_SHMAX = Math.max(0, ...rows.map(e => e.st.sh || 0));
  PX_REVMAX = Math.max(0, ...rows.map(e => (e.st.has && e.st.rev) || 0));
  // --- build table: header ---
  // Group labels over the visible columns only; PX_RCOLS is already in group order, so spans line up. The six main figures
  // need none (22 Dec 2026): the line under the table says whose ad figures they are.
  const grp = pxSetNow() === 'main' ? '' : '<tr class="px-grp"><th class="l stick"></th>' + (sku ? '<th></th>' : '')
    + PX_GROUPS.map(([g, ks]) => {
      const n = ks.filter(pxShown).length;
      const cls = /^Sponsored/.test(g) ? 'ads' : /^Organic/.test(g) ? 'organic' : (g || 'none').toLowerCase();   // the CSS keys
      return n ? `<th colspan="${n}" class="px-g-${cls}">${g ? `<span>${g}</span>` : ''}</th>` : '';
    }).join('') + '</tr>';
  // Sessions say WHY they are empty, under their own header, instead of a column of dashes nobody can explain.
  const whole = pxWholeWeeks(ctx.span);
  const head = grp + '<tr>' + pxTh('Product', 't', 'l stick', '', '', pxI('table', 'The table', pxTableInfo(ctx, tot))) + (sku ? pxTh('SKU', 'sku', 'l') : '')
    + vis.map(x => (x[0] === 'tr' ? `<th class="px-th-tr" title="${pxEsc(PX_TIPS.tr)}">8-week trend</th>`
      : pxTh(PX_HEAD[x[0]] || x[1], x[0], '', pxColSub(x[0], whole, tot), pxColTip(x[0], tot)))).join('')
    + '</tr>';
  // --- build table: the All row and the body ---
  const totRow = `<tr class="px-total"><td class="l stick">${pxAllLabel(ctx)}</td>${sku ? '<td></td>' : ''}${pxRangeCells(tot, true, { asins: ctx.found.flatMap(x => x.asins) })}</tr>`;
  const body = rows.map(e => {
    const fall = !e.disc && !e.old && e.st.vp != null && e.st.vp <= -30;
    const cls = [fall ? 'px-fall' : '', e.disc ? 'px-discrow' : ''].filter(Boolean).join(' ');
    let h = `<tr${cls ? ` class="${cls}"` : ''}><td class="l stick">${pxProd(e)}</td>${sku ? `<td class="l px-sku">${pxEsc(e.sku)}</td>` : ''}${pxRangeCells(e.st, false, e)}</tr>`;
    if (!sku && PX.open.has(e.key) && e.asins.length > 1) {
      const { kids, total } = pxKids(e, ctx);
      h += kids.map(k => `<tr class="px-child"><td class="l stick">${pxProd(k, true)}</td>${pxRangeCells(k.st, false, k)}</tr>`).join('')
        + pxKidBar(e, total);
    }
    return h + pxWhyRow(e, ctx);
  }).join('');
  return `<table class="px-tbl${vis.length > 8 ? ' px-many' : ''}"><thead>${head}</thead><tbody>${totRow}${body || `<tr><td class="l px-dim" colspan="99">Nothing matches.</td></tr>`}</tbody></table>`;
}
// The Columns by date table: one column per date range showing the chosen metric as a figure and a bar, plus the change.
function pxColTable(rows, ctx) {
  const sku = PX.level === 'child', cs = ctx.cols, m = PX.metric, today = pxToday();
  const hue = m === 'tacos' || m === 'acos' ? 'var(--bad)'
    : m === 'spend' ? 'var(--px-ads)'
    : m === 'op' || m === 'ou' ? 'var(--px-org)'
    : 'var(--brand)';
  // --- build table: header ---
  const head = '<tr>' + pxTh('Product', 't', 'l stick', '', '', pxI('table', 'The table', pxTableInfo(ctx))) + (sku ? pxTh('SKU', 'sku', 'l') : '')
    + cs.map((c, k) => {   // (a date header wraps between its two days, never inside one)
      const live = c.hi >= today, d = pxLen(c.lo, c.hi);
      return pxTh(pxColLabel(c.lo, c.hi).split(' – ').map(x => `<span class="px-nb">${x}</span>`).join(' – '), 'c:' + k, live ? 'px-part' : '',
        c.src === 'none' ? 'no data' : live ? 'so far' : d === 1 ? '1 day' : d + ' days');
    }).join('')
    + (cs.length > 1 ? pxTh('vs column before', 'chg', '', 'last full column') : '') + '</tr>';
  // --- one row: the figures, their bars, and the change ---
  const row = (e, cls, kid) => {
    // The total row's orders are the account's UNIQUE orders, never its products' orders added up.
    const vals = cs.map(c => (e.total ? pxTotStats(e.asins, c) : pxStats(e.asins, c))[m]);
    const mx = Math.max(0, ...vals.filter(v => v != null));
    const cells = vals.map((v, k) => {
      const w = v == null ? 0
        : pxIsPct(m) ? (m === 'tacos' ? Math.min(v, 50) * 2 : Math.min(v, 100))
        : mx ? v / mx * 100 : 0;
      return `<td class="px-wk${cs[k].hi >= today ? ' px-part' : ''}${PX.anim ? ' px-cin" style="animation-delay:' + k * 26 + 'ms"' : '"'}>`
        + `<div class="px-cb"><span>${pxFmtM(m, v)}</span><i style="background:${hue};width:${(Math.max(w, 3) * 0.56).toFixed(1)}px"></i></div></td>`;
    }).join('');
    let chg = '';
    if (cs.length > 1) {
      const c = pxChange(e, ctx);
      chg = '<td>' + (c ? pkMove(c.v, { pts: !!c.pt, good: pxGood(m), cls: PX_DL }) : '<span class="px-dim">—</span>') + '</td>';
    }
    const first = cls === 'px-total'
      ? pxAllLabel(ctx)
      : pxProd(e, kid);
    return `<tr${cls ? ` class="${cls}"` : ''}><td class="l stick">${first}</td>${sku ? `<td class="l px-sku">${cls === 'px-total' ? '' : pxEsc(e.sku || '')}</td>` : ''}${cells}${chg}</tr>`;
  };
  // --- the All row and the body ---
  const allAsins = ctx.found.flatMap(e => e.asins);
  const body = rows.map(e => {
    let h = row(e);
    if (!sku && PX.open.has(e.key) && e.asins.length > 1) {
      const { kids, total } = pxKids(e, ctx);
      h += kids.map(k => row(k, 'px-child', true)).join('') + pxKidBar(e, total);
    }
    return h + pxWhyRow(e, ctx);
  }).join('');
  return `<table class="px-tbl px-dtbl${cs.length > 8 ? ' px-many' : ''}"><thead>${head}</thead><tbody>${row({ asins: allAsins, total: true }, 'px-total')}${body || `<tr><td class="l px-dim" colspan="99">Nothing matches.</td></tr>`}</tbody></table>`;
}

// The Pick dates pop-up (From / To, Apply), drawn from PX.draft.
// The whole-week ranges: quick picks in the Custom pop-up too, beside their buttons in the date row (22 Dec 2026: the layout puts
// the row's less used ranges under one More button, runtime/ppc-layout.js PX_MORE).
const PX_WEEKPICKS = ['lwk', 'w4', 'w13'];
function pxDatePop() {
  // No lower limit: older dates work as whole Sunday–Saturday weeks, and the page says so when they are not.
  const d = PX.draft, t = pxToday(), max = sdShift(t, -1);
  // Quick picks: whole Sunday–Saturday weeks — the ranges where Sessions and Unit session % fill in.
  const picks = PX_WEEKPICKS.map(k => {
    const [lo, hi] = PX_DATES[k][1](t);
    return `<button class="px-preset px-qp" data-pxdk="${k}" aria-pressed="${PX.dkey === k}"><b>${PX_DATES[k][0]}</b><small>${pxEsc(pxFmtRange(lo, hi))}</small><em>with sessions</em></button>`;
  }).join('');
  return '<div class="px-pop px-dpop" style="left:16px" role="dialog" aria-label="Pick dates">'
    + `<div class="px-pop-h"><b>Pick dates</b><span>${WDAY.from ? 'Any day from ' + pxEsc(pxDM(WDAY.from)) + ', whole weeks before' : ''}</span></div>`
    // the sales calendar first (ads/ads-cal.js, drawn by pxCalDraw): click a day or drag over several; the two boxes stay for typing
    + '<div class="px-dgrid"><div class="px-dcal"><div id="pxCal"></div></div><div class="px-dside">'
    + '<div class="px-dsec">Whole weeks</div>'
    + `<div class="px-presets px-qps">${picks}</div>`
    + '<div class="px-dsec">Your own dates</div>'
    + `<div class="px-drow"><label><span>From</span><input class="px-inp" type="date" id="pxFrom" max="${max}" value="${d.lo}"></label>`
    + `<span class="px-darr" aria-hidden="true">→</span><label><span>To</span><input class="px-inp" type="date" id="pxTo" max="${max}" value="${d.hi}"></label></div>`
    + `<div class="px-dcmp" aria-live="polite">${pxDateLiveHtml(d.lo, d.hi)}</div></div></div>`
    + '<div class="px-pop-f"><button class="px-btn" data-px="cancel">Cancel</button><button class="px-btn px-dark" data-px="applydate">Apply</button></div></div>';
}
// The sales calendar in the pop-up, on the dates being picked (PX.draft): a pick fills the two boxes; Apply shows them.
function pxCalDraw() {
  const host = $('pxCal');
  if (!host) return;
  acalInto(host, {
    brand: () => PX.brand,
    get: () => ({ from: PX.draft.lo <= PX.draft.hi ? PX.draft.lo : PX.draft.hi, to: PX.draft.lo <= PX.draft.hi ? PX.draft.hi : PX.draft.lo }),
    set: (a, z) => {
      PX.draft.lo = a;
      PX.draft.hi = z;
      if ($('pxFrom')) $('pxFrom').value = a;
      if ($('pxTo')) $('pxTo').value = z;
      pxDateLive(true);
    },
  });
}
// What the dates being typed will show and what they will be compared with — redrawn as From / To change.
function pxDateLiveHtml(a, b) {
  if (!a || !b) return '<span class="px-dim">Pick a From and a To date.</span>';
  const lo = a <= b ? a : b, hi = a <= b ? b : a, n = pxLen(lo, hi), t = pxToday();
  const plo = sdShift(lo, n === 1 ? -7 : -n), phi = n === 1 ? plo : sdShift(lo, -1);
  const whole = wKeyOfDate(lo) === lo && wKeyOfDate(sdShift(hi, 1)) === sdShift(hi, 1) && hi < t;
  const old = WDAY.from && lo < WDAY.from;
  const row = (k, v) => `<span><small>${k}</small><b>${v}</b></span>`;
  return row('You will see', `${pxEsc(pxFmtRange(lo, hi))} · ${n} day${n === 1 ? '' : 's'}`)
    + row('Compared with', hi >= t ? 'nothing until today is over' : `${pxEsc(pxFmtRange(plo, phi))} · ${n === 1 ? 'last week' : `the ${n} days before`}`)
    + `<span class="px-dnote">${whole ? '✓ Whole Sunday–Saturday weeks: Sessions and Unit session % fill in.' : 'Sessions and Unit session % stay empty — they exist only for whole Sunday–Saturday weeks.'}`
    + (old ? ` Before ${pxEsc(pxDM(WDAY.from))} only whole weeks can be shown.` : '') + '</span>';
}
// (typed in the boxes: the calendar shows them too; from the calendar itself: it already does)
function pxDateLive(own) {
  const el = document.querySelector('#panePpcn .px-dcmp');
  if (el) el.innerHTML = pxDateLiveHtml(PX.draft.lo, PX.draft.hi);
  if (!own) adsKit(() => pxCalDraw());
}
// The Set up columns pop-up (presets, number of columns, days in each, last column's end, Apply), drawn from PX.draft.
function pxColsPop() {
  const d = PX.draft;
  return '<div class="px-pop" style="left:16px" role="dialog" aria-label="Set up columns">'
    + '<div class="px-pop-h"><b>Set up columns</b><span>Each column adds up its days</span></div>'
    + '<div class="px-presets">'
    + PX_COLP.map(p => `<button class="px-preset" data-pxcp="${p[0]}" aria-pressed="${d.preset === p[0]}">${p[1]}</button>`).join('') + '</div>'
    + `<div class="px-frow"><span>Number of columns</span><div class="px-step"><button data-pxdn="-1" aria-label="Fewer columns">−</button><b>${d.n}</b><button data-pxdn="1" aria-label="More columns">+</button></div></div>`
    + '<div class="px-frow"><span>Days in each column</span><div class="px-tb"><div class="px-seg px-segsm">'
    + [1, 7, 14, 30].map(n => `<button data-pxdl="${n}" aria-pressed="${!(d.preset === 'month' || d.preset === 'lmonth') && d.len === n}">${n}</button>`).join('')
    + `</div><input class="px-inp px-num" type="number" id="pxLenIn" min="1" max="90" value="${d.len}" aria-label="Days in each column"></div></div>`
    + `<div class="px-frow"><span>Last column ends on</span><input class="px-inp" type="date" id="pxEndIn" max="${sdShift(pxToday(), -1)}" value="${d.end || pxDefEnd(d)}"></div>`
    + '<div class="px-note">Whole Sunday–Saturday weeks (13 / 26 weeks) also fill Sessions and Unit session %.</div>'
    + '<div class="px-pop-f"><button class="px-btn" data-px="cancel">Cancel</button><button class="px-btn px-dark" data-px="applycols">Apply</button></div></div>';
}
// The Show columns pop-up: one checkbox per range-report column, Show all, Done.
function pxShowPop() {
  return '<div class="px-pop" style="right:16px" role="dialog" aria-label="Show columns">'
    + '<div class="px-pop-h"><b>Show columns</b><span>Product is always shown</span></div>'
    + '<div class="px-colgrid">'
    + PX_RCOLS.map(x => `<label class="px-chk"><input type="checkbox" data-pxhide="${x[0]}"${pxShown(x[0]) ? ' checked' : ''}> ${x[1]}</label>`).join('') + '</div>'
    + '<div class="px-pop-f"><button class="px-btn" data-px="showall">Show all</button>'
    + '<button class="px-btn px-dark" data-px="cancel">Done</button></div></div>';
}

/* ORDER ITEMS AND UNITS FROM ONE SNAPSHOT (30 Nov audit: Today read 784 order items and 571 units — impossible, an order item
 * is at least one unit). The two came from two reads of the Orders workbooks taken at different times: units (and sales) from
 * the main nightly's per-day cache (dailyAsin), order items from the second worker's (v2_dailyAsin), which runs after the main
 * nightly's heavy phases — hours later on a day still running, so it had seen more of today's orders. Both skip cancelled and
 * MCF lines the same way, so a finished day agrees. Whenever the two reads differ, the order items stand beside the units of
 * their own read (o.oU), and the line says so (the Units box; on the period cards until 23 Dec 2026).
 * { txt: "784 order items", or "784 order items of 802 units" when the reads differ; tip: why, or '' }. */
function pxOrderPair(o, live) {
  const txt = `${pxN(o.o)} order items`;
  if (!o.has || o.o == null || o.oU == null || o.oU < o.o || Math.round(o.oU) === Math.round(o.u)) return { txt, tip: '' };
  const at = s => (s ? ` (read ${String(s).replace(/^\d{4}-/, '')})` : '');
  return { txt: `${txt} of ${pxN(o.oU)} units`, tip: `The order items and the ${pxN(o.oU)} units beside them come from the same read of the Orders workbooks${at(PXN.oAt)}. The sales, and the units above and in the table, `
    + `come from the nightly's earlier read${at(WDAY.at)}: ${pxN(o.u)} units then.${live ? ' The day is still running, so the two reads differ until it is over.' : ''}` };
}
// Units of one ASIN over a plan, straight off the store the plan names.
function pxQuickU(a, p) {
  if (!p || p.src === 'none') return 0;
  const st = p.src === 'day' ? (WDAY.rows[a] || {}).days : (WEEKLY.rows[a] || {}).weeks;
  if (!st) return 0;
  let u = 0;
  p.keys.forEach(k => { if (st[k]) u += st[k].u || 0; });
  return u;
}
/* DISCONTINUED IN ONE UNIT (30 Nov audit: the brand card said 6, the table 2 — the card counted ASINs, the table its rows,
 * which at parent level are families): the ASINs AND the families they make up. */
const pxDiscTxt = (asins, fams) => `${asins.toLocaleString('en-US')} ASIN${asins === 1 ? '' : 's'} in ${fams.toLocaleString('en-US')} famil${fams === 1 ? 'y' : 'ies'}`;

/* ---------- the trend chart: the Ad Console's chart, for the products in view ----------
 * Same look as the Ad Console (placement.js tChart) and the same classes, so the two read as one family: ad spend
 * as a bar in the accent, TACoS as the orange line on its own % scale. What this page adds is the split: each
 * sales bar is organic sales (green, bottom) under ad sales (amber, top) — the one question this page exists
 * for. A bar whose ad report is not in yet (today) stays one plain grey bar rather than a guessed split. */
let PX_CH = { key: '', s: null, g: '' };     // the series drawn last, kept while nothing it depends on changes
// The bars for this view: { g: 'day' | 'week' | 'cols' | 'none', b: [{ lo, hi, plan, on }] } — on = inside
// the dates chosen; the others are context, drawn faded.
function pxChartBuckets(ctx) {
  if (PX.mode === 'cols') return { g: 'cols', b: ctx.cols.map(c => ({ lo: c.lo, hi: c.hi, plan: c, on: true })) };
  const sp = ctx.span, t = pxToday();
  if (sp.src === 'none') return { g: 'none', b: [] };
  const L = pxLen(sp.lo, sp.hi);
  // Days need the per-day store and stay readable up to about two months of bars; weeks otherwise.
  const dayOk = sp.src === 'day' && L <= 62;
  const g = PX.cgran === 'week' || !dayOk ? 'week' : PX.cgran === 'day' ? 'day' : (L <= 45 ? 'day' : 'week');
  const out = [];
  if (g === 'day') {
    // A short range gets the fortnight before it as context, so "Yesterday" is one bar among fourteen.
    let lo = L < 14 ? sdShift(sp.hi, -13) : sp.lo;
    if (WDAY.from && lo < WDAY.from) lo = WDAY.from;
    for (let d = lo; d <= sp.hi; d = sdShift(d, 1)) out.push({ lo: d, hi: d, plan: pxPlan(d, d), on: d >= sp.lo });
  } else {
    // Whole Sunday–Saturday weeks (the running one up to today), at least eight, never past the 26 stored.
    const last = wKeyOfDate(sp.hi), n = Math.min(26, Math.max(8, Math.round(pxLen(wKeyOfDate(sp.lo), sp.hi) / 7)));
    for (let k = n - 1; k >= 0; k--) {
      const lo = sdShift(last, -7 * k), hi0 = sdShift(lo, 6), hi = hi0 < t ? hi0 : t;
      out.push({ lo, hi, plan: pxPlan(lo, hi), on: hi >= sp.lo && lo <= sp.hi });
    }
  }
  return { g, b: out };
}
// The chart's series for the ASINs in view: one entry per bar, with sales, ad sales, organic, spend and TACoS.
function pxSeries(asins, ctx) {
  const { g, b } = pxChartBuckets(ctx);
  const key = [g, PX.mode, PX.brand, PX.level, PX.q, PX.dkey, PX.lo, PX.hi, JSON.stringify(PX.pc), asins.length,
    WDAY.at, WEEKLY.at, WEEKLY.adAt, PXN.run, pxAdEndView(), b.map(x => x.lo + x.hi + (x.on ? 1 : 0)).join()].join('|');
  if (PX_CH.key === key) return PX_CH;
  const today = pxToday();
  /* ONE PASS over the stores, not pxStats per bar: 30 bars × 3,700 sizes through pxSumAsin tripled the time of a
   * redraw. The chart needs only sales, spend and ad sales, which simply add up — the orders / ad-units / sessions
   * gap rules pxSumAsin applies are about figures the chart never draws. Same store per bar as pxPlan picks. */
  const acc = b.map(() => ({ u: 0, rev: 0, spend: null, adSales: null, cl: null, adO: null, has: false, revA: 0, uA: 0 }));
  // cov: this day / week is inside what the ad report covers for the ASIN's brand (organic and TACoS use only those).
  const add = (o, c, cov) => {
    o.has = true;
    o.u += c.u || 0;
    o.rev += c.rev || 0;
    if (cov) {
      o.revA += c.rev || 0;
      o.uA += c.u || 0;
    }
    if (c.spend != null) o.spend = (o.spend || 0) + c.spend;
    if (c.adSales != null) o.adSales = (o.adSales || 0) + c.adSales;
  };
  const look = pxLookup(), endV = pxAdEndView();
  asins.forEach(a => {
    const days = (WDAY.rows[a] || {}).days, weeks = (WEEKLY.rows[a] || {}).weeks;
    const end = pxAdEnd((WEEKLY.rows[a] || {}).brand || (look[a] || {}).brand);
    b.forEach((x, i) => {
      const p = x.plan;
      if (p.src === 'day' && days) p.keys.forEach(k => { if (days[k]) add(acc[i], days[k], !end || k <= end); });
      else if (p.src === 'week' && weeks) p.keys.forEach(k => { if (weeks[k]) add(acc[i], weeks[k], !end || sdShift(k, 6) <= end); });
    });
  });
  const s = b.map((x, i) => {
    const o = pxDerive(acc[i]);
    return { lo: x.lo, hi: x.hi, on: x.on, part: x.hi >= today, adTo: endV && x.hi > endV && x.lo <= endV ? endV : '', none: x.plan.src === 'none',
      rev: o.has ? o.rev : null, adSales: o.has ? o.adSales : null, os: o.has ? o.os : null, op: o.has ? o.op : null,
      spend: o.has ? o.spend : null, tacos: o.has ? o.tacos : null, acos: o.has ? o.acos : null,
      roas: o.has ? o.roas : null, u: o.has ? o.u : null };
  });
  PX_CH = { key, s, g };
  return PX_CH;
}
// The label of one bar: "Nov 3" for a day, "Nov 1–7" for a week or a column.
const pxBarLabel = (x, g) => (g === 'day' ? pxMD(x.lo) : pxColLabel(x.lo, x.hi));
// The chart's SVG, sized to the pane: stacked organic / ad sales, ad spend beside it, TACoS line, two axes.
function pxChartSvg(ch, width) {
  const s = ch.s, g = ch.g, n = s.length;
  if (!n) return '';
  const W = Math.max(560, Math.round(width)), H = 236, padL = 64, padR = 50, padT = 16, padB = 30;
  const iw = W - padL - padR, ih = H - padT - padB;
  // A round step on the money scale (15k, 20k, 100k …), so the four grid lines land on readable figures.
  const raw = Math.max(1, ...s.map(x => Math.max(x.rev || 0, x.spend || 0))) / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const maxM = 4 * mag * [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(f => f * mag >= raw);
  const maxP = Math.max(10, Math.ceil(Math.max(0, ...s.map(x => x.tacos || 0)) / 5) * 5);
  const sw = iw / n, bw = Math.min(30, Math.max(3, sw * 0.42)), sbw = Math.max(2, bw * 0.55);
  const cx = i => padL + (i + 0.5) * sw;
  const yM = v => padT + ih - (v / maxM) * ih, yP = v => padT + ih - (v / maxP) * ih;
  const money = v => (v >= 1000 ? '$' + (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : '$' + Math.round(v));
  let h = '';
  // --- grid and the two axes ---
  for (let i = 0; i <= 4; i++) {
    const y = padT + ih - (i / 4) * ih;
    h += `<line class="ck-gl ad-ch-grid" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}"/>`
      + `<text class="ad-ch-axis" x="${padL - 10}" y="${y + 4}" text-anchor="end">${money(maxM * i / 4)}</text>`
      + `<text class="ad-ch-pct" x="${W - padR + 10}" y="${y + 4}">${(maxP * i / 4).toFixed(0)}%</text>`;
  }
  // --- the bars: organic under ad sales (or one grey bar when the split is not known), spend beside ---
  s.forEach((x, i) => {
    const op = x.on ? '' : ' px-ch-ctx', base = padT + ih;
    const left = cx(i) - (bw + sbw + 2) / 2;
    if (x.rev != null) {
      if (x.adSales != null) {
        const ad = Math.min(x.adSales, x.rev), org = Math.max(0, x.rev - ad);
        h += `<rect class="px-ch-org${op}" x="${left}" y="${yM(org)}" width="${bw}" height="${Math.max(0, base - yM(org))}" rx="2"/>`
          + `<rect class="px-ch-ad${op}" x="${left}" y="${yM(org + ad)}" width="${bw}" height="${Math.max(0, yM(org) - yM(org + ad))}" rx="2"/>`;
      } else {
        h += `<rect class="ad-ch-sales${op}${x.part ? ' px-ch-part' : ''}" x="${left}" y="${yM(x.rev)}" width="${bw}" height="${Math.max(0, base - yM(x.rev))}" rx="2"/>`;
      }
    }
    if (x.spend != null) {
      h += `<rect class="ad-ch-spend${op}" x="${left + bw + 2}" y="${yM(x.spend)}" width="${sbw}" height="${Math.max(0, base - yM(x.spend))}" rx="1.5"/>`;
    }
  });
  // --- TACoS: a line that breaks over a gap rather than diving to zero ---
  let path = '', on = false;
  s.forEach((x, i) => {
    if (x.tacos == null) {
      on = false;
      return;
    }
    path += (on ? ' L' : ' M') + cx(i).toFixed(1) + ' ' + yP(x.tacos).toFixed(1);
    on = true;
  });
  h += `<path class="ad-ch-tacos" d="${path}" fill="none" stroke-width="2"/>`;
  s.forEach((x, i) => {
    if (x.tacos != null) h += `<circle class="ad-ch-dot${x.on ? '' : ' px-ch-ctx'}" cx="${cx(i)}" cy="${yP(x.tacos)}" r="${n > 40 ? 2 : 3}"/>`;
  });
  // --- labels, thinned so they never overlap; the hover targets, one per bar ---
  const step = Math.max(1, Math.ceil(n / Math.floor(iw / (g === 'day' ? 52 : 84))));
  s.forEach((x, i) => {
    if ((n - 1 - i) % step === 0) {
      h += `<text class="ad-ch-label${x.on ? ' px-ch-lon' : ''}" x="${cx(i)}" y="${H - 9}" text-anchor="middle">${pxEsc(pxBarLabel(x, g))}</text>`;
    }
    h += `<rect class="px-ch-hit" data-pxpt="${i}" x="${padL + i * sw}" y="${padT}" width="${sw}" height="${ih}"/>`;
  });
  ch.geo = { W, at: cx };   // for the hover tip (pxChartWire)
  return `<svg class="px-ch-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Sales split into organic and ad sales, ad spend and TACoS">${h}</svg>`;
}
// The hover card for bar i of the chart drawn last: the dates, then every series of the chart (page-kit.js pkTipHtml — the
// same tip as Overview's): sales, organic, SP ad sales, SP ad spend, SP TACoS and SP ACoS, a missing one as "no data".
function pxChartTip(i) {
  const x = PX_CH.s && PX_CH.s[i];
  if (!x) return '';
  const when = (x.lo === x.hi ? new Date(x.lo + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) + ' ' + pxFmtRange(x.lo, x.hi) : pxFmtRange(x.lo, x.hi))
    + (x.part ? ' · so far' : '');
  const none = x.none || x.rev == null, v = (val, f) => (none || val == null ? null : f(val));
  const note = none ? 'No figures stored for these dates.'
    : x.adSales == null ? 'Ad report not in yet — the split arrives with tonight’s run.'
    : x.adTo ? `Ads to ${pxDM(x.adTo)}: organic and TACoS use only the days with ads.`
    : x.roas != null ? `SP ROAS ${pxX(x.roas)}` : '';
  return pkTipHtml(when, [
    { c: 'color-mix(in srgb,var(--ink) 22%,var(--card))', t: 'Sales', v: v(x.rev, pxMoney), sq: true },
    { c: 'var(--px-org)', t: 'Organic', v: v(x.os, o => pxMoney(o) + (x.op != null ? ' · ' + pxPct(x.op) : '')), sq: true },
    { c: 'var(--px-ads)', t: 'SP ad sales', v: v(x.adSales, pxMoney), sq: true },
    { c: 'var(--brand)', t: 'SP ad spend', v: v(x.spend, pxMoney), sq: true },
    { c: 'var(--act)', t: 'SP TACoS', v: v(x.tacos, pxPct) },
    { c: 'var(--act)', t: 'SP ACoS', v: v(x.acos, pxPct) }], note);
}
// The chart's hover tip and keyboard (page-kit.js pkChartWire), once the chart is on the page; the bar under it is marked.
function pxChartWire(pane) {
  const wrap = pane && pane.querySelector('.px-ch-wrap'), svg = wrap && wrap.querySelector('svg.px-ch-svg');
  const geo = PX_CH.geo, n = (PX_CH.s || []).length;
  if (!svg || !geo || !n) return;
  const hits = [...svg.querySelectorAll('.px-ch-hit')];
  pkChartWire(wrap, { svg, n, W: geo.W, at: geo.at, html: pxChartTip, label: 'Sales split into organic and ad sales, ad spend and TACoS',
    mark: i => hits.forEach((h, j) => h.classList.toggle('on', j === i)) });
}
// The chart card: heading, Day / Week, Hide, the chart and its key — or one slim line when it is hidden.
function pxChartCard(asins, ctx, label) {
  if (!PX.chart) {
    return '<div class="px-chart px-chart-off"><span class="px-chart-t">Trend</span>'
      + '<span class="px-note">Sales split into organic and ad sales, with ad spend and TACoS</span>'
      + '<span class="px-grow"></span><button class="px-btn" data-px="chart">Show chart</button></div>';
  }
  const ch = pxSeries(asins, ctx);
  const pane = $('panePpcn'), width = (pane && pane.clientWidth ? pane.clientWidth : 1200) - 34;
  const gseg = ch.g === 'cols' ? '<span class="px-lbl">One bar per column</span>'
    : '<div class="px-seg px-segsm" role="group" aria-label="Bars">'
      + [['day', 'Day'], ['week', 'Week']].map(([k, l]) => {
        const dis = k === 'day' && !(ctx.span.src === 'day' && pxLen(ctx.span.lo, ctx.span.hi) <= 62);
        return `<button data-pxgran="${k}" aria-pressed="${ch.g === k}"${dis ? ' disabled title="Day bars need dates inside the last 45 days"' : ''}>${l}</button>`;
      }).join('') + '</div>';
  const any = ch.s.some(x => x.rev != null);
  const sub = ch.g === 'week' ? 'Whole Sunday–Saturday weeks; the weeks you picked are solid, the rest faded'
    : ch.g === 'day' ? 'Day by day; the days you picked are solid, the fortnight before them faded'
    : 'One bar per column of the table';
  const c = pxCmp(ctx), bars = ch.s || [];
  const solid = bars.filter(x => x.on), faded = bars.filter(x => !x.on);
  const rng = xs => (xs.length ? pxFmtRange(xs[0].lo, xs[xs.length - 1].hi) : '');
  const note = `<p>Sales of ${pxWhoTxt(ctx)}, ${ch.g === 'day' ? 'one bar per day' : ch.g === 'week' ? 'one bar per Sunday–Saturday week' : 'one bar per column of the table'}.</p><ul>`
    + '<li><b>Green</b> (bottom) — organic sales, with no ad click.</li><li><b>Amber</b> (on top) — ad sales, credited to an ad click. Green + amber = all sales.</li>'
    + '<li><b>Grey</b> — sales whose ad split is not in yet (today: ads arrive with tonight\'s run).</li><li><b>Blue</b> — ad spend, beside each sales bar, same $ scale (left).</li>'
    + '<li><b>Orange line</b> — TACoS = ad spend ÷ all sales, on the % scale on the right.</li></ul>'
    + (ch.g === 'cols' ? '' : `<p><b>Solid</b> bars are the dates you picked${solid.length ? ' (' + pxEsc(rng(solid)) + ')' : ''}; <b>faded</b> bars${faded.length ? ' (' + pxEsc(rng(faded)) + ')' : ''} are the time before them, drawn for context only. The chart does not compare two periods — it shows the shape; the % comparisons (${c.p ? 'against ' + pxEsc(c.p) : 'none now'}) are in the totals and the table.</p>`)
    + '<p>Hover a bar for its exact figures (or Tab to the chart and use the arrow keys). Day / Week changes the bars; Hide folds the chart away.</p>';
  return `<div class="px-chart"><div class="px-chart-h"><div><span class="px-chart-t">Trend${pxI('chart', 'The trend chart', note)}</span>`
    + `<span class="px-note">${pxEsc(label)} · ${sub}</span></div>`
    + `<div class="px-tb">${gseg}<button class="px-btn px-btn-q" data-px="chart" title="Hide the chart">Hide</button></div></div>`
    + (any ? `<div class="px-ch-wrap">${pxChartSvg(ch, width)}</div>`
      : '<div class="px-empty">No figures for these dates.</div>')
    + '<div class="px-ch-key"><span><i class="px-key px-key-org"></i>Organic sales (incl. SB / SD)</span><span><i class="px-key px-key-ad"></i>SP ad sales</span>'
    + '<span><i class="px-key ad-key-sales"></i>Sales, ad split not in yet</span><span><i class="px-key ad-key-spend"></i>SP ad spend</span>'
    + '<span><i class="px-key ad-key-tacos"></i>SP TACoS (right scale)</span></div></div>';
}

/* ---------- what moved: the old tab's alerts, for the level, brand and search in view ----------
 * The same tests (W_ALERT) as the old tab's "Alerts — what moved against you last week", read from the same weekly
 * store — but for ONE finished week against the week before it, picked from the last four, rather than every pair of
 * weeks in the grid at once. The main cause comes from "Why did it move?" (pwMain), not the old wCause. */
// The last four FINISHED Sunday weeks, newest first.
const pxAlertWeeks = () => [1, 2, 3, 4].map(i => sdShift(wKeyOfDate(pxToday()), -7 * i));
// The stored figures of a list of ASINs for one week, added up; null when none of them has a cell that week.
function pxWeekCell(asins, wk) {
  const c = {};
  let any = false;
  asins.forEach(a => {
    const x = ((WEEKLY.rows[a] || {}).weeks || {})[wk];
    if (x) {
      wAddCell(c, x);
      any = true;
    }
  });
  return any ? c : null;
}
// The alert rows for one week: every product in view whose week fell enough to look at, worst first.
function pxAlertRows(ents, wk) {
  const pw = sdShift(wk, -7), drop = (now, was) => (was > 0 ? Math.round((now - was) / was * 100) : null);
  const out = [];
  ents.forEach(e => {
    const c = pxWeekCell(e.asins, wk), p = pxWeekCell(e.asins, pw);
    if (!c || !p) return;
    const flags = [];
    const dSales = drop(c.rev || 0, p.rev || 0);
    if ((p.rev || 0) > 0 && !(c.rev > 0)) flags.push('SALES ZERO');
    else if (dSales != null && dSales <= -W_ALERT.drop) flags.push('SALES ▼' + Math.abs(dSales) + '%');
    const dSpend = drop(c.spend || 0, p.spend || 0);
    if (dSpend != null && dSpend <= -W_ALERT.drop) flags.push('SPEND ▼' + Math.abs(dSpend) + '%');
    const cOrg = wOrganic(c), pOrg = wOrganic(p), dOrg = cOrg != null && pOrg != null ? drop(cOrg, pOrg) : null;
    if (dOrg != null && dOrg <= -W_ALERT.organic) flags.push('ORGANIC ▼' + Math.abs(dOrg) + '%');
    const dSess = c.sessions != null && p.sessions != null ? drop(c.sessions, p.sessions) : null;
    if (dSess != null && dSess <= -W_ALERT.sessions) flags.push('SESSIONS ▼' + Math.abs(dSess) + '%');
    const acos = c.spend != null && c.adSales ? Math.round(c.spend / c.adSales * 100) : null;
    if (wAcosUp(c, p, e.brand)) flags.push('ACoS ' + acos + '%');      // ("went over target" is in the card's title and its ⓘ: a longer flag made the table wider than its card)
    if (!flags.length) return;
    out.push({ e, wk, c, p, flags, dSales: dSales == null ? 0 : dSales, dSpend, dOrg, dSess, acos });
  });
  return out.sort((a, b) => (a.dSales - b.dSales) || (b.p.rev || 0) - (a.p.rev || 0));
}
// The "What moved" card: under the table, folded until somebody opens it (22 Dec 2026, Palak ma'am's comments; open or shut is remembered
// in this browser, PX_MOVED_KEY). Shut, it says the week and how many products it holds; its rows are worked out once it is open.
const PX_MOVED_KEY = 'pxMovedOpen';
try { PX.moved = localStorage.getItem(PX_MOVED_KEY) === '1'; } catch (e) { /* shut */ }
function pxAlertsCard(ctx) {
  const wks = pxAlertWeeks(), wk = wks[Math.min(PX.alertWk, wks.length - 1)];
  const live = ctx.found.filter(e => !e.old && !e.disc);         // What moved leaves out discontinued and inactive
  const rows = pxAlertRows(live, wk);
  const kind = PX.level === 'child' ? ['child ASIN', 'child ASINs'] : ['product', 'products'];
  const card = body => `<details class="px-card px-flush px-alerts" id="pxMoved"${PX.moved ? ' open' : ''}><summary><span class="px-chart-t">What moved</span>`
    + `<span class="px-mvs">${pxEsc(pxFmtRange(wk, sdShift(wk, 6)))} against the week before · ${rows.length ? `${rows.length} ${kind[rows.length === 1 ? 0 : 1]} fell 30%+ or went ${pxOverTxt()} on ACoS` : 'nothing fell 30%+'}</span></summary>${body}</details>`;
  if (!PX.moved) return card('');
  const shown = PX.alertAll ? rows : rows.slice(0, 8);
  // each change coloured good or bad (pkMove): sales, organic share and sessions up are good; spend is neither
  const d = (v, good) => (v == null ? '<span class="px-dim">—</span>' : pkMove(v, { good: good == null ? 'up' : good, cls: PX_DL, dp: 0 }));
  const body = shown.map(x => {
    // The cause from the same six-way split as "Why did it move?", so the two can never disagree (12 Nov — the old
    // wCause knew nothing of Buy Box or stock and called the Reversible Quilt's lost Buy Box "conversion").
    const cz = pwMain(x.e.asins, wk);
    const org = wOrganic(x.c), op = org != null && x.c.rev ? Math.round(org / x.c.rev * 100) : null;
    return `<tr><td class="l stick">${pxProd(x.e, false, true)}</td>`
      + `<td><span class="px-dim">${pxMoney(x.p.rev)} →</span> <b>${pxMoney(x.c.rev)}</b></td><td>${d(x.dSales)}</td>`
      + `<td>${x.c.spend == null ? '<span class="px-dim">—</span>' : pxMoney(x.c.spend)} <small class="px-sm2">${x.dSpend == null ? '' : d(x.dSpend, '')}</small></td>`
      + `<td>${org == null ? '<span class="px-dim">—</span>' : pxMoney(org)}${op == null ? '' : ` <small class="px-dim">${op}%</small>`} <small class="px-sm2">${x.dOrg == null ? '' : d(x.dOrg)}</small></td>`
      + `<td>${x.c.sessions == null ? '<span class="px-dim">—</span>' : pxN(x.c.sessions)} <small class="px-sm2">${x.dSess == null ? '' : d(x.dSess)}</small></td>`
      + `<td>${x.acos == null ? '<span class="px-dim">—</span>' : pxAcos(x.acos, x.e.brand)}</td>`
      + `<td class="l">${cz ? `<span class="pw-mix-c pw-k-${cz.main}">${PW_IC[cz.main]}${PW_META[cz.main].t} <b>${Math.round(Math.abs(cz.share) * 100)}%</b></span>` : '<span class="px-dim">—</span>'} <button class="px-why" data-pxwhy="${pxEsc(x.e.key)}">Why?</button></td>`
      + `<td class="l">${x.flags.map(f => `<span class="px-flag${/ZERO|ACoS/.test(f) ? ' px-flag-bad' : ''}">${pxEsc(f)}</span>`).join('')}</td></tr>`;
  }).join('');
  const chips = wks.map((w, i) => `<button data-pxaw="${i}" aria-pressed="${w === wk}">${pxEsc(pxColLabel(w, sdShift(w, 6)))}</button>`).join('');
  /* BIGGEST FALLS AND GAINS (12 Nov): the week against the one before, in dollars, as bars that grow from the middle —
   * the products that moved the total most, whatever their percentage. Each opens "Why did it move?". */
  const mv = live.map(e => {
    const c = pxWeekCell(e.asins, wk), p = pxWeekCell(e.asins, sdShift(wk, -7));
    const a = (c && c.rev) || 0, b = (p && p.rev) || 0;
    return { e, d: a - b, pc: b ? (a - b) / b * 100 : null };
  }).filter(x => Math.abs(x.d) >= 1);
  const falls = mv.filter(x => x.d < 0).sort((a, b) => a.d - b.d).slice(0, 6);
  const gains = mv.filter(x => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 6);
  const big = Math.max(1, ...falls.concat(gains).map(x => Math.abs(x.d)));
  // (named as in the table: name and ASIN, the long title on the picture; a long title cut to its first words is the brand's name)
  const mvName = e => (PX.level === 'child' && pxSize(e.key)) || pxCalled(e);
  const mvRow = x => `<button class="px-mv${x.d < 0 ? ' px-mv-dn' : ' px-mv-up'}" data-pxwhy="${pxEsc(x.e.key)}" title="Why did it move?">`
    + `${pxPic([x.e.key].concat(x.e.asins), mvName(x.e), true, x.e.title || x.e.key)}<span class="px-mv-n">${pxEsc(mvName(x.e))} <small>${pxEsc(x.e.key)}</small></span>`
    + `<span class="px-mv-bar"><i style="--w:${(Math.abs(x.d) / big * 100).toFixed(1)}%"></i></span>`
    + `<b>${x.d < 0 ? '−' : '+'}${pxShort(Math.abs(x.d))}</b><small>${x.pc == null ? 'new' : pkMove(x.pc, { good: 'up', cls: PX_DL, dp: 0 })}</small></button>`;
  const movers = falls.length || gains.length
    ? `<div class="px-movers"><div><h4><i class="px-dot px-dot-dn"></i>Biggest falls</h4>${falls.map(mvRow).join('') || '<div class="px-dim">None</div>'}</div>`
      + `<div><h4><i class="px-dot px-dot-up"></i>Biggest gains</h4>${gains.map(mvRow).join('') || '<div class="px-dim">None</div>'}</div></div>` : '';
  const more = rows.length > 8
    ? `<div class="px-foot"><span>${shown.length} of ${rows.length} shown</span><button class="px-btn" data-px="alertall">${PX.alertAll ? 'Show fewer' : 'Show all ' + rows.length}</button></div>` : '';
  const wkTxt = pxFmtRange(wk, sdShift(wk, 6)), pwTxt = pxFmtRange(sdShift(wk, -7), sdShift(wk, -1));
  const note = `<p>Compares one finished Sunday–Saturday week, <b>${pxEsc(wkTxt)}</b>, with the week before it, <b>${pxEsc(pwTxt)}</b> — pick another of the last four weeks with the chips. Whole weeks, so sessions are in.</p>`
    + `<p><b>Biggest falls / gains</b>: the ${PX.level === 'child' ? 'child ASINs' : 'products'} whose weekly sales changed most in dollars, longest bar = biggest move; the % is the same change against the week before.</p>`
    + `<p><b>The list</b>: every one whose sales, ad spend, organic sales or sessions fell ${W_ALERT.drop}% or more, or whose SP ACoS went ${pxOverTxt()} that week (on at least $${W_ALERT.spend} of ad spend) — worst fall first. Each column is “week before → week”. <b>Main cause</b> is the biggest of the six causes in Why did it move?, with its share of the move.</p>`
    + '<p>Click any product for its breakdown, right here under this card.</p>';
  const whyHere = PX.why && PX.why.at === 'moved' ? `<div class="pw-solo pw-solo-m">${pwDrawer(ctx)}</div>` : '';
  return card(`<div class="px-hbar"><span class="px-lbl">Which week${pxI('moved', 'What moved', note)}</span>`
    + `<div class="px-seg px-segsm" role="group" aria-label="Week">${chips}</div></div>${movers}`
    + whyHere
    + (rows.length ? `<div class="px-tw px-tw-s"><table class="px-tbl px-atbl"><thead><tr><th class="l stick">Product</th><th>Sales (week before → week)</th><th>Change</th><th>SP ad spend</th><th>Organic</th><th>Sessions</th><th>SP ACoS</th><th class="l">Main cause</th><th class="l">Flags</th></tr></thead><tbody>${body}</tbody></table></div>${more}` : ''));
}

/* ---------- the notes behind the (i) buttons ----------
 * Each is worked out for what is on screen: the dates, the dates they are compared with, the brand and search. */
// The words for the dates in view and the dates they are compared with: { d, p, n, why } — p is null when there is
// nothing to compare with (today is in the dates, or nothing is stored before them).
function pxCmp(ctx) {
  const sp = ctx.span, t = pxToday();
  const d = sp && sp.lo ? pxFmtRange(sp.lo, sp.hi) : '—', n = sp && sp.lo ? pxLen(sp.lo, sp.hi) : 0;
  const pp = sp && sp.src !== 'none' && sp.hi < t ? pxPrevPlan(sp) : null;
  const p = pp && pp.src !== 'none' ? pxFmtRange(pp.lo, pp.hi) : null;
  const why = sp && sp.hi >= t ? 'the dates include today, which is not finished, so nothing is compared until it is'
    : 'nothing is stored for the days just before these, so there is nothing to compare with';
  const days = n === 1 ? '1 day' : n + ' days';
  return { d, p, n, why, days, rel: sp && sp.mon ? 'the same dates last month' : n === 1 ? 'last week' : `the ${days} before` };
}
// "compared with …" in a sentence, or why nothing is.
const pxCmpTxt = c => (c.p ? `compared with <b>${pxEsc(c.p)}</b> — ${c.rel}` : `not compared: ${c.why}`);
// Who is in view, in words.
const pxWhoTxt = ctx => (PX.brand === 'ALL' ? 'both brands' : pxEsc(BRAND_NAME[PX.brand] || PX.brand))
  + (PX.q.trim() ? `, only products matching “${pxEsc(PX.q.trim())}”` : '')
  + ` — ${ctx.found.filter(e => !e.old && !e.solo && !e.disc).length.toLocaleString('en-US')} ${PX.level === 'child' ? 'child ASINs' : 'parents'}`;
// True when the dates in view run past the ad report.
const cmpI2 = ctx => !!(ctx.span && ctx.span.hi && pxAdEndView() && ctx.span.hi > pxAdEndView());
// The table's note.
function pxTableInfo(ctx, tot) {
  const c = pxCmp(ctx), cm = PX.mode === 'cols', out = pxNotCounted(ctx);
  return `<p>One row per ${PX.level === 'child' ? 'child ASIN (one size or colour)' : 'parent product, its sizes added together'}, for ${pxWhoTxt(ctx)}. The blue <b>All products</b> row is everything in view added up, with one count: the active parents and the active children (sizes and colours) under them.</p>`
    + '<p>Each product shows its picture, its category or sub-category, and its ASIN: pick which over the table. <b>Category</b> is Amazon’s product type. <b>Sub-category</b> is the product’s own name: the one typed in Sellora, else Amazon’s; the pencil ✎ corrects it for every page. Put the mouse on the picture for the long title.</p>'
    + (cm ? `<p>Each column is one stretch of dates (${pxEsc(pxColsDesc(PX.pc))}), showing the figure chosen in “Each column shows”. The bar in each cell is that figure against the row's biggest. <b>vs column before</b> compares the last full column with the one before it. Striped columns include today, so they are not finished.</p>`
      : `<p>Every figure is for <b>${pxEsc(c.d)}</b>. <b>Change</b> is sales ${pxCmpTxt(c)}. A red stripe on the left marks a product whose sales fell 30% or more.</p>`
        + '<p><b>Share of ad spend</b> is the product’s ad spend ÷ all ad spend of the brand(s) in view for the same dates; its bar is against the biggest share in the table. Ad figures here are <b>Sponsored Products only</b>.</p>'
        + pxAmzGapTxt(tot)
        + (tot && tot.adAmz ? '<p>Ad sales, ACoS and organic share: <b>All products</b> counts sales within 7 days of a click, as the Ads console; the rows within 30 days, so the two can differ.</p>' : ''))
    + `<p>A parent is an Amazon family (a parent with sizes), from Amazon's catalogue. Stand-alone listings have their own rows, tagged; inactive or deleted listings are gathered in one row per brand. Both are in the totals and neither is in the count.${out ? ` Now: ${out}.` : ''}</p>`
    + (pxAdEndView() && cmpI2(ctx) ? `<p>The ad report runs a day behind sales: it reaches <b>${pxEsc(pxDM(pxAdEndView()))}</b>. Ad figures stop there, and organic and TACoS are worked out on sales up to that day only.</p>` : '')
    + '<p>The bar under Sales: the dark part is sales through Sponsored Products ads, the light part sales without them, and the mark on it is the ad spend. The longest bar is the biggest seller in the table.</p>'
    + '<p>Colours: ACoS and ROAS green up to the brand’s target ACoS, red above it; ' + pxTacSay() + '. The bar beside Organic share fills with the organic part of sales. Sessions and Unit session % exist only for whole Sunday–Saturday weeks.</p>'
    + '<p>Nothing scrolls sideways: when a window has no room for every column picked, the arrows over the table (‹ ›) show the others. The downloads always hold every column.</p>'
    + `<p>Click a column's title to sort by it (again to reverse); hover it for the sum behind it. Click <b>sizes ▸</b> to open a parent's sizes, and a product's name for <b>Why did it move?</b> right under its row.</p>`;
}
/* ---------- the dates and the six boxes, right under the date buttons (22 Dec 2026, Palak ma'am: "put the cards right below the
 * dates", "do not repeat the same figures") ----------
 * All sales, Units, Organic share, Ad spend, ACoS and TACoS for the dates picked: each with its change against the dates before
 * (green is good, red is bad), one short line, and its line over the days or weeks of the chart. Until 22 Dec 2026 these totals stood
 * twice on the page: plain under the period cards, and again with their change and line at its end. How each is worked out is behind
 * its (i). The ad figures are Sponsored Products', said once in the line over the boxes and once under the table. */
// The dates in words, over the boxes and under the table, as on every page (ads/ads-dates.js): "7 to 20 Dec".
const pxDaysTxt = (a, z) => pxEsc(adsKit(() => adsDaysTxt(a, z)) || pxFmtRange(a, z));
// Over the boxes: "7 to 20 Dec compared with 23 Nov to 6 Dec · ads to 20 Dec". The days before are named only when their figures are
// held: this page keeps about 45 days one by one, so from mid-month last month's first days are gone (said, not left as a missing change).
function pxWhen(ctx, tot, pp) {
  const sp = ctx.span, live = sp.hi >= pxToday(), bf = !live && sp.src !== 'none' ? pp || pxPrevPlan(sp) : null;
  return `<div class="px-when"><span class="px-rlabel"><b>${pxDaysTxt(sp.lo, sp.hi)}${live ? ' (today so far)' : ''}</b>`
    + (live ? ' · compared once it is over' : !bf ? '' : bf.src !== 'none' ? ` compared with ${pxDaysTxt(bf.lo, bf.hi)}`
      : bf.why === 'old' || !WDAY.from ? ', nothing before that to compare with'
        : `, <span title="This page keeps the daily figures of about 45 days">nothing before ${pxEsc(pxDM(WDAY.from))} to compare with</span>`)
    + (tot.adTo ? ` · <span class="px-adto" title="The ad report runs a day behind sales: ad figures, organic share and TACoS stop at ${pxEsc(pxDM(tot.adTo))}.">ads to ${pxEsc(pxDM(tot.adTo))}</span>` : '')
    + '</span><span class="px-spo">Ad figures: Sponsored Products only</span></div>';
}
// Organic share as the Overview counts it: sales with no ad credit of ANY type (Campaign manager's three types, 7-day sales) ÷
// all sales of the same days. null when a day of the campaign reports is missing.
const pxOrgAll = tot => (tot.allTypes && tot.revA ? Math.max(0, tot.revA - tot.allTypes[3]) / tot.revA * 100 : null);
// tot / prv: the totals of the dates, and of the dates before (null: nothing to compare with); ser: the chart's bars.
function pxBoxes(ctx, tot, prv, pp, ser) {
  const c = pxCmp(ctx), forTxt = `for <b>${pxEsc(c.d)}</b>, ${pxWhoTxt(ctx)}`, P = k => (prv && prv.has ? prv[k] : null);
  const line = f => ser.map(x => (x.none ? null : f(x)));
  const adTo = tot.adTo ? `<p><b>The ad report reaches ${pxEsc(pxDM(tot.adTo))}</b> (it runs a day behind sales), so this is worked out on sales up to that day only (${pxMoney(tot.revA)}), never against days with no ad figures yet.</p>` : '';
  const days = tot.adAmz ? 'within <b>7 days</b> of the click, as the Ads console counts them' : 'within <b>30 days</b> of the click (the per-product report; the Ads console counts 7 days, so this reads higher)';
  const box = (label, big, sub, dl, spark, note, pts) => `<div class="px-box"><small>${label}${pxI('t-' + label, label, note
      + `<p>The pill is the change ${c.p ? `against <b>${pxEsc(c.p)}</b>, ${c.rel}` : `— none now: ${c.why}`}${pts ? ', in percentage points' : ''}.${label === 'ACoS' ? '' : ' The line under it shows the figure over the days or weeks of the Trend chart, further down.'}</p>`)}</small>`
    + `<span class="px-st-big"><b>${big}</b>${dl}</span><em class="px-dim">${sub}</em>${spark}</div>`;
  const band = atgBand(pxBrands(), b => ctx.found.reduce((t, e) => t + (e.brand === b ? e.st.adSales || 0 : 0), 0));
  const all = pxOrgAll(tot), live = ctx.span.hi >= pxToday(), pu = pxOrderPair(tot, live);
  // the target TACoS of the brands in view, weighted by their sales of these dates: said and coloured once one is typed in
  const goal = ttgBand(pxBrands(), b => ctx.found.reduce((t, e) => t + (e.brand === b ? e.st.revA || 0 : 0), 0));
  return `<div class="px-card px-clip px-boxes">${pxWhen(ctx, tot, pp)}<div class="px-strip px-strip6">`
    + box('All sales', tot.has ? pxMoney(tot.rev) : '—', prv && prv.has ? `was ${pxMoney(prv.rev)}` : live ? (tot.has ? 'so far today' : 'no orders in yet') : 'every order, with and without ads',
      pxDelta(tot.has ? tot.rev : null, P('rev'), '', 'up'), pxSpark(line(x => x.rev), 'px-sp-brand'),
      `<p>Total sales ${forTxt}: every order on Amazon, paid and organic (MCF orders left out).</p>${live ? '<p>Amazon’s day runs on US Pacific time: it starts at 1:30 pm India time in winter, 12:30 pm in summer. So <b>Today</b> fills in through the day, and its ad figures come with tonight’s run.</p>' : ''}`)
    + box('Units', tot.has ? pxN(tot.u) : '—', pu.tip ? `<span title="${pxEsc(pu.tip)}">${pu.txt}</span>` : pu.txt,
      pxDelta(tot.has ? tot.u : null, P('u'), '', 'up'), pxSpark(line(x => x.u), 'px-sp-brand'),
      `<p>Pieces sold ${forTxt}. Order items count an order holding two products as two, as Seller Central’s Total Order Items${tot.amz && tot.amz.cut ? ` — and they are Seller Central’s own figure up to ${pxEsc(pxDM(tot.amz.cut))}` : ''}.</p>${pu.tip ? `<p>${pxEsc(pu.tip)}</p>` : ''}<p>SP ad units ${pxN(tot.adU)} · organic units ${pxN(tot.ou)}.</p>`)
    + box('Organic share', pxPct(tot.op), `${pxMoney(tot.os)} organic sales`,
      pxDelta(tot.op, P('op'), 'pt', 'up'), pxSpark(line(x => x.op), 'px-sp-org'),
      `<p>The part of sales that did not come from a Sponsored Products ad: (sales − SP ad sales) ÷ sales, ${forTxt}. Higher is better.</p>`
        + (all == null ? '<p>The <b>Overview</b> counts all ad types (Brands and Display too), so its organic share is usually lower.</p>'
          : `<p>The <b>Overview</b> counts all ad types (Brands and Display too): <b>${pxPct(all)}</b> for these dates.</p>`) + adTo, true)
    + box('Ad spend', pxMoney(tot.spend), `${pxMoney(tot.adSales)} ad sales`,
      pxDelta(tot.spend, P('spend'), '', ''), pxSpark(line(x => x.spend), 'px-sp-ads'),
      `<p>What Sponsored Products ads cost ${forTxt}. Brands and Display are in <b>Ads by campaign type</b>, under the table.</p><p><b>Ad sales</b> are the sales Amazon credits to a Sponsored Products click ${days}.${tot.spend && tot.adSales ? ` Every $1 of ads brought back <b>$${(tot.adSales / tot.spend).toFixed(2)}</b>.` : ''}</p>${tot.adTo ? `<p><b>Ads to ${pxEsc(pxDM(tot.adTo))}</b>: the days after it come with tonight’s run.</p>` : ''}`)
    + box('ACoS', pxPct(tot.acos), 'ad spend ÷ ad sales',
      pxDelta(tot.acos, P('acos'), 'pt', 'down'), adsKit(() => adsRange(tot.acos, { band, box: true })) || pxSpark(line(x => x.acos), 'px-sp-act'),
      `<p>Ad spend ÷ ad sales of Sponsored Products, ${forTxt}: ${pxMoney(tot.spend)} ÷ ${pxMoney(tot.adSales)}. Lower is better. The line marks the good range, ${atgTxt(band)}. In the table, a product is green up to its brand’s target and red above it.</p>`, true)
    + box('TACoS', goal.set && ttgHigh(tot.tacos, goal) ? `<span class="px-neg">${pxPct(tot.tacos)}</span>` : pxPct(tot.tacos), goal.set ? `target: ${goal.top}% or under` : 'ad spend ÷ all sales',
      pxDelta(tot.tacos, P('tacos'), 'pt', 'down'), pxSpark(line(x => x.tacos), 'px-sp-act'),
      `<p>Sponsored Products spend ÷ ALL sales, ${forTxt}: ${pxMoney(tot.spend)} ÷ ${tot.has ? pxMoney(tot.revA != null ? tot.revA : tot.rev) : '—'}. Lower is better.</p>${goal.set ? `<p>The target TACoS${goal.mixed ? ' of both brands, weighted by their sales of these dates' : ''}: ${pxEsc(ttgEach(pxBrands()))}.</p>` : ''}${adTo}`, true)
    + `</div><p class="atg-line">${atgLine(pxBrands(), { be: false, tacos: true })}</p></div>`;
}
// The note of the date row and the custom dates.
function pxDatesNote(ctx) {
  const c = pxCmp(ctx);
  return `<p>The dates drive everything between the toolbar and the end of the table: the six boxes, the table and the chart. Now: <b>${pxEsc(c.d)}</b>${c.n ? ` (${c.days})` : ''}.</p>`
    + `<p>They are ${pxCmpTxt(c)}. That is what every change and Falling / Growing use.</p>`
    + '<ul><li><b>Every range ends yesterday</b>, the last finished day: <b>Yesterday, 7 / 14 / 30 days</b> (the page opens on 7 days).</li><li><b>Today</b> — so far, never compared until it is over.</li>'
    + '<li><b>This month</b> — the 1st to yesterday, against the same dates last month; <b>Last month</b> — the whole of it.</li>'
    + '<li>When the ad report stops a day earlier than the dates, the ad figures are compared over the days it covers, on both sides.</li>'
    + `<li><b>Custom ▾</b> — any From / To. <b>Last week</b>, <b>Last 4 weeks</b> and <b>13 weeks</b> are whole Sunday–Saturday weeks, the only dates with Sessions and Unit session %.</li></ul>`
    + `<p>Day-by-day figures start on <b>${WDAY.from ? pxEsc(pxFmtRange(WDAY.from, WDAY.from)) : '—'}</b>; before that only whole weeks can be shown. <b>Split into columns</b> puts the same kind of dates side by side.</p>`;
}
// Hold the in-table breakdown to the table's visible width, so it never scrolls sideways with the columns.
function pxWhyFit() {
  const pane = $('panePpcn');
  if (!pane) return;
  pane.querySelectorAll('.px-tw').forEach(tw => {
    if (tw.querySelector('.pw-stick')) tw.style.setProperty('--pxtw', (tw.clientWidth - 2) + 'px');
  });
}
/* ---------- RECOMMENDATIONS: product by product, in the Ad Console's own style ----------
 * 13 Nov (Vishesh: "add a recommendations tab just like ads console — basic product-wise recommendations"). The same bar
 * as the Ad Console's Recommendation (ads/ads-health.js, its adh-* look): closed, it shows the most urgent suggestion;
 * open, three figures, the top suggestion, then one row per check that found something, each opening to its products.
 * Nine checks over the parents and stand-alone listings in view (never discontinued or inactive ones), on the dates in
 * view when they are 7+ finished days, else the last 7 complete days (18 Nov; was the last 14); stock is Listing Health's FBA stock now. Every suggestion
 * is polite — never an order — and says how it was worked out. READ-ONLY: nothing is changed anywhere. */
const PX_SEV = {
  crit: { t: 'Critical', r: 0, tip: 'Sales have stopped.' },
  high: { t: 'High', r: 1, tip: 'Money is going out with little coming back, or stock has run out.' },
  med: { t: 'Medium', r: 2, tip: 'Worth a look soon.' },
  low: { t: 'Low', r: 3, tip: 'An opportunity.' },
};
const PX_BULB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3Z"/></svg>';
const PX_CHEV = '<svg class="adh-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const PX_TRI = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>';
const pxPill = sev => `<span class="adh-pill adh-${sev}">${sev === 'crit' || sev === 'high' ? PX_TRI : ''}${PX_SEV[sev].t}</span>`;
// The products' stock picture: per product, the sizes that sold in the last 30 days, how many are at 0 FBA stock now,
// and the days of stock left at the 30-day pace (null when Listing Health has no FBA stock for them — e.g. MFN). The days count the units in
// FC transfer too (fc), as every Advertising page does (ads-numbers.js adsStockDays): they are back within days. raise: the days "could take more ad
// spend" may count on, FBA alone (adsRaiseDays): units on their way earn no raise until they are there.
// A size counts as OUT only at 0 FBA stock with none in FC transfer (pwOut) AND with no unit sold in the last 5 days: Listing Health knows FBA stock only,
// so a size still selling at 0 FBA stock is being sent some other way (merchant-fulfilled) and is not out.
function pxStockOf(e) {
  const t = pxToday(), p30 = pxPlan(sdShift(t, -30), sdShift(t, -1)), p5 = pxPlan(sdShift(t, -5), sdShift(t, -1));
  let sold = 0, out = 0, qty = 0, fc = 0, u30 = 0, known = false;
  e.asins.forEach(a => {
    const u = pxQuickU(a, p30), q = pwQty(a);
    if (u <= 0) return;
    sold++;
    u30 += u;
    if (q == null) return;
    known = true;
    qty += q;
    fc += pwFcUnits(a);
    if (pwOut(a) && pxQuickU(a, p5) === 0) out++;
  });
  return { sold, out, qty, fc, u30, cover: known ? adsStockDays(qty, fc, u30 / 30) : null, raise: known ? adsRaiseDays(qty, u30 / 30) : null, known };
}
// The checks: [{ id, sev, title, cat, act, why, how, money: { v, l, kind }, cols, rows: [{ e, cells }] }], found only.
function pxRecs(ctx) {
  const t = pxToday();
  const sp = ctx.span, ok = sp && sp.src !== 'none' && sp.hi < t && pxLen(sp.lo, sp.hi) >= 7 && PX.mode === 'range';
  const plan = ok ? sp : pxPlan(...PX_DATES.c7[1](t));
  const prev = pxPrevPlan(plan);
  const dTxt = pxFmtRange(plan.lo, plan.hi), pTxt = pxFmtRange(prev.lo, prev.hi);
  const live = ctx.found.filter(e => !e.old && !e.disc);
  const S = new Map(live.map(e => [e, pxStats(e.asins, plan, true)]));
  const K = new Map();
  const stock = e => (K.has(e) ? K.get(e) : (K.set(e, pxStockOf(e)), K.get(e)));
  const name = e => String(e.title || e.key).replace(/^~\s*/, '');
  // (the ASIN under the button, as a link — and the SKU of a child row)
  const prod = e => `<button type="button" class="px-recp" data-pxwhy="${pxEsc(e.key)}" title="Why did it move? — opens under the table">${pxPic([e.key].concat(e.asins), name(e), true)}<span>${pxEsc(name(e))}</span></button>`
    + `<small class="px-dim"> ${pxAsinTxt(e.key, e.sku)}</small>`;
  const M = v => pxMoney(v), P = v => pxPct(v);
  const out = [];
  const add = (f, list, cells, money) => {
    if (!list.length) return;
    f.rows = list.map(e => ({ e, cells: cells(e) }));
    f.money = money;
    f.n = list.length;
    out.push(f);
  };
  // 1. Sales stopped
  const stopped = live.filter(e => { const o = S.get(e), q = o.vp; return o.has === false || (o.rev === 0 && q != null); })
    .map(e => ({ e, q: pxStats(e.asins, prev).rev || 0 })).filter(x => x.q >= 150).sort((a, b) => b.q - a.q);
  add({ id: 'stop', sev: 'crit', cat: 'Sales', title: `${stopped.length} product${stopped.length === 1 ? '' : 's'} stopped selling`,
    act: 'Check each listing on Amazon now — suppressed, out of stock, or lost the Buy Box.',
    why: `They sold in ${pTxt} and nothing in ${dTxt}.`,
    how: `Sales of ${pTxt} of at least $150, and $0 in ${dTxt}.`,
    cols: ['Product', 'Sales before', 'Sales now', 'FBA stock now'] }, stopped.map(x => x.e),
  e => { const st = stock(e); return [prod(e), M(stopped.find(x => x.e === e).q), M(0), st.known ? pxN(st.qty) : '—']; },
  { v: stopped.reduce((s, x) => s + x.q, 0), l: 'sales before', kind: 'loss' });
  // 2. Out of stock on sizes that sell
  const oos = live.filter(e => stock(e).out > 0 && (S.get(e).rev || 0) > 0).sort((a, b) => stock(b).out - stock(a).out);
  add({ id: 'oos', sev: 'high', cat: 'Stock', title: `${oos.length} product${oos.length === 1 ? ' has' : 's have'} selling sizes out of stock`,
    act: 'Send FBA stock for the sizes at 0 — every day out of stock is sales and ranking lost.',
    why: 'These sizes sold in the last 30 days, have 0 FBA stock now and none in FC transfer, and have sold nothing for 5 days.',
    how: 'Sizes with a unit sold in the last 30 days, 0 FBA stock in Listing Health’s snapshot with none in FC transfer, and no unit sold in the last 5 days (a size still selling at 0 FBA stock is being sent another way, so it is not counted).',
    cols: ['Product', 'Sizes at 0', 'Sizes selling', 'Units, 30 days'] }, oos,
  e => { const st = stock(e); return [prod(e), `<b class="ui-neg">${st.out}</b>`, pxN(st.sold), pxN(st.u30)]; },
  { v: oos.reduce((s, e) => s + stock(e).out, 0), l: 'sizes at 0', kind: 'count' });
  // 3. ACoS too high: above its brand's target
  const W = atgWords(pxBrands()), each = atgEach(pxBrands()), tg = W.set ? `target ACoS${each ? ` (${each})` : ''}` : `${W.top} ACoS`;
  const hiAcos = live.filter(e => pxAcosHigh(S.get(e), e.brand))
    .sort((a, b) => pxOverSp(S.get(b), b.brand) - pxOverSp(S.get(a), a.brand));
  add({ id: 'acos', sev: 'high', cat: 'Ads', title: `${hiAcos.length} product${hiAcos.length === 1 ? '' : 's'} spending too much per sale (SP ACoS ${pxOverTxt()})`,
    act: 'Lower bids on these products’ campaigns, or pause the keywords that spend without selling (Search Term Analysis).',
    why: `Their ads cost more than the ${tg} allows, ${dTxt}.`,
    how: `Ad spend of at least $50, and ACoS = ad spend ÷ ad sales above the ${tg}. "Over target" is the spend above it.`,
    cols: ['Product', 'SP ad spend', 'SP ad sales', 'SP ACoS', 'Over target'] }, hiAcos,
  e => { const o = S.get(e); return [prod(e), M(o.spend), M(o.adSales), `<b class="ui-neg">${P(o.acos)}</b>`, M(pxOverSp(o, e.brand))]; },
  { v: hiAcos.reduce((s, e) => s + pxOverSp(S.get(e), e.brand), 0), l: W.set ? 'over the target ACoS' : `over a ${W.top} ACoS`, kind: 'loss' });
  // 4. Spend with no ad sales
  const noSale = live.filter(e => { const o = S.get(e); return o.spend >= 25 && !(o.adSales > 0); }).sort((a, b) => S.get(b).spend - S.get(a).spend);
  add({ id: 'nosale', sev: 'high', cat: 'Ads', title: `${noSale.length} product${noSale.length === 1 ? '' : 's'} with ad spend and no ad sales`,
    act: 'Pause or rework these ads — the clicks are not turning into orders.',
    why: `Ads spent money and Amazon credits no sale to them, ${dTxt}.`,
    how: 'Ad spend of at least $25 and $0 ad sales.',
    cols: ['Product', 'SP ad spend', 'SP clicks', 'Sales (all)'] }, noSale,
  e => { const o = S.get(e); return [prod(e), `<b class="ui-neg">${M(o.spend)}</b>`, pxN(o.cl), M(o.rev)]; },
  { v: noSale.reduce((s, e) => s + S.get(e).spend, 0), l: 'spent, no ad sale', kind: 'loss' });
  // 5. Falling 30%+
  const falling = live.filter(e => { const o = S.get(e); return o.vp != null && o.vp <= -30 && o.rev > 0; })
    .map(e => ({ e, q: pxStats(e.asins, prev).rev || 0 })).filter(x => x.q >= 200)
    .sort((a, b) => (S.get(a.e).rev - a.q) - (S.get(b.e).rev - b.q)).map(x => x.e);
  add({ id: 'fall', sev: 'med', cat: 'Sales', title: `${falling.length} product${falling.length === 1 ? '' : 's'} fell 30% or more`,
    act: 'Open each one’s “Why did it move?” — it splits the fall into traffic, ad spend, conversion, Buy Box, stock and price.',
    why: `${dTxt} against ${pTxt}.`,
    how: 'Sales down 30%+ against the same number of days just before, from at least $200.',
    cols: ['Product', 'Sales before', 'Sales now', 'Change'] }, falling,
  e => { const o = S.get(e), q = o.rev / (1 + o.vp / 100); return [prod(e), M(q), M(o.rev), `<b class="ui-neg">▼ ${Math.abs(o.vp).toFixed(0)}%</b>`]; },
  { v: falling.reduce((s, e) => { const o = S.get(e); return s + (o.rev / (1 + o.vp / 100) - o.rev); }, 0), l: 'sales lost', kind: 'loss' });
  // 6. Running low on stock
  const low = live.filter(e => { const st = stock(e); return st.cover != null && st.cover > 0 && st.cover < 14 && !st.out; })
    .sort((a, b) => stock(a).cover - stock(b).cover);
  add({ id: 'low', sev: 'med', cat: 'Stock', title: `${low.length} product${low.length === 1 ? '' : 's'} with under 2 weeks of stock`,
    act: 'Plan an FBA shipment now — at today’s pace these run out within 14 days.',
    why: 'FBA stock now, with the units in FC transfer, ÷ the units a day they sold over the last 30 days.',
    how: 'Days of stock = (FBA stock now + units in FC transfer) ÷ (units sold in the last 30 days ÷ 30), on the sizes that sold.',
    cols: ['Product', 'FBA stock', 'Units / day', 'Days left'] }, low,
  e => { const st = stock(e); return [prod(e), st.fc > 0 ? `<span title="${pxN(st.fc)} more in FC transfer, counted in the days left">${pxN(st.qty)}</span>` : pxN(st.qty), (st.u30 / 30).toFixed(1), `<b class="ui-neg">${Math.floor(st.cover)}</b>`]; },
  { v: low.length, l: low.length === 1 ? 'product' : 'products', kind: 'count' });
  // 7. Clicks that do not convert
  // Judged against the account's own rate over the same dates (13 Nov: 4.1%), not a fixed figure: under 60% of it.
  const acct = pxStats(live.flatMap(e => e.asins), plan), crBar = acct.cr != null ? acct.cr * 0.6 : 3;
  const lowCr = live.filter(e => { const o = S.get(e); return o.cl >= 300 && o.cr != null && o.cr < crBar; }).sort((a, b) => S.get(b).spend - S.get(a).spend);
  add({ id: 'cvr', sev: 'med', cat: 'Listing', title: `${lowCr.length} product${lowCr.length === 1 ? ' gets' : 's get'} ad clicks that rarely turn into orders`,
    act: 'Look at the listing these clicks land on — main image, price against similar products, reviews, sizes in stock.',
    why: `Their Conv. rate is under ${crBar.toFixed(1)}% — less than 60% of the account's ${acct.cr != null ? acct.cr.toFixed(1) + '%' : ''}, ${dTxt}.`,
    how: `At least 300 ad clicks, and Conv. rate = ad orders ÷ clicks under 60% of the account's own rate over the same dates (${crBar.toFixed(1)}%).`,
    cols: ['Product', 'SP clicks', 'SP conv. rate', 'SP ad spend'] }, lowCr,
  e => { const o = S.get(e); return [prod(e), pxN(o.cl), `<b class="ui-neg">${P(o.cr)}</b>`, M(o.spend)]; },
  { v: lowCr.reduce((s, e) => s + S.get(e).spend, 0), l: 'ad spend on them', kind: 'info' });
  // 8. Room to grow: well under its brand's target (atgOf), with stock
  const grow = live.filter(e => { const o = S.get(e), st = stock(e); return atgIs(o.acos, atgOf(e.brand)) === 'low' && (o.adO || 0) >= 10 && !(st.raise != null && st.raise < 30) && !st.out; })
    .sort((a, b) => S.get(b).adSales - S.get(a).adSales);
  add({ id: 'grow', sev: 'low', cat: 'Ads', title: `${grow.length} product${grow.length === 1 ? '' : 's'} could take more ad spend`,
    act: 'Raise bids 10–15% on these — they sell cheaply through ads and have stock to back it.',
    why: `ACoS under ${W.low} on at least 10 ad orders, ${dTxt}, and at least 30 days of FBA stock (or stock not tracked).`,
    how: `ACoS under ${W.low}${each ? ` (${each})` : ''}, 10+ ad orders, no selling size at 0, and 30+ days of FBA stock where Listing Health has it. Units in FC transfer are not counted for a raise.`,
    cols: ['Product', 'SP ad sales', 'SP ACoS', 'SP ad orders'] }, grow,
  e => { const o = S.get(e); return [prod(e), M(o.adSales), `<b class="adh-pos">${P(o.acos)}</b>`, pxN(o.adO)]; },
  { v: grow.reduce((s, e) => s + S.get(e).adSales, 0), l: 'ad sales now', kind: 'gain' });
  // 9. Selling on their own
  const organic = live.filter(e => { const o = S.get(e); return o.rev >= 1000 && o.op != null && o.op >= 80; }).sort((a, b) => S.get(b).rev - S.get(a).rev);
  add({ id: 'org', sev: 'low', cat: 'Organic', title: `${organic.length} product${organic.length === 1 ? ' sells' : 's sell'} mostly on ${organic.length === 1 ? 'its' : 'their'} own`,
    act: 'Keep them in stock and protect the listing — ads add little here; spend where it moves sales.',
    why: `80%+ of their sales came without an ad click, ${dTxt}.`,
    how: 'Sales of at least $1,000 and organic share (sales − ad sales) ÷ sales of 80% or more.',
    cols: ['Product', 'Sales', 'Organic share', 'SP ad spend'] }, organic,
  e => { const o = S.get(e); return [prod(e), M(o.rev), `<b class="adh-pos">${P(o.op)}</b>`, M(o.spend)]; },
  { v: organic.reduce((s, e) => s + S.get(e).rev, 0), l: 'sales', kind: 'gain' });
  out.sort((a, b) => PX_SEV[a.sev].r - PX_SEV[b.sev].r || Math.abs(b.money.v || 0) - Math.abs(a.money.v || 0));
  return { found: out, checks: 9, plan, dTxt, pTxt, fellBack: !ok, live: live.length };
}
/* DETAILS (3 Dec 2026, the page kit): a recommendation's row (or the whole recommendation) opens the details drawer — why,
   every campaign × ad group its sizes are advertised in with the states, the bid and budget and the ten figures, the right
   action from the state per row (a size at 0 FBA stock: its ads paused; a paused ad of a size in stock: enabled), the
   numbers for the dates in view and the last 7 days with total sales, units and TACoS, the stock and the history. The
   product's name still opens "Why did it move?". */
const PX_DR_OUT = new Set(['oos']);
function pxDrOpen(fid, idx) {
  const R = PX.recLast, f = R && R.found.find(x => x.id === fid);
  if (!f) return null;
  const all = idx === '*', list = (all ? f.rows : [f.rows[Number(idx)]]).filter(Boolean).map(r => r.e);
  if (!list.length) return null;
  const e0 = list[0], asins = [...new Set(list.flatMap(e => e.asins))];
  const b = e0.brand || ((PX_LOOK || {})[asins[0]] || {}).brand || (PX.brand !== 'ALL' ? PX.brand : 'SP');
  // the sizes at 0 FBA stock that sold in 30 days and nothing in the last 5 (the card's own rule): their ads to pause
  const t = pxToday(), p30 = pxPlan(sdShift(t, -30), sdShift(t, -1)), p5 = pxPlan(sdShift(t, -5), sdShift(t, -1));
  const outA = new Set(PX_DR_OUT.has(fid) ? asins.filter(a => pxQuickU(a, p30) > 0 && pwOut(a) && pxQuickU(a, p5) === 0) : []);
  const rows = pkWhereRows({ brand: b, asins: asins.filter(a => outA.has(a)), stock: 'out' }).concat(pkWhereRows({ brand: b, asins: asins.filter(a => !outA.has(a)) }));
  const o = pxStats(asins, R.plan), p7 = pxPlan(sdShift(t, -7), sdShift(t, -1)), o7 = pxStats(asins, p7);
  const figs = x => pkFigs({ i: null, c: x.cl, sp: x.spend, s: x.adSales, o: x.adO, u: x.adU });
  const st = pxStockOf({ asins });
  // NUMBERS (3 Dec 2026): the dates in view from PPC & Organic's daily figures and Amazon's advertised-product report (Where it
  // runs' rows added up, impressions included), each with its source and dates; on the same dates one block (pkWinBlocks)
  const DAY = 'PPC & Organic\'s daily figures (Sponsored Products)', na = { i: 'The daily figures hold no impressions', u: 'No ad units for these dates' };
  const upTo = (x, hi) => (x.adTo && x.adTo < hi ? x.adTo : hi);
  const W = pkWinBlocks(pkAgPack(b) ? rows : null, pkAgSpan(b), { src: DAY, what: `${R.dTxt} · ${all ? 'these products' : 'this product'}`, from: R.plan.lo, to: upTo(o, R.plan.hi), m: o.spend == null && o.cl == null ? null : figs(o), why: 'No ad report for these dates', na });
  const numbers = pkNumbersHtml(W.win,
    { label: `Last 7 days, ${pxFmtRange(p7.lo, upTo(o7, p7.hi))} · ${DAY}`, m: o7.spend == null ? null : figs(o7), why: 'No ad report for these days yet', na },
    Object.assign([['Total sales', pkMoney(o.rev)], ['Units (ads + organic)', pkUnits(o.u)], ['TACoS', o.spend != null && o.rev > 0 ? pkPct(o.spend / o.rev * 100) + (ttgOf(b).set ? ` · target ${ttgOf(b).top}%` : '') : o.spend > 0 ? 'no sales' : pkNa('No ad spend read')]],
      { label: `${R.dTxt} · ads + organic · PPC & Organic's daily figures` }), W.note);
  const product = (list.length > 1 ? list.slice(0, 8).map(e => pkProduct(e.key, e.sku || '', String(e.title || '').replace(/^~\s*/, ''), '', { small: true })).join('') : '')
    + pkFigTiles([['FBA stock', st.known ? pkUnits(st.qty) : pkNa('Not in Listing Health\'s snapshot')], ['Units a day, 30 days', pkHas(st.u30) ? (st.u30 / 30).toFixed(1) : PK_NA],
      ['Days of stock', st.cover != null ? pkDays(st.cover) : pkNa('Pace or stock not known')], ['Sizes at 0 (selling)', `${st.out} of ${st.sold}`]]
      .concat(st.fc > 0 ? [['In FC transfer', pkUnits(st.fc) + ', counted in the days']] : []));
  const keys = new Set(asins);
  const past = () => pkHistoryHtml(x => x.brand === b && x.stock && keys.has(String(x.stock.asin || '').toUpperCase()), 'No change by Sellora for this product yet.'), history = past();
  // (its changes are kept in the review list, which this page reads only here: drawn again once it is in; where somebody ticked or chose something meanwhile, only the history)
  let act0 = '';
  staRlHave().then(late => { if (late && pkDrawerIsOpen(`px:${fid}|${idx}`)) { if (PK.dr.o.act === act0) pxDrOpen(fid, idx); else pkDrawerSet('history', past()); } });
  const why = `<p><b>${pxEsc(f.title)}</b></p><p>${pxEsc(f.act)}</p><p class="pk-dim">${pxEsc(f.why)}</p>`
    + (f.cat === 'Ads' ? '<p><a class="sta-linkbtn" href="#st" data-pkgo="st">Open Search Term Analysis → keyword bids and negatives</a></p>' : '');
  // the product's full listing title (Listing Health's; a family: its first size's). A family's own name (typed in Sellora, e.g.
  // "Hidden Zipp") stood as the title: it is said in the line under it now.
  const own = /^~/.test(String(e0.title || '')) ? '' : String(e0.title || '').trim();
  const name = wTitle(e0.key) || (e0.asins || []).map(a => wTitle(a)).find(Boolean) || String(e0.title || e0.key).replace(/^~\s*/, '');
  const id = pkRecOpen({ key: `px:${fid}|${idx}`, brand: b, reason: 'product performance', title: all ? f.title : name,
    sub: `${pxEsc(BRAND_NAME[b] || b)} · ${pxEsc(f.cat)} · ${pxEsc(R.dTxt)}${!all && own && own !== name ? ` · family name “${pxEsc(own)}”` : ''}`,
    head: all ? '' : pkProduct(e0.key, e0.sku || '', name, ''), why, rows,
    win: `Window · Amazon's advertised-product report · ${pkSpanTxt(pkAgSpan(b))}`, d7: 'Last 7 days, per ad group', numbers, product, history, whyText: f.title,
    done: () => pxRender(), reopen: () => pxDrOpen(fid, idx), whereEmpty: 'Not in any campaign Sellora has read (the advertised-product report loads with Search Term Analysis or the Ad Console).' });
  act0 = PK.dr ? PK.dr.o.act : '';
  return id;
}
// The bar.
function pxRecsCard(ctx) {
  const R = pxRecs(ctx), f0 = R.found[0], n = { crit: 0, high: 0, med: 0, low: 0 };
  PX.recLast = R;   // the details drawer reads the rows on screen
  R.found.forEach(f => { n[f.sev]++; });
  // Every figure is a positive amount; a loss is red, a gain green, a count plain.
  const money = m => (m.kind === 'count' ? `<b>${pxN(m.v)}</b>` : `<b class="${m.kind === 'loss' ? 'ui-neg' : m.kind === 'gain' ? 'adh-pos' : ''}">${pxMoney(Math.abs(m.v))}</b>`) + `<small>${pxEsc(m.l)}</small>`;
  const brandTxt = PX.brand === 'ALL' ? 'Both brands' : BRAND_NAME[PX.brand] || PX.brand;
  const sub = `${pxEsc(R.dTxt)}${R.fellBack ? ' (the last 7 complete days — the dates in view are not 7+ finished days)' : ''} · ${pxEsc(brandTxt)} · ${R.live} products · ${R.found.length} suggestion${R.found.length === 1 ? '' : 's'} from ${R.checks} checks`;
  const chips = R.found.length ? Object.keys(PX_SEV).filter(k => n[k]).map(k => `<span class="adh-chip adh-${k}"><i class="adh-dot"></i>${n[k]} ${PX_SEV[k].t}</span>`).join('')
    : '<span class="adh-chip adh-ok"><i class="adh-dot"></i>All clear</span>';
  const urg = f0 ? `<span class="adh-urg adh-${f0.sev}"><span class="adh-urgl">Top Recommendation</span><span class="adh-urga">${pxEsc(f0.title)} — ${pxEsc(f0.act)}</span></span>`
    : '<span class="adh-urg adh-ok"><span class="adh-urgl">All clear</span><span class="adh-urga">Nothing to suggest for these products and dates.</span></span>';
  const sum = `<summary class="adh-sum"><span class="adh-ico">${PX_BULB}</span><span class="adh-tt"><b>Recommendations${pxI('recs', 'Recommendations', `<p>Nine checks, product by product, over the parents and stand-alone listings in view (${pxEsc(brandTxt)}${PX.q.trim() ? ', searched' : ''}) — never discontinued or inactive ones.</p><p>Figures are for <b>${pxEsc(R.dTxt)}</b>${R.fellBack ? ' — the last 14 finished days, because the dates in view are not 7 or more finished days' : ', the dates in view'}; “before” means <b>${pxEsc(R.pTxt)}</b>, the same number of days just before. Stock is Listing Health’s FBA stock now, against the units sold in the last 30 days.</p><ul><li><b>Critical</b> — sales stopped.</li><li><b>High</b> — stock out on selling sizes, ACoS 55%+, ad spend with no ad sales.</li><li><b>Medium</b> — falling 30%+, under 2 weeks of stock, clicks that rarely convert.</li><li><b>Low</b> — room to grow through ads, products selling on their own.</li></ul><p>Each one opens to its products; click a product for its “Why did it move?”. Nothing here changes anything — they are suggestions.</p>`)}</b><small>${sub}</small></span>`
    + `<span class="adh-chips" title="${pxEsc(Object.values(PX_SEV).map(s => s.t + ': ' + s.tip).join('\n'))}">${chips}</span><span class="adh-chevw">${PX_CHEV}</span>${urg}</summary>`;
  // --- inside: three figures and the top suggestion, then the list ---
  const lossV = R.found.filter(f => f.money.kind === 'loss').reduce((s, f) => s + Math.abs(f.money.v), 0);
  const oosF = R.found.find(f => f.id === 'oos');
  const tiles = `<div class="adh-stats px-rstats">`
    + `<div class="adh-stat"><div class="adh-sl"><span class="adh-ic">${PX_BULB}</span>Suggestions</div><b>${R.found.length}</b>`
    + `<div class="adh-bar adh-sevbar">${Object.keys(PX_SEV).filter(k => n[k]).map(k => `<i class="adh-${k}" style="flex:${n[k]}"></i>`).join('')}</div>`
    + `<div class="adh-sevs">${Object.keys(PX_SEV).filter(k => n[k]).map(k => `<span><i class="adh-dot adh-${k}"></i>${n[k]} ${PX_SEV[k].t.toLowerCase()}</span>`).join('') || '<span>nothing to suggest</span>'}</div></div>`
    // Window and scope after the label (Stage 4): the recommendation's calendar days and the brand(s) in view.
    + `<div class="adh-stat adh-crit"><div class="adh-sl">Money at stake${adsKit(() => pkScope(adsWinTxt(pkWinKind(R.plan.hi), R.plan.lo, R.plan.hi), pkBrandsTxt(PX.brand)))}</div><b>${pxMoney(lossV)}</b><div class="adh-sn">sales lost or stopped, ad spend over ${atgWords(pxBrands()).set ? 'the target ACoS' : `a ${ATG.HIGH}% ACoS`}, and ad spend with no ad sale</div></div>`
    + `<div class="adh-stat ${oosF ? 'adh-high' : 'adh-ok'}"><div class="adh-sl">Sizes out of stock</div><b>${oosF ? pxN(oosF.money.v) : 0}</b><div class="adh-sn">selling sizes at 0 FBA stock now</div></div></div>`;
  const top = f0 ? `<div class="adh-urgent adh-${f0.sev}"><div class="adh-ul">${pxPill(f0.sev)}<span>Top Recommendation · ${pxEsc(f0.cat)}</span></div><div class="adh-ua">${pxEsc(f0.act)}</div><div class="adh-uw">${pxEsc(f0.title)}. ${pxEsc(f0.why)}</div></div>` : '';
  const list = R.found.map((f, i) => {
    const rows = f.rows.slice(0, PX.recAll.has(f.id) ? 200 : 6);
    const tbl = `<table class="adh-t px-rt"><thead><tr>${f.cols.map((c, j) => `<th${j ? ' class="num"' : ''}>${c}</th>`).join('')}<th><span class="sr-only">Details</span></th></tr></thead><tbody>`
      + rows.map((r, k) => `<tr>${r.cells.map((c, j) => `<td${j ? ' class="num"' : ''}>${c}</td>`).join('')}<td><button type="button" class="sta-linkbtn pk-dlink" data-pxdr="${f.id}|${k}">Details</button></td></tr>`).join('') + '</tbody></table>'
      + (f.rows.length > 6 ? `<button type="button" class="ghost px-recmore" data-pxrecall="${f.id}">${PX.recAll.has(f.id) ? 'Show fewer' : `Show all ${f.rows.length}`}</button>` : '');
    return `<details class="adh-f adh-${f.sev}" data-pxrecf="${f.id}" style="--i:${i}"${PX.recF.has(f.id) ? ' open' : ''}><summary>${pxPill(f.sev)}`
      + `<span class="adh-ft"><b>${pxEsc(f.title)}</b><small>${pxEsc(f.cat)}</small></span><span class="adh-fm">${money(f.money)}</span>${PX_CHEV}</summary>`
      + `<div class="adh-fb"><p class="adh-do"><b>Suggestion:</b> ${pxEsc(f.act)}</p><p class="adh-why">${pxEsc(f.why)}</p>${tbl}`
      + `<div class="adh-how"><p><b>How it was checked:</b> ${pxEsc(f.how)}</p><button type="button" class="ghost adh-drall" data-pxdr="${f.id}|*">Details and actions</button></div></div></details>`;
  }).join('');
  const body = `<div class="adh-body"><div class="adh-top">${tiles}${top}</div>${list ? `<div class="adh-list">${list}</div>` : ''}</div>`;
  return `<div class="card adh px-recs"><details class="adh-dd px-recdd"${PX.recOpen ? ' open' : ''}>${sum}${body}</details></div>`;
}
// The loading screen (ads/ads-loading.js) while there is nothing to draw yet; PX.step: how many of the reads are done.
const PX_STEPS = ['Listing Health', 'Weekly figures', 'Orders and ad units', "Amazon's day totals", 'Figures day by day'];
// THE DAY-BY-DAY FIGURES COME LAST (22 Dec 2026): they are in memory only (WDAY), so on the first opening the stored weeks are
// there well before them, and the page drew the periods, the totals and the table of any dates that are not whole weeks as "$0"
// and "no data" until last night's run was in. Until then the page is loading. PX.night: that first run is being read.
const pxWaiting = () => !!(PX.night || (PX.loading && (!Object.keys(WDAY.rows).length || !atgReady())));
const pxLoadScreen = empty => adsKit(() => (empty && pxWaiting() ? adsLoadOn('ppcn', { steps: adsLoadSteps(PX_STEPS, PX.step || 0) }) : adsLoadOff('ppcn')));
// The page is left (ads/ads-leave.js): emptied, and its list starts at the first rows again.
function pxLeave() {
  PX.show = PX_PAGE;
  $('panePpcn').innerHTML = '';
}
// Draw the whole page into panePpcn from PX and the stores; focusSel = a selector to focus afterwards (the search box).
function pxRender(focusSel) {
  const pane = $('panePpcn');
  if (!pane || adsLeft('ppcn')) return;
  // --- what to show ---
  PX_MEMO = new Map();
  PX_ADEND = null;
  PX_KIND = null;
  PX_SESS = null;
  PX_SALEWK = null;   // WEEKLY may have been refreshed since the last render
  PX_INFO = {};
  const old = pane.querySelector('.px-tw'), sc = old ? [old.scrollLeft, old.scrollTop] : null;
  // Somebody is typing in the search box while the page is drawn again by itself (a colleague's new target, last night's figures coming in): the
  // box is made anew with everything else, so what it holds and where the cursor stands are put back (24 Dec 2026: the keyboard was lost).
  const at = document.activeElement, typing = !focusSel && at && at.id === 'pxQ' ? { v: at.value, a: at.selectionStart, z: at.selectionEnd } : null;
  const cm = PX.mode === 'cols';
  const empty = pxWaiting() || (!Object.keys(WEEKLY.rows).length && !Object.keys(WDAY.rows).length);
  const ctx = pxCtx();
  // Every chip but All keeps to the live products: discontinued and inactive rows only ever show under All.
  const filtered = ctx.found.filter(e => (PX.chip === 'all' || (!e.old && !e.disc)) && PX_FILTERS[PX.chip][1](e.st));
  const sorted = pxSorted(filtered, ctx);
  const shown = sorted.slice(0, PX.show);
  const allAsins = ctx.found.flatMap(e => e.asins);
  const tot = pxTotStats(allAsins, ctx.span);      // the products, with Amazon's own totals over the days it has published
  // The same figures over the same number of days just before — for a finished period only, exactly as "vs prev"
  // is judged everywhere on this page — so every box can say which way it moved.
  const pp = ctx.span.src !== 'none' && ctx.span.hi < pxToday() ? pxPrevPlan(ctx.span) : null;
  const prv = pp && pp.src !== 'none' ? pxPrevOf(pl => pxTotStats(allAsins, pl), ctx.span, pp, tot.adTo) : null;   // the same way, so "vs prev" is like against like
  tot.vp = prv && prv.has && tot.has && prv.rev ? (tot.rev - prv.rev) / prv.rev * 100 : null;
  pxChgFill(tot, prv);   // the All row's change columns, against the same totals just before
  tot.sh = pxShare(pxStats(allAsins, ctx.span).spend, ctx.adAll);   // of the products' own ad spend, as every row's share

  // --- the toolbar ---
  const allowed = adBrands();
  const brandSeg = allowed.length > 1
    ? '<div class="px-seg" role="group" aria-label="Brand">'
      + [['ALL', 'Both']].concat(allowed.map(b => [b, BRAND_NAME[b] || b]))
      .map(([k, l]) => `<button data-pxbrand="${k}" aria-pressed="${PX.brand === k}">${pxEsc(l)}</button>`).join('') + '</div>'
    : `<span class="px-lock">${pxEsc(BRAND_NAME[allowed[0]] || allowed[0] || '')}</span>`;
  const viewSeg = `<div class="px-seg px-view" role="group" aria-label="View"><button data-pxmode="range" aria-pressed="${!cm}">${PX_IC_RANGE}Range report</button><button data-pxmode="cols" aria-pressed="${cm}">${PX_IC_COLS}Columns by date</button></div>`;
  const lvl = `<div class="px-seg" role="group" aria-label="Parent or child"><button data-pxlevel="parent" aria-pressed="${PX.level === 'parent'}">Parent</button><button data-pxlevel="child" aria-pressed="${PX.level === 'child'}">Child</button></div>`;
  const search = '<label class="px-search px-grow"><svg viewBox="0 0 24 24" fill="none" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="pxQ" placeholder="Search product, ASIN or SKU" autocomplete="off"></label>';
  const setNow = pxSetNow(), ownCols = setNow === 'custom';
  const showBtn = cm ? '' : `<button class="px-btn${ownCols ? ' px-on' : ''}" data-px="pop-show" aria-expanded="${PX.pop === 'show'}">${PX_IC_COLS}Columns${ownCols ? ' · ' + (PX_RCOLS.length - PX.hide.length) : ''}</button>`;
  const sets = cm ? ''
    : '<span class="px-grow"></span><span class="px-lbl">Show</span><div class="px-seg px-segsm" role="group" aria-label="Column set">'
    + PX_SETS.map(([k, l]) => `<button data-pxset="${k}" aria-pressed="${setNow === k}">${l}</button>`).join('') + '</div>';
  const cmpI = pxCmp(ctx);
  const chips = '<span class="px-lbl">Quick filters</span>' + pxI('filters', 'Quick filters and Show', `<p>Each chip keeps only the rows that pass one test, judged on <b>${pxEsc(cmpI.d)}</b>; the small number is how many pass.</p><ul>`
    + `<li><b>SP ACoS ${pxOverTxt()}</b> — SP ad spend ÷ SP ad sales is above ${atgEach(pxBrands()) ? `the target ACoS in Lists &amp; settings (${atgEach(pxBrands())})` : atgWords(pxBrands()).top}, on at least $${PX_ACOS_HI.spend} of spend: the same rule as the Recommendation's “spending too much per sale”.</li>`
    + (pxTacOver() === '30%+' ? '<li><b>TACoS 30%+</b> — ad spend is 30% or more of ALL sales.</li>'
      : `<li><b>TACoS over target</b> — ad spend ÷ ALL sales is above the brand’s target TACoS (${pxEsc(ttgEach(pxBrands().filter(b => ttgOf(b).set)))})${pxBrands().some(b => !ttgOf(b).set) ? `; ${pxEsc(pxBrands().filter(b => !ttgOf(b).set).map(adsBrandName).join(' and '))}, with none typed in: 30% or more` : ''}.</li>`)
    + '<li><b>Organic 70%+</b> — 70% or more of sales came without an ad click.</li>'
    + `<li><b>Falling 30%+</b> — sales at least 30% below ${cmpI.p ? '<b>' + pxEsc(cmpI.p) + '</b> (' + cmpI.rel + ')' : 'the days just before (none to compare with now: ' + cmpI.why + ')'}.</li>`
    + `<li><b>Growing</b> — sales above ${cmpI.p ? pxEsc(cmpI.p) : 'the days just before'}.</li></ul>`
    + '<p><b>Show</b> picks a ready-made set of columns: Main (what the page opens on), All, Overview (the money), Ads, Organic. <b>Columns</b> lets you pick them one by one, including the extras (8-week trend, Unit session %, ROAS, CPC).</p>')
    + Object.entries(PX_FILTERS).map(([k, v]) =>
    (k === 'all'
      // "All": the parents, as in the All row, with the stand-alone listings beside them.
      ? `<button class="px-chipf" data-pxchip="all" aria-pressed="${PX.chip === 'all'}" title="Parents (Amazon families), plus stand-alone listings">All <b>${ctx.found.filter(e => !e.old && !e.solo && !e.disc).length}</b>${ctx.found.some(e => e.solo) ? ` <small>+${ctx.found.filter(e => e.solo).length}</small>` : ''}</button>`
      : `<button class="px-chipf" data-pxchip="${k}" aria-pressed="${PX.chip === k}"${k === 'cut' ? ` title="${pxEsc(`SP ACoS ${pxOverTxt()} on $${PX_ACOS_HI.spend}+ of SP ad spend, ${cmpI.d} — the Recommendation's rule; it says its own dates`)}"` : ''}>${v[0]} <b>${ctx.found.filter(e => !e.old && !e.disc && v[1](e.st)).length}</b></button>`)).join('') + sets;

  // --- the dates and the six boxes ---
  const boxes = empty ? '' : pxBoxes(ctx, tot, prv, pp, pxSeries(allAsins, ctx).s);

  // --- the bar over the table: its title with the switch Category | Sub-category (25 Dec 2026), right over the names in both views;
  //     then the date chips (range) or the column set-up (cols), with its pop-up ---
  const title = '<span class="px-chart-t">Products</span><div class="px-seg px-segsm" role="group" aria-label="What a product is called">'
    + [['cat', 'Category', 'What it is, in Amazon’s words: Tablecloth, Table runner'],
      ['sub', 'Sub-category', 'The product’s own name: Round Tablecloth, Ruffle Pillow Cover. The pencil beside a name corrects it']]
      .map(([k, l, tip]) => `<button data-pxnm="${k}" aria-pressed="${PX.nm === k}" title="${tip}">${l}</button>`).join('') + '</div>';
  let hbar;
  if (!cm) {
    const [lo, hi] = pxRange();
    hbar = '<div class="px-hbar"><div class="px-dchips" role="group" aria-label="Dates">'
      + Object.entries(PX_DATES).filter(([, v]) => !v[3])
        .map(([k, v]) => (k === 'month' && pxMon1() ? `<button class="px-dchip" disabled title="Today is the 1st: no day of this month is over yet">${v[0]}</button>`
          : `<button class="px-dchip" data-pxdk="${k}" data-pxdays="${pxEsc(pxDays(...v[1](pxToday())))}" aria-pressed="${PX.dkey === k}"${v[2] ? ` title="${pxEsc(v[2])}"` : ''}>${v[0]}</button>`)).join('')
      + `<button class="px-dchip" data-px="pop-date" aria-pressed="${PX.dkey === 'custom'}" aria-expanded="${PX.pop === 'date'}">${PX.dkey === 'custom' ? pxFmtRange(lo, hi) + ' ▾' : 'Custom ▾'}</button>${pxI('dates', 'Dates and what they are compared with', pxDatesNote(ctx))}</div>`
      + `<div class="px-tb">${title}<span class="px-cpage" hidden></span>`
      + `<button class="px-colsum" data-px="split">${PX_IC_COLS}Split into columns <span class="px-ed">＋</span></button></div>`
      + (PX.pop === 'date' ? pxDatePop() : '') + '</div>';
  } else {
    const cs = ctx.cols;
    hbar = `<div class="px-hbar"><div class="px-tb">${title}<button class="px-colsum" data-px="pop-cols" aria-expanded="${PX.pop === 'cols'}">${PX_IC_COLS}${pxEsc(pxColsDesc(PX.pc))} <small>${pxFmtRange(cs[0].lo, cs[cs.length - 1].hi)}</small><span class="px-ed">Edit</span></button></div>`
      + '<div class="px-tb"><span class="px-lbl">Each column shows</span><div class="px-seg px-segsm" role="group" aria-label="Each column shows">'
      + Object.entries(PX_METRICS).map(([k, v]) => `<button data-pxm="${k}" aria-pressed="${PX.metric === k}">${v}</button>`).join('') + '</div><span class="px-cpage" hidden></span></div>'
      + (PX.pop === 'cols' ? pxColsPop() : '') + '</div>';
  }
  // --- the warning when the dates cannot be answered ---
  // Say plainly when the dates cannot be answered, rather than showing a column of dashes.
  let warn = pxUnreadHtml();   // what could not be read, with why and "Try again"
  const nonePlans = cm
    ? ctx.cols.filter(c => c.src === 'none')
    : (ctx.span.src === 'none' ? [ctx.span] : []);
  if (!empty && nonePlans.length) {
    const old = nonePlans.some(c => c.why === 'old'), first = pxOldestSaleWeek();
    warn += `<div class="px-warn">${cm ? nonePlans.length + ' column' + (nonePlans.length === 1 ? '' : 's') + ' fall' + (nonePlans.length === 1 ? 's' : '') : 'These dates fall'} `
      + (old ? `on weeks with no stored sales figures${first ? ' — the oldest week there are figures for is <b>' + pxEsc(pxFmtRange(first, sdShift(first, 6))) + '</b>' : ''}.`
        : `before ${WDAY.from ? '<b>' + pxEsc(pxFmtRange(WDAY.from, WDAY.from)) + '</b>, where the day-by-day figures start' : 'the day-by-day figures'}. Earlier dates can only be shown as whole Sunday–Saturday weeks.`)
      + '</div>';
  }
  // --- the table, its footer and the freshness line ---
  const n = filtered.length;
  const more = n > shown.length ? `<button class="px-btn" data-px="more">Show ${Math.min(PX_PAGE, n - shown.length)} more</button>` : '';
  // the dates again, under the figures they cover (22 Dec 2026, Palak ma'am: "which dates is this table for?")
  const forDates = `<span class="px-foot-d"><b>${pxDaysTxt(ctx.span.lo, ctx.span.hi)}${ctx.span.hi >= pxToday() ? ' (today so far)' : ''}</b> · Ad figures here are Sponsored Products only.</span>`;
  const foot = `<div class="px-foot">${forDates}<span>${shown.length.toLocaleString('en-US')} of ${n.toLocaleString('en-US')} ${PX.level === 'child' ? 'child ASINs' : 'parents'} shown${!cm && PX.level === 'parent' ? ' · click “sizes” to open a parent' : ''}${cm ? ' · striped columns include today, so they are not complete yet' : ''}</span>${more}</div>`;
  /* WHEN EACH PART OF LAST NIGHT'S RUN LANDED — sales, ads, sessions — the way the Ad Console says "sales as at
   * … · ads cover …". The three are separate phases of the nightly; one from an older day than the others is
   * marked, so a night whose ad phase never finished shows up here rather than as quietly old ad figures. */
  const nAt = WEEKLY.nAt || {}, isAt = s => /^\d{4}-\d{2}-\d{2}/.test(String(s || ''));
  const parts = [['sales', WDAY.at || nAt.weekly || WEEKLY.at], ['ads', nAt.adsAsin || WEEKLY.adAt],
    ['sessions', nAt.sessions]].filter(x => isAt(x[1]));
  const newest = parts.map(x => String(x[1]).slice(0, 10)).sort().pop() || '';
  const behind = parts.filter(x => String(x[1]).slice(0, 10) < newest);
  // 30 Nov 2026: where the sales and ad figures end is the "Data as of" bar's (ads/ads-numbers.js), the same on every Ads page,
  // over the page; this pill keeps only what the bar does not say — the busy message, and sessions from an older night.
  const sessBehind = behind.some(x => x[0] === 'sessions');
  const fresh = PX.msg ? `<span class="px-fresh px-busy">${pxEsc(PX.msg)}</span>`
    : sessBehind ? `<span class="px-fresh px-stale" title="When last night’s run wrote each part (IST): ${pxEsc(parts.map(([l, s]) => l + ' ' + pxDM(String(s).slice(0, 10)) + ' ' + String(s).slice(11, 16)).join(' · '))}">sessions behind</span>`
    : '';

  // "Why did it move?" lives in the page: under its row when the row is on screen, else at the top of the table.
  const whyT = PX.why && PX.why.at === 'table';
  const whyIn = whyT && shown.some(e => e.key === PX.why.anchor);
  const whySolo = whyT && !whyIn && !empty ? `<div class="pw-solo">${pwDrawer(ctx)}</div>` : '';
  const table = empty
    ? `<div class="px-empty">${pxWaiting() ? 'Loading the PPC figures…' : pxUnreadHtml() ? 'The PPC figures could not be read: the line above says why.' : 'No PPC figures stored yet. Open the old view (link at the top right) and press Refresh, or wait for tonight’s run.'}</div>`
    : `${whySolo}<div class="px-tw${PX.anim ? ' px-swap' : ''}${whyIn ? ' px-tw-open' : ''}">${cm ? pxColTable(shown, ctx) : pxRangeTable(shown, ctx, tot)}</div>${foot}`;
  // The trend chart sits between the dates and the table it summarises: pick the dates, see the shape, read the rows.
  const inView = (PX.q.trim() ? `“${PX.q.trim()}” · ` : '') + (PX.brand === 'ALL' ? 'Both brands' : BRAND_NAME[PX.brand] || PX.brand)
    + ' · ' + ctx.found.filter(e => !e.old && !e.solo && !e.disc).length.toLocaleString('en-US') + (PX.level === 'child' ? ' child ASINs' : ' parents');
  const chart = empty ? '' : pxChartCard(allAsins, ctx, inView);
  // The end of the page: the trend chart. (The totals, their changes and lines are the boxes at the top; What moved is its own card.)
  const endSec = empty ? '' : `<section class="px-end" aria-label="Trend"><div class="px-card px-flush px-chartcard">${chart}</div></section>`;
  // With "Falling 30%+" on, say what to do with the list: every row's name and "Why?" open the breakdown.
  const hint = PX.chip === 'fall' && !empty ? `<div class="px-hint">${PW_IC.spark}<span><b>${filtered.length} product${filtered.length === 1 ? '' : 's'} fell 30%+.</b> Click a name or <b>Why?</b> to split the fall into traffic, conversion, price, ad spend, stock and Buy Box.</span></div>` : '';

  // --- draw ---
  // Stage 6, one page layout: Header · Data line · Controls with the dates · the six boxes · the table · What
  // moved (folds) · Ads by campaign type · Do this first (the recommendations) · Trend · Footer.
  const pkHead = typeof pkHeader === 'function' ? `<div class="pk-head">${pkHeader('ppcn')}</div>` : '';
  const pkFoot = typeof pkFooter === 'function' ? `<div class="pk-foot">${pkFooter('ppcn')}</div>` : '';
  pane.innerHTML = `<div class="px-main">${pkHead}
    <div id="pxAsOf" class="ads-asofs"></div>
    <div class="px-ph"><div class="px-tb">${fresh}</div><span class="px-note">Click a product’s name for <b>Why did it move?</b> · press <kbd>/</kbd> to search · <a class="px-link" href="#weekly" data-px="old" title="The retired PPC &amp; Organic screen, kept for the change-over">old view</a></span></div>
    <div class="px-card px-toolbar"><div class="px-tb">${viewSeg}<span class="px-vsep"></span>${brandSeg}${lvl}${search}${empty ? '' : pxParSel(ctx)}${showBtn}<button class="px-btn" data-px="csv">Download</button>${typeof pkExportBtn === 'function' ? pkExportBtn('ppcn', pxXlSpec, 'pxXl') : ''}</div>
      <div class="px-row2">${chips}</div>${PX.pop === 'show' ? pxShowPop() : ''}</div>
    ${boxes}<div class="px-card px-flush px-tcard">${hbar}${warn}${hint}${table}</div>
    ${empty ? '' : pxAlertsCard(ctx)}${empty ? '' : pxTypeCard(ctx)}${empty ? '' : pxRecsCard(ctx)}
    ${endSec}${pkFoot}</div>`;
  adsAsOfPaint('pxAsOf', PX.brand === 'ALL' ? adBrands() : [PX.brand], PX.brand);   // the "Data as of" bar (ads/ads-numbers.js)
  pxLoadScreen(empty);

  // --- restore the search text, the scroll position and the focus ---
  const q = $('pxQ');
  if (q) q.value = PX.q;
  if (sc && !PX.anim) {
    const t = pane.querySelector('.px-tw');
    if (t) {
      t.scrollLeft = sc[0];
      t.scrollTop = sc[1];
    }
  }
  PX.anim = false;
  pxFit();
  const inl = pane.querySelector('.pw-inl');
  if (PX.whyAnim && inl) {
    // Bring the breakdown into view under the sticky toolbar, and put the keyboard on its close button.
    const bar = pane.querySelector('.px-toolbar'), top = (bar ? bar.getBoundingClientRect().height : 0) + 70;
    const r = inl.getBoundingClientRect();
    if (r.top < top || r.top > window.innerHeight - 160) window.scrollTo({ top: window.scrollY + r.top - top, behavior: 'smooth' });
    const x = inl.querySelector('.pw-x');
    if (x) x.focus({ preventScroll: true });
  }
  PX.whyAnim = false;
  pxInfoShow();
  if (PX.pop === 'date') adsKit(() => pxCalDraw());
  pxChartWire(pane);
  pwWfWire(pane);
  const mvd = $('pxMoved');   // (a fold drawn open says so too: only a change is somebody's click)
  if (mvd && mvd.addEventListener) mvd.addEventListener('toggle', () => { if (mvd.open !== PX.moved) pxMovedSet(mvd.open); });
  pxSave();
  if (focusSel) {
    const el = pane.querySelector(focusSel);
    if (el) {
      el.focus();
      if (el.id === 'pxQ') el.setSelectionRange(el.value.length, el.value.length);
    }
  } else if (typing && q) {
    q.value = typing.v;
    q.focus({ preventScroll: true });
    try { q.setSelectionRange(typing.a, typing.z); } catch (e) { /* no cursor to set */ }
  }
  pxStick();
}

// What moved opened or shut by hand: kept, and drawn (its rows are worked out only while it is open).
function pxMovedSet(open) {
  PX.moved = open;
  if (!open && PX.why && PX.why.at === 'moved') PX.why = null;
  try { localStorage.setItem(PX_MOVED_KEY, open ? '1' : '0'); } catch (e) { /* this visit only */ }
  pxRender();
}

/* NOTHING SCROLLS SIDEWAYS (22 Dec 2026, Palak ma'am: "the table fits without scrolling sideways"; it was 3,222 px wide in a 1,588 px
 * window). The six main figures fit any laptop. With more columns picked than the window has room for, the ones that fit are shown and
 * the others wait behind ‹ › over the table ("Columns 1–9 of 18"): never cut off, never a scroll bar. Columns by date starts on
 * the newest dates. pxFit measures the columns as drawn (each at its narrowest) after every drawing and when the width changes. */
// Which figure columns to show: w = the width each needs, room = what is left beside the product, from = the first one asked for (null:
// the first ones; newest: the last ones) → [first, after the last]. Always at least one; the last page is a full one.
function pxFitCols(w, room, from, newest) {
  const n = w.length;
  const fwd = a => { let s = 0, b = a; while (b < n && (b === a || s + w[b] <= room)) s += w[b++]; return b; };
  const back = b => { let s = 0, a = b; while (a > 0 && (a === b || s + w[a - 1] <= room)) s += w[--a]; return a; };
  let a = from == null ? (newest ? back(n) : 0) : Math.max(0, Math.min(n - 1, from));
  if (fwd(a) === n) a = back(n);
  return [a, fwd(a)];
}
let PX_FIT = null;                              // the last fit: { w, room, a, b, n, width }
function pxFit() {
  const pane = $('panePpcn'), tw = pane && pane.querySelector('.px-tcard .px-tw'), tb = tw && tw.querySelector('.px-tbl');
  const heads = tb && tb.tHead && tb.tHead.rows ? [...tb.tHead.rows] : [];
  PX_FIT = null;
  if (!heads.length || !tw.clientWidth) { pxWhyFit(); return; }
  const names = heads[heads.length - 1], grp = heads.length > 1 ? heads[0] : null;
  const lead = PX.level === 'child' ? 2 : 1, n = names.cells.length - lead;      // the product (and the SKU) always show
  const rows = [names].concat([...tb.tBodies[0].rows].filter(r => r.cells.length === lead + n));   // not the rows of one wide cell
  const show = (a, b) => rows.forEach(r => { for (let i = 0; i < n; i++) { const c = r.cells[lead + i], off = i < a || i >= b; if (c.hidden !== off) c.hidden = off; } });
  // the columns picked, in the order drawn: another set (or another number of dates) starts at its first page again
  const key = PX.mode + '|' + PX.level + '|' + [...names.cells].slice(lead).map(c => c.dataset.pxsort || 'tr').join();
  if (PX.cKey !== key) { PX.cKey = key; PX.cOff = null; }
  // --- measure: every column at its narrowest ---
  show(0, n);
  tb.style.minWidth = '0';
  tw.style.setProperty('--pxtw', '0px');          // (an open "Why did it move?" is as wide as the table: not while measuring)
  tb.style.width = '1px';
  const w = [...names.cells].map(c => Math.ceil(c.getBoundingClientRect().width));
  tb.style.width = '';
  const room = tw.clientWidth - w.slice(0, lead).reduce((x, y) => x + y, 0), figs = w.slice(lead);
  // --- show what fits (one fewer when a row still sticks out) ---
  let a = 0, b = n;
  for (let less = 0; less < n; less++) {
    [a, b] = pxFitCols(figs, room - less * 24, PX.cOff, PX.mode === 'cols');
    show(a, b);
    if (tw.scrollWidth <= tw.clientWidth + 1 || b - a <= 1) break;
  }
  PX_FIT = { w: figs, room, a, b, n, width: tw.clientWidth };
  if (grp) {
    let i = 0;
    [...grp.cells].slice(lead).forEach(c => {
      const all = +(c.dataset.n || c.colSpan), from = i, on = Math.max(0, Math.min(b, from + all) - Math.max(a, from));
      c.dataset.n = all;
      i += all;
      c.hidden = !on;
      if (on) c.colSpan = on;
    });
  }
  const pg = pane.querySelector('.px-tcard .px-cpage');
  if (pg) {
    pg.hidden = b - a >= n;
    pg.innerHTML = pg.hidden ? '' : `<button class="px-btn px-btn-q" data-pxcol="prev" aria-label="Columns before these"${a ? '' : ' disabled'}>‹</button>`
      + `<span>Columns <b>${a + 1}–${b}</b> of ${n}</span><button class="px-btn px-btn-q" data-pxcol="next" aria-label="More columns"${b < n ? '' : ' disabled'}>›</button>`;
  }
  pxWhyFit();
}
// ‹ › over the table: the columns before or after the ones on view, as many as fit.
function pxColPage(d) {
  const f = PX_FIT;
  if (!f) return;
  PX.cOff = d === 'next' ? f.b : pxFitCols(f.w.slice(0, f.a), f.room, null, true)[0];
  pxFit();
}

/* The toolbar sticks under Sellora's menu bar. The bar's height is measured, not assumed: it wraps onto a
 * second line on narrower screens, and on phones it is a drawer (not sticky), so the toolbar goes to 0. */
// Set the toolbar's sticky offset to the menu bar's height, and mark it when it is stuck.
function pxStick() {
  const pane = $('panePpcn');
  if (!pane) return;
  const top = (typeof navTopH === 'function' ? navTopH() : 0);                     // the app's pinned top bar (core/nav.js navTopH)
  pane.style.setProperty('--px-top', top + 'px');
  const bar = pane.querySelector('.px-toolbar');
  if (bar) bar.classList.toggle('px-stuck',
    Math.round(bar.getBoundingClientRect().top) <= top + 1 && window.scrollY > 0);
}

/* ---------- download ---------- */
// Download: the rows on screen (search, filter and sort applied) as a CSV, in the shape of the current view.
function pxCsv() {
  const ctx = pxCtx();
  const list = pxSorted(ctx.found.filter(e => PX_FILTERS[PX.chip][1](e.st)), ctx);
  // A cell starting with = + - @ would be run as a formula by Excel / Sheets; a leading ' keeps it text.
  // Numbers are left alone (a negative "vs prev" is a number, not a formula).
  const sku = PX.level === 'child', q = v => {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@]/.test(s) && isNaN(+s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const num = (v, d) => (v == null ? '' : (+v).toFixed(d));
  // --- header and rows, per view ---
  let head, rows;
  if (PX.mode === 'cols') {
    head = ['ASIN', 'Title'].concat(sku ? ['SKU'] : [])
      .concat(ctx.cols.map(c => PX_METRICS[PX.metric] + ' ' + c.lo + '..' + c.hi));
    rows = list.map(e => [e.key, e.title].concat(sku ? [e.sku] : [])
      .concat(ctx.cols.map(c => num(pxStats(e.asins, c)[PX.metric], 2))));
  } else {
    head = ['ASIN', 'Title'].concat(sku ? ['SKU'] : []).concat(['Sessions', 'Unit session %', 'Order items', 'Units',
      'Sales', 'SP ad spend', 'Share of ad spend %', 'SP ad sales (30-day)', 'SP ROAS', 'SP ad orders (30-day)', 'SP ad units (30-day)',
      'SP clicks', 'SP CPC', 'SP conv. rate %', 'Organic units (incl. SB/SD)', 'Organic sales (incl. SB/SD)', 'Organic % (incl. SB/SD)', 'SP ACoS %', 'SP TACoS %', 'vs prev %',
      'Order items vs prev %', 'SP ad spend vs prev %', 'SP conv. rate vs prev (pt)', 'SP ACoS vs prev (pt)']);
    rows = list.map(e => {
      const s = e.st;
      return [e.key, e.title].concat(sku ? [e.sku] : [])
        .concat([num(s.se, 0), num(s.usp, 1), num(s.o, 0), num(s.u, 0), num(s.rev, 2), num(s.spend, 2), num(s.sh, 1),
          num(s.adSales, 2), num(s.roas, 2), num(s.adO, 0), num(s.adU, 0),
          num(s.cl, 0), num(s.cpc, 2), num(s.cr, 1), num(s.ou, 0), num(s.os, 2), num(s.op, 1), num(s.acos, 1),
          num(s.tacos, 1), num(s.vp, 1), num(s.vpO, 1), num(s.vpSp, 1), num(s.vpCr, 1), num(s.vpAc, 1)]);
    });
  }
  // --- download ---
  const csv = [head].concat(rows).map(r => r.map(q).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const [lo, hi] = PX.mode === 'cols' ? [ctx.cols[0].lo, ctx.cols[ctx.cols.length - 1].hi] : [ctx.span.lo, ctx.span.hi];
  a.download = `ppc-organic-${PX.level}-${lo}_${hi}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* EXCEL (3 Dec 2026, the page kit): Product Performance's "Download Excel" (the toolbar's, beside Download), the page as it is
 * on screen — the rows of the quick filter, search and parent filter in the table's sort, all of them (the screen shows them
 * 100 at a time), with ASIN, parent ASIN, SKU and title first and every figure of the CSV (hidden columns too) as a number;
 * at parent level each row's sizes; one sheet per recommendation with its figures and the action it proposes. Summary: the
 * dates, the filters, the totals strip and the money at stake. Reads only: no figure on the page changes. */
// A figure's cell type: percent (points), a count, ROAS, or money.
const pxXlType = k => (pxIsPct(k) || pxIsChg(k) ? 'pct' : pxIsCount(k) ? 'int' : k === 'roas' ? 'num' : 'money');
// The sheet name, figures and action of each recommendation: id → [name, [[heading, type, (stats now, stats before, stock) → value]]].
const PX_XL_RECS = {
  stop: ['Stopped selling', [['Sales before', 'money', (o, p) => p.rev || 0], ['Sales now', 'money', () => 0], ['FBA stock now', 'int', (o, p, s) => (s.known ? s.qty : null)]]],
  oos: ['Selling sizes out of stock', [['Sizes at 0', 'int', (o, p, s) => s.out], ['Sizes selling', 'int', (o, p, s) => s.sold], ['Units, 30 days', 'int', (o, p, s) => s.u30]]],
  acos: ['SP ACoS over target', [['SP ad spend', 'money', o => o.spend], ['SP ad sales', 'money', o => o.adSales], ['SP ACoS', 'pct', o => o.acos],
    ['Over target', 'money', o => pxOverSp(o)]]],
  nosale: ['Ad spend, no ad sales', [['SP ad spend', 'money', o => o.spend], ['SP clicks', 'int', o => o.cl], ['Sales (all)', 'money', o => o.rev]]],
  fall: ['Fell 30% or more', [['Sales before', 'money', o => o.rev / (1 + o.vp / 100)], ['Sales now', 'money', o => o.rev], ['Change', 'pct', o => o.vp]]],
  low: ['Under 2 weeks of stock', [['FBA stock', 'int', (o, p, s) => s.qty], ['In FC transfer', 'int', (o, p, s) => s.fc], ['Units / day', 'num', (o, p, s) => Math.round(s.u30 / 30 * 10) / 10],
    ['Days left (FBA + FC transfer)', 'int', (o, p, s) => (s.cover == null ? null : Math.floor(s.cover))]]],
  cvr: ['Clicks that rarely convert', [['SP clicks', 'int', o => o.cl], ['SP conv. rate', 'pct', o => o.cr], ['SP ad spend', 'money', o => o.spend]]],
  grow: ['Could take more ad spend', [['SP ad sales', 'money', o => o.adSales], ['SP ACoS', 'pct', o => o.acos], ['SP ad orders', 'int', o => o.adO]]],
  org: ['Selling on their own', [['Sales', 'money', o => o.rev], ['Organic share', 'pct', o => o.op], ['SP ad spend', 'money', o => o.spend]]],
};
function pxXlSpec() {
  if (!Object.keys(WEEKLY.rows).length && !Object.keys(WDAY.rows).length) return null;
  const ctx = pxCtx(), cm = PX.mode === 'cols', child = PX.level === 'child', look = pxLookup();
  // --- the rows, exactly as pxRender filters and sorts them ---
  const filtered = ctx.found.filter(e => (PX.chip === 'all' || (!e.old && !e.disc)) && PX_FILTERS[PX.chip][1](e.st));
  const sorted = pxSorted(filtered, ctx);
  const clean = t => String(t || '').replace(/^~\s*/, '');
  const prod = e => (e.old ? { asin: '', sku: '', title: e.title, brand: e.brand }
    : { asin: e.key, parent: child ? e.parent || '' : e.solo ? '' : e.key, brand: e.brand, title: clean(e.title),
      sku: child ? e.sku : [...new Set(e.asins.map(a => (look[a] || {}).sku).filter(Boolean))] });
  const kind = e => (e.old ? 'inactive or deleted listings' : e.disc ? 'discontinued' : e.solo ? 'stand-alone listing' : child ? 'size of a family' : 'family');
  const lead = [['Brand', 'text', e => BRAND_NAME[e.brand] || e.brand || null], ['Kind', 'text', kind], ['Category', 'text', e => pxCatOf(e) || null], ['Sub-category', 'text', e => pxNameOf(e) || null]]
    .concat(child ? [['Size', 'text', e => e.size || null]] : [['ASINs', 'int', e => e.asins.length], ['Child ASINs', 'text', e => e.asins.join(', ')]]);
  const figs = PX_RCOLS.filter(x => x[0] !== 'tr');
  const sheets = [];
  const main = `Products - ${child ? 'child ASINs' : 'parents'}`;
  if (cm) {
    sheets.push(pkSheet(main, pkProdCols(prod).concat(lead, ctx.cols.map((c, i) => [`${PX_METRICS[PX.metric]} · ${c.lo} to ${c.hi}`, pxXlType(PX.metric), e => pxStats(e.asins, ctx.cols[i])[PX.metric]]),
      [[pxIsPct(PX.metric) ? 'Change (points, last finished column)' : 'Change % (last finished column)', 'pct', e => { const c = pxChange(e, ctx); return c ? c.v : null; }]]), sorted));
  } else {
    sheets.push(pkSheet(main, pkProdCols(prod).concat(lead, figs.map(([k, t]) => [t, pxXlType(k), e => e.st[k]])), sorted));
    // at parent level, the sizes of those rows over the same dates
    if (!child) {
      const kids = [].concat(...sorted.map(e => e.asins.map(a => ({ e, a, st: pxRowStats([a], ctx) }))));
      sheets.push(pkSheet('Sizes of those parents', pkProdCols(x => ({ asin: x.a, parent: x.e.old || x.e.solo ? '' : x.e.key, sku: (look[x.a] || {}).sku || '', title: wTitle(x.a) || '', brand: x.e.brand }))
        .concat([['Brand', 'text', x => BRAND_NAME[x.e.brand] || x.e.brand || null], ['Size', 'text', x => pxSize(x.a) || null], ['Row', 'text', x => clean(x.e.title) || x.e.key]],
          figs.map(([k, t]) => [t, pxXlType(k), x => x.st[k]])), kids));
    }
  }
  // --- the recommendations on screen: one sheet each ---
  const R = PX.recLast, recs = R ? R.found : [];
  if (R) {
    const prev = pxPrevPlan(R.plan);
    recs.forEach(f => {
      const d = PX_XL_RECS[f.id] || [f.cat, []];
      const rows = f.rows.map(r => ({ e: r.e, o: Object.assign(pxStats(r.e.asins, R.plan, true), { brand: r.e.brand }), p: pxStats(r.e.asins, prev), s: pxStockOf(r.e) }));
      sheets.push(Object.assign(pkSheet(d[0], pkProdCols(x => prod(x.e)).concat([['Brand', 'text', x => BRAND_NAME[x.e.brand] || x.e.brand || null]],
        d[1].map(([h, t, g]) => [h, t, x => g(x.o, x.p, x.s)]), [['Proposed action', 'text', () => f.act], ['Suggestion', 'text', () => f.title]]), rows), { fid: f.id }));
    });
  }
  // --- the totals strip, as pxRender works it out ---
  const allAsins = ctx.found.flatMap(e => e.asins);
  const tot = pxTotStats(allAsins, ctx.span);
  const pp = ctx.span.src !== 'none' && ctx.span.hi < pxToday() ? pxPrevPlan(ctx.span) : null;
  const prv = pp && pp.src !== 'none' ? pxTotStats(allAsins, pp) : null;
  const vp = prv && prv.has && tot.has && prv.rev ? (tot.rev - prv.rev) / prv.rev * 100 : null;
  const whole = pxWholeWeeks(ctx.span);
  const lossV = recs.filter(f => f.money.kind === 'loss').reduce((s, f) => s + Math.abs(f.money.v), 0);
  const totals = [['Sales', tot.has ? tot.rev : null, 'money'], ['Sales · vs prev', vp, 'pct'], ['Order items', tot.o, 'int'], ['Units', tot.has ? tot.u : null, 'int'],
    ['SP ad units', tot.adU, 'int'], ['Organic units', tot.ou, 'int'], ['SP ad spend', tot.spend, 'money'], ['SP ad sales', tot.adSales, 'money'], ['SP ROAS', tot.roas, 'num'],
    ['SP CPC', tot.cpc, 'money'], ['SP ACoS', tot.acos, 'pct'], ['SP TACoS', tot.tacos, 'pct'], ['Organic share', tot.op, 'pct'], ['Organic sales', tot.os, 'money'],
    ['Sessions', whole || tot.seAmz ? tot.se : null, 'int'], ['Unit session %', whole || tot.seAmz ? tot.usp : null, 'pct'],
    [`All ${child ? 'child ASINs' : 'parents'} (the All row)`, ctx.found.filter(e => !e.old && !e.solo && !e.disc).length, 'int'],
    ['Rows after the quick filter', filtered.length, 'int']];
  if (R) totals.push(['Recommendations · suggestions', recs.length, 'int'], ['Recommendations · money at stake', lossV, 'money']);
  recs.forEach(f => totals.push([`Recommendations · ${f.title} · ${f.money.l}`, Math.abs(f.money.v), f.money.kind === 'count' ? 'int' : 'money']));
  // --- the window, the filters and the sources ---
  const from = cm ? ctx.cols[0].lo : ctx.span.lo, to = cm ? ctx.cols[ctx.cols.length - 1].hi : ctx.span.hi;
  const nAt = WEEKLY.nAt || {};
  const sortName = PX.sk === 't' ? 'Product' : PX.sk === 'sku' ? 'SKU' : PX.sk === 'chg' ? 'Change' : PX.sk.startsWith('c:') ? `column ${+PX.sk.slice(2) + 1}`
    : (PX_RCOLS.find(x => x[0] === PX.sk) || [0, PX.sk])[1];
  return {
    page: 'Product Performance', brand: PX.brand === 'ALL' ? 'All' : BRAND_NAME[PX.brand] || PX.brand, from, to,
    winNote: (cm ? `${pxColsDesc(PX.pc)} (${ctx.cols.length} columns)` : `${PX.dkey === 'custom' ? 'custom dates' : (PX_DATES[PX.dkey] || ['dates'])[0]}${pp ? `, vs prev ${pp.lo} to ${pp.hi}` : ''}`)
      + (R ? ` · recommendations: ${R.dTxt}${R.fellBack ? ' (the last 7 complete days)' : ''}, before = ${R.pTxt}` : ''),
    sources: [['Daily figures (sales by day)', WDAY.at ? `${WDAY.at}, from ${WDAY.from || '—'}` : ''], ['Weekly figures', WEEKLY.at || nAt.weekly || ''],
      ['SP ad figures', nAt.adsAsin || WEEKLY.adAt || ''], ['Sessions', nAt.sessions || ''], ['Order items (Orders workbooks)', PXN.oAt || '']],
    filters: [['Brand', PX.brand === 'ALL' ? 'Both' : BRAND_NAME[PX.brand] || PX.brand], ['Level', child ? 'Child' : 'Parent'], ['View', cm ? 'Columns by date' : 'Range report'],
      ['Quick filter', PX.chip === 'all' ? '' : PX_FILTERS[PX.chip][0]], ['Search', PX.q.trim()], ['Parent ASIN', PX.par || ''],
      ['Each column shows', cm ? PX_METRICS[PX.metric] : ''], ['Sort', `${sortName}, ${PX.sd > 0 ? 'low to high' : 'high to low'}`]],
    totals,
    note: `The table shows ${Math.min(PX.show, sorted.length)} of these ${sorted.length} rows at a time; the file has every one, and every column (the table hides ${PX.hide.length}).`,
    sheets,
  };
}
if (typeof pkExportReg === 'function') pkExportReg('ppcn', pxXlSpec);

/* ---------- wiring: one set of delegated listeners, attached once ---------- */
// Attach the page's listeners once: clicks (every button and sort header), keys, changes in the pop-ups, the
// search box, closing a pop-up from outside, and keeping the toolbar stuck.
function pxWire() {
  const pane = $('panePpcn');
  if (!pane || pane.dataset.wired) return;
  pane.dataset.wired = '1';
  const go = (anim, focus) => {
    if (anim) PX.anim = true;
    pxRender(focus);
  };
  // --- events: clicks ---
  pane.addEventListener('click', e => {
    const dr = e.target.closest('[data-pxdr]');
    if (dr && pane.contains(dr)) {
      const [fid, i] = String(dr.dataset.pxdr).split('|');
      pxDrOpen(fid, i);
      return;
    }
    const t = e.target.closest('button,a[data-px],[data-pxsort],[data-pxwhy],[data-pwclose],[data-pwback],[data-pxinfo]');
    if (!t || !pane.contains(t)) return;
    const d = t.dataset;
    // "Why did it move?": open on a product, close, or compare a different number of weeks
    // an (i): open its note, or close it when it is the one open
    if (d.pxinfo) {
      PX.info = PX.info === d.pxinfo ? null : d.pxinfo;
      return pxInfoShow();
    }
    if (d.pxren) return openParentNameEditor(...d.pxren.split('|'), () => go());
    if (d.pxwhy) {
      pwOpen(d.pxwhy, d.pxat || (t.closest('.px-alerts') ? 'moved' : 'table'));
      return go();
    }
    // Recommendations: one check's whole list, or back to its first six
    if (d.pxrecall) {
      PX.recAll.has(d.pxrecall) ? PX.recAll.delete(d.pxrecall) : PX.recAll.add(d.pxrecall);
      return go();
    }
    if (d.pwclose) {
      PX.why = null;
      return go();
    }
    if (d.pwback) {
      PX.why = Object.assign({}, PX.why, { key: PX.why.back, solo: PX.why.backSolo, back: null, backSolo: false });
      return go();
    }
    if (d.pwn) {
      PX.why.n = +d.pwn;
      PX.why.fit = false;
      return go();
    }
    if (d.pxcol) return pxColPage(d.pxcol);
    // the toolbar, chips and cards
    if (d.pxmode) {
      if (d.pxmode !== PX.mode) {
        PX.mode = d.pxmode;
        PX.pop = null;
        PX.show = PX_PAGE;
        if (PX.sk.startsWith('c:') || PX.sk === 'chg') PX.sk = 'rev';
        go(true);
      }
      return;
    }
    if (d.pxbrand) {
      PX.brand = d.pxbrand;
      PX.show = PX_PAGE;
      return go();
    }
    if (d.pxlevel) {
      PX.level = d.pxlevel;
      PX.show = PX_PAGE;
      if (PX.sk === 'sku' && PX.level === 'parent') PX.sk = 'rev';
      return go(true);
    }
    if (d.pxnm) {
      PX.nm = d.pxnm;
      return go(false, `[data-pxnm="${d.pxnm}"]`);   // (the keyboard stays on the switch)
    }
    if (d.pxdk) {
      PX.dkey = d.pxdk;
      PX.pop = null;
      return go(true);
    }
    if (d.pxchip) {
      PX.chip = d.pxchip;
      PX.show = PX_PAGE;
      return go();
    }
    if (d.pxopen) {
      const k = d.pxopen;
      PX.open.has(k) ? PX.open.delete(k) : PX.open.add(k);
      return go();
    }
    if (d.pxset) {
      const s = PX_SETS.find(x => x[0] === d.pxset);
      PX.hide = s && s[2] ? PX_RCOLS.map(x => x[0]).filter(k => !s[2].includes(k)) : [];
      PX.pop = null;
      return go(true);
    }
    if (d.pxkn) {
      const cut = d.pxkn.lastIndexOf('|');
      PX.kidN[d.pxkn.slice(0, cut)] = +d.pxkn.slice(cut + 1);
      return go();
    }
    if (d.pxm) {
      PX.metric = d.pxm;
      if (PX.sk.startsWith('c:') || PX.sk === 'chg') PX.sk = 'rev';
      return go(true);
    }
    // the chart's Day / Week, and the "What moved" card's week
    if (d.pxgran) {
      PX.cgran = d.pxgran;
      return go();
    }
    if (d.pxaw) {
      PX.alertWk = +d.pxaw;
      PX.alertAll = false;
      return go();
    }
    if (d.pxsort) {
      const k = d.pxsort;
      if (PX.sk === k) PX.sd = -PX.sd;
      else {
        PX.sk = k;
        PX.sd = (k === 't' || k === 'sku') ? 1 : -1;
      }
      return go();
    }
    // the column builder's draft
    if (d.pxcp) {
      const p = PX_COLP.find(x => x[0] === d.pxcp);
      if (p[2]) Object.assign(PX.draft, { n: p[2], len: p[3], end: '', preset: p[0] });
      else {
        const cs = pxCols({ preset: p[0] });
        Object.assign(PX.draft, { n: cs.length, len: 7, end: cs[cs.length - 1][1], preset: p[0] });
      }
      return go();
    }
    if (d.pxdn) {
      PX.draft.n = Math.max(1, Math.min(12, PX.draft.n + +d.pxdn));
      PX.draft.preset = null;
      return go();
    }
    if (d.pxdl) {
      PX.draft.len = +d.pxdl;
      PX.draft.preset = null;
      return go();
    }
    // the pop-ups and the plain buttons
    switch (d.px) {
      case 'pop-date':
      case 'pop-cols':
      case 'pop-show': {
        const w = d.px.slice(4);
        if (PX.pop === w) {
          PX.pop = null;
          return go();
        }
        PX.pop = w;
        if (w === 'date') {
          const [lo, hi] = pxRange();
          PX.draft = { lo, hi };
        }
        if (w === 'cols') PX.draft = Object.assign({}, PX.pc);
        return go();
      }
      case 'split':
        PX.mode = 'cols';
        PX.pop = 'cols';
        PX.draft = Object.assign({}, PX.pc);
        if (pxIsChg(PX.sk)) PX.sk = 'rev';
        return go(true);
      case 'cancel':
        PX.pop = null;
        return go();
      case 'applydate': {
        const a = PX.draft.lo, b = PX.draft.hi;
        if (a && b) {
          // (a day not over yet typed by hand: yesterday, where every range ends)
          const y = sdShift(pxToday(), -1), end = d => (d > y ? y : d);
          PX.lo = end(a <= b ? a : b);
          PX.hi = end(a <= b ? b : a);
          PX.dkey = 'custom';
        }
        PX.pop = null;
        return go(true);
      }
      case 'applycols':
        PX.pc = Object.assign({}, PX.draft);
        PX.pop = null;
        if (PX.sk.startsWith('c:')) PX.sk = 'rev';
        return go(true);
      case 'showall':
        PX.hide = [];
        return go();
      case 'more':
        PX.show += PX_PAGE;
        return go();
      case 'csv': return pxCsv();
      case 'chart':
        PX.chart = !PX.chart;
        return go();
      case 'alertall':
        PX.alertAll = !PX.alertAll;
        return go();
      case 'old':   // a real link (UI 4): Ctrl / middle click opens the old view in a new tab
        if (typeof navPlainClick === 'function' && !navPlainClick(e)) return undefined;
        if (e.preventDefault) e.preventDefault();
        return showTab('weekly');
    }
  });
  // --- events: the Recommendations bar and its checks remember being open (toggle does not bubble: capture it) ---
  pane.addEventListener('toggle', e => {
    const el = e.target;
    if (!el || !el.classList) return;
    if (el.classList.contains('px-recdd')) PX.recOpen = el.open;
    else if (el.dataset && el.dataset.pxrecf) {
      if (el.open) PX.recF.add(el.dataset.pxrecf);
      else PX.recF.delete(el.dataset.pxrecf);
    }
  }, true);
  // (the chart's hover card: pxChartWire, after every render — page-kit.js pkChartWire)
  // --- events: keyboard on a sort header ---
  pane.addEventListener('keydown', e => {
    const t = e.target.closest('[data-pxsort]');
    if (t && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      t.click();
    }
  });
  // --- events: the pop-ups' inputs and checkboxes ---
  pane.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'pxFrom' && t.value) PX.draft.lo = t.value;
    if (t.id === 'pxTo' && t.value) PX.draft.hi = t.value;
    if (t.id === 'pxFrom' || t.id === 'pxTo') pxDateLive();
    // Draft only — no re-render here. Typing a number and then clicking Apply fires this change on blur, and a
    // re-render at that moment replaced the Apply button under the mouse, so the click was lost.
    if (t.id === 'pxLenIn') {
      PX.draft.len = Math.max(1, Math.min(90, Math.round(+t.value || 1)));
      PX.draft.preset = null;
    }
    if (t.id === 'pxEndIn' && t.value) {
      const y = sdShift(pxToday(), -1);
      PX.draft.end = t.value > y ? y : t.value;
      PX.draft.preset = null;
    }
    // the parent ASIN filter
    if (t.id === 'pxPar') {
      PX.par = t.value || '';
      PX.show = PX_PAGE;
      return go();
    }
    if (t.dataset.pxhide) {
      const k = t.dataset.pxhide;
      PX.hide = t.checked ? PX.hide.filter(x => x !== k) : PX.hide.concat(k);
      if (PX.hide.length >= PX_RCOLS.length) PX.hide = PX.hide.slice(1);   // never hide every column
      go();
    }
  });
  // --- events: the search box, after a short pause ---
  let qt = null;
  pane.addEventListener('input', e => {
    const id = e.target.id;
    if ((id === 'pxFrom' || id === 'pxTo') && e.target.value) {
      PX.draft[id === 'pxFrom' ? 'lo' : 'hi'] = e.target.value;
      return pxDateLive();
    }
    if (id !== 'pxQ') return;
    clearTimeout(qt);
    qt = setTimeout(() => {
      PX.q = e.target.value;
      PX.show = PX_PAGE;
      pxRender('#pxQ');
    }, 200);
  });
  // --- events: closing a pop-up from outside ---
  // A panel closes on a click outside it, or on Escape — it hangs over the work, so it does not linger.
  // Only the panel is taken away — no re-render: redrawing the pane on mousedown replaced whatever was under
  // the mouse (a sort header, Download), so the click that closed the panel never reached it.
  document.addEventListener('mousedown', e => {
    // an open (i) note goes on any click outside it (its own button toggles it in the click handler)
    if (PX.info && TAB_NOW === 'ppcn' && !e.target.closest('.px-ipop,.px-i,.px-ipop-x')) {
      PX.info = null;
      pxInfoShow();
    }
    if (!PX.pop || TAB_NOW !== 'ppcn') return;
    if (e.target.closest('.px-pop,[data-px^="pop-"],[data-px="split"]')) return;
    PX.pop = null;
    pane.querySelectorAll('.px-pop').forEach(el => el.remove());
    pane.querySelectorAll('[data-px^="pop-"][aria-expanded="true"]').forEach(el => el.setAttribute('aria-expanded', 'false'));
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && PX.info && TAB_NOW === 'ppcn') {
      const id = PX.info;
      PX.info = null;
      pxInfoShow();
      const b = $('panePpcn').querySelector(`.px-i[data-pxinfo="${id}"]`);
      if (b) b.focus();
    } else if (e.key === 'Escape' && PX.pop && TAB_NOW === 'ppcn') {
      PX.pop = null;
      pxRender();
    } else if (e.key === 'Escape' && PX.why && TAB_NOW === 'ppcn') {
      PX.why = null;
      pxRender();
    }
    // "/" jumps to the search box, as in most tools with one — unless somebody is already typing somewhere.
    if (e.key === '/' && TAB_NOW === 'ppcn' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const a = document.activeElement;
      if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
      const q = $('pxQ');
      if (q) {
        e.preventDefault();
        q.focus();
        q.select();
      }
    }
  });
  // --- events: keeping the toolbar stuck ---
  // The menu bar can change height (window resized, rotated) and the shadow follows scrolling.
  let st = 0;
  const restick = () => {
    if (TAB_NOW === 'ppcn' && !st) st = requestAnimationFrame(() => {
      st = 0;
      pxStick();
    });
  };
  window.addEventListener('resize', restick);
  window.addEventListener('resize', () => {
    if (TAB_NOW !== 'ppcn') return;
    pxWhyFit();
    if (PX.info) pxInfoShow();
  });
  // the table's width: the window's, and the side menu's when it folds; and the page's font, when it arrives after the first drawing
  const refit = () => { const tw = TAB_NOW === 'ppcn' && pane.querySelector('.px-tcard .px-tw'); if (tw && tw.clientWidth && !(PX_FIT && PX_FIT.width === tw.clientWidth)) pxFit(); };
  if (typeof ResizeObserver === 'function') new ResizeObserver(refit).observe(pane);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { PX_FIT = null; refit(); });
  window.addEventListener('scroll', restick, { passive: true });
}

/* ASKED FOR TOGETHER, USED IN ORDER (24 Dec 2026, Speed). The page uses its nightly reports one after the other, and each was asked for only when
 * the one before it was in: at the first opening of the day that is a row of waits. Now every report this opening is going to use is asked for
 * as the page opens. baCall keeps the answer, so the use below finds it there or on its way and nothing is asked for twice; the order they are
 * used in, and so every figure, is what it was. One that fails is asked for again where it is used, as before.
 * The three questions are the ones pxExtra, tMatchEnsure and wNightly are called with below. */
function pxAhead() {
  const due = t => Date.now() - t > 600000, names = [];
  if (due(PXN.run)) names.push('v2_weekly', 'v2_dailyAsin', 'v2_adsAsin', 'v2_adsAsinDay', 'daily');
  if (!(T_MATCH.biz || T_MATCH.ads) || due(T_MATCH_AT)) names.push('matchBiz', 'matchAds');
  if (!W_BUSY && due(W_NIGHT_RUN)) names.push('weekly', 'adsAsin', 'sessions', 'dailyAsin', 'adsAsinDay');
  names.forEach(name => Promise.resolve().then(() => baCall({ cache: name })).catch(() => { /* asked for again where it is used */ }));
}
/* WHAT THIS PAGE COULD NOT READ (26 Dec 2026): the weekly store (ads/ppc-organic.js loadWeekly), last night's run (wNightly) and the orders and ad units
 * (pxExtra), in one line with the reason and "Try again". Before, only the weekly store was said ("reload the page"); of the others the page showed "—", or
 * figures a day older, and no word. Not while it still loads. */
function pxUnreadHtml() {
  if (PX.loading) return '';
  const last = [].concat(adsKit(() => pkListsBad(true)) || [], W_NIGHT_BAD, PXN.bad || []), say = adsKit(() => pkUnread(last));
  if (!W_UNREAD && !say) { adsKit(() => pkAloud('ppcn', '')); return ''; }
  const store = W_UNREAD.replace(/ Reload the page to try again\.$/, '') + (W_UNREAD_WHY && !say ? ` The reason: ${W_UNREAD_WHY}.` : '');
  const words = [W_UNREAD ? store : '', say || ''].filter(Boolean).join(' ');
  return `<div class="px-warn"${adsKit(() => pkAloud('ppcn', words)) || ''}>${pxEsc(words)} ${(adsKit(() => pkRetryBtn('ppcn', pxAgain)) || '').replace('sta-btn sm', 'px-btn')}</div>`;
}
// Its "Try again": what is missing is read again, without the wait of ten minutes between two reads.
async function pxAgain() {
  if (W_UNREAD || W_NIGHT_BAD.length || !Object.keys(WDAY.rows).length) W_NIGHT_RUN = 0;     // (last night's run is folded in again after the store)
  if (W_UNREAD) await loadWeekly();
  PXN.run = 0;
  adsKit(() => pkReadAgain());
  await ensurePpcn();
}
// Called when the tab opens: wire once, draw, load Listing Health and the weekly store, read the orders and ad
// units caches (ten-minute throttle), draw again, start the pictures, then fold in last night's run.
async function ensurePpcn() {
  pxWire();
  PX.loading = true;
  PX.step = 0;
  pxRender();
  const step = n => { PX.step = n; if (adsKit(() => adsLoadShown('ppcn'))) pxLoadScreen(true); };
  // --- load data ---
  // (the weekly store beside Listing Health, not after it; one that another page is reading at this moment is waited for, never used half read)
  const store = W_READING || (!WEEKLY.weeks.length && !Object.keys(WEEKLY.rows).length) ? loadWeekly() : null;
  pxAhead();
  const tg = atgLoad();                            // the brands' target ACoS: what every ACoS here is judged by
  const own = typeof loadParentNames === 'function' ? loadParentNames().catch(() => {}) : null;   // the names typed by hand (pxNameOf)
  pwFcLoad().then(known => { if (known && !PX.loading && TAB_NOW === 'ppcn') pxRender(); });   // units in FC transfer: such a size is not out
  if (!H_LOADED) await loadHealthCache();          // ASIN → brand, title, parent and SKU come from here
  await own;
  step(1);
  PX_LOOK = null;
  PW_QTY = null;                                   // stock now, from the same Listing Health snapshot
  await store;
  step(2);
  // Orders and ad units: their own read of the nightly caches, same ten-minute throttle as wNightly.
  if (Date.now() - PXN.run > 600000) {
    try { await pxExtra(); } catch (e) { /* "—" until the next open */ }
  }
  step(3);
  // Seller Central's own day totals for the whole-brand figures (pxAmzOver) — shared with the Sales Dashboard and
  // the Ad Console, one read every ten minutes whichever screen asks.
  try { await tMatchEnsure(); } catch (e) { /* the workbook figures stay */ }
  await tg;
  PX.loading = false;
  // The first opening: the page waits for last night's run too (pxWaiting), when it is going to be read.
  PX.night = !Object.keys(WDAY.rows).length && !W_BUSY && Date.now() - W_NIGHT_RUN > 600000;
  PX.step = 4;
  pxRender();
  pxImages();                                       // pictures fill in when they arrive
  pxCatFill();                                      // categories, once the page has its figures
  pxAmzFill();                                      // parents Listing Health does not know, from Amazon
  // --- last night's run ---
  // The day-by-day store lives in memory only and is filled by the nightly merge — the same call, and
  // the same ten-minute throttle, as the old tab, so opening both costs one merge, not two.
  if (!W_BUSY && Date.now() - W_NIGHT_RUN > 600000) {
    PX.msg = 'Bringing in last night’s figures…';
    pxRender();
    let from = '';
    try { from = await wNightly(); } catch (e) { /* whatever is stored stays on screen */ }
    PX.msg = '';
    PX.night = false;
    if (TAB_NOW === 'ppcn') pxRender();          // (the old tab's WEEKLY.at is its own; not written here)
    pxAmzFill();                                  // ASINs the night added, if Listing Health does not know them
  }
}