/* ================= SALES · THE SALES DASHBOARD AS CHAPTERS: charts, motion and background (23 Nov 2026) =================
 * Screens: the Sales Dashboard (pane paneSales), built EXACTLY like the approved preview Pricing-App/design/sales-dashboard/ — seven
 *          chapters: Sales today (the six numbers + sparklines) · This week, explained (sales/sales-insight.js) · Every day vs last year ·
 *          Your busiest days (calendar heatmap + top products this month) · Your weekly rhythm (weekday polar + channel donut) ·
 *          Month by month · The details (the tables and the Custom Range, folded). A slim sticky bar, one row: brand on the left;
 *          Numbers checked, Refresh today, Story / Compact on the right. Motion and light / dark are the app's own ✨ (#fxBtn, the
 *          Dashboard's switch: localStorage selloraDashFx) and 🌙 (#themeBtn) in the menu bar — this page follows them.
 * Does: DRAWS ONLY. Every number on the page is still written by renderSales (sales/sales-dashboard.js) into the same ids; the charts
 *   read the Sales Dashboard's own sums — nothing is worked out a second way:
 *     sales / units per day   sdDays(channel) — the nightly history with Seller Central's totals laid over (All = Ridhi + CPC)
 *     ad spend per day        Seller Central's ad totals (matchAds SP + SB + SD) on the days Amazon has published — the Overview's rule
 *     last year (daily)       the same WEEKDAY a year back (364 days); the cards and tables keep the same calendar date
 *     monthly                 sdSum, the same windows as the Monthly Comparison table
 *     calendar · weekdays     the same days (the last 13 weeks; the average of the last 8 weeks' complete days)
 *     where sales come from   sdDays of Ridhi and CPC, this month so far (= each channel's MTD)
 *     top products            the nightly per-product days (dailyAsin, read by sales-insight.js viLoad), grouped by parent; ▲/▼ only
 *                             while those days still hold the same days last month
 *     event labels            deals typed in the Deal Calendar (D_PLAN) for the brand on view, and last week's biggest mover — never more
 *                             than 3, never overlapping, never made up
 *   LIBRARIES (jsDelivr, loaded only when the Sales Dashboard opens, each optional): ECharts 5.5.1 (every chart), and — only with motion
 *   on — GSAP 3.12.5 + ScrollTrigger (the same build the Dashboard uses, so one GSAP on the page) and Lenis 1.1.13 (smooth scroll).
 *   MOTION: chapter headings word by word, cards rise and scale in, each chart made when its card comes into view (its own animation),
 *   the numbers count up, faint trend lines draw in, the glow takes each chapter's colour, ~30 data dots rise (canvas, paused when
 *   hidden). ✨ off, reduced motion → all shown at once; phone or Compact → a still background. Story / Compact and ✨ switch at once
 *   (no reload) and are remembered (localStorage sdxMode; ✨ = selloraDashFx). Leaving the page stops Lenis, the triggers and the dots.
 *   NEVER HIDDEN: an entrance on screen that has not started within 1 s (or not finished 3 s later) is shown at once, and a chart on
 *   screen is made; if the motion libraries fail or throw, the page is drawn as with ✨ off (sdcWatch, sdcShowNow, sdcStill).
 * CHAPTER 3, COMPARE AND LIVE (21 Dec 2026, Vishesh — Sellerise-style): 30 days | 90 days | This year | Live.
 *   COMPARE TO (with the three day ranges): Last year (the same weekday 364 days back, as before) · Previous period (as many days
 *     just before the window) · Custom (two dates; day 1 beside day 1, a shorter compare leaves a gap, never 0). DAILY | WEEKLY:
 *     Sunday–Saturday weeks, a part week at either end compared with the same part of the compare days. THE TOTALS ROW (Sales ·
 *     Units · Ad spend, each with its compare total and change): complete days only, today left out on both sides (renderSales'
 *     MTD / YTD rule); ad spend only on the window's days Amazon has published (each with its own compare day), never a
 *     made-up 0. Compare and Daily / Weekly (and the custom dates) are remembered (sdcLs).
 *   LIVE: the day by the hour as a running total, against another day at the same time of day (Live vs Last Year's "same time"
 *     rule: its completed hours plus the same share of the current hour). The hours are read exactly as Live vs Last Year reads
 *     them (window.LiveData first, Apps Script's ?live=yoy where the new backend has no hours) into this page's own SDC.live —
 *     Live vs Last Year's globals (YOY, YOY_KEY, …) are never written. Read again every 5 minutes while on today and visible.
 *   Pure maths for the test: sdcWindow, sdcCmpDays, sdcWeeks, sdcSeries, sdcTotals, sdcSpan, sdcPctTxt, sdcLiveDays, sdcLiveMerge,
 *   sdcLiveCum, sdcLiveSame, sdcFitDx.
 * FULL NAMES ON HOVER (21 Dec 2026): a product name cut short keeps its cut; hovering or tapping it shows the whole name at once in a
 *   small box like the charts' tooltips (any [data-full] on this page, and the top products' y-axis labels: sdcTipAt, sdcChartTips).
 * Main functions: sdcRender (from renderSales), sdcSetup / sdcTeardown, sdcMake (the charts), sdcValueOf, sdcNotes, sdcSparks,
 *   sdcCtlPaint (chapter 3's controls and totals), sdcLiveGo (Live). Every name starts with sdc / SDC. Tests: tests/sales-charts-test.js. */

const SDC_CDN = {
  echarts: 'https://cdn.jsdelivr.net/npm/echarts@5.5.1/dist/echarts.min.js',
  gsap: 'https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js',
  st: 'https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/ScrollTrigger.min.js',
  lenis: 'https://cdn.jsdelivr.net/npm/lenis@1.1.13/dist/lenis.min.js',
};
const sdcLs = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* this visit only */ } } };
// ✨ is the app's one switch (#fxBtn in the menu bar, core/dashboard.js): '0' = off
const sdcFxSaved = () => sdcLs.get('selloraDashFx') !== '0';
// chapter 3's remembered choices: Compare to (ly | prev | custom, with the custom dates "from|to") and Daily / Weekly (day | week)
const sdcSavedDates = () => { const m = /^(\d{4}-\d{2}-\d{2})\|(\d{4}-\d{2}-\d{2})$/.exec(sdcLs.get('sdcCmpDates') || ''); return m ? { from: m[1], to: m[2] } : null; };
const SDC = { metric: 'sales', range: '90', mode: sdcLs.get('sdxMode') === 'compact' ? 'compact' : 'story', fx: sdcFxSaved(),
  cmp: ['prev', 'custom'].includes(sdcLs.get('sdcCmp')) ? sdcLs.get('sdcCmp') : 'ly', by: sdcLs.get('sdcBy') === 'week' ? 'week' : 'day', custom: sdcSavedDates(),
  // Live: the day on view (today | yest | pick), what it is compared with (yest | lw | ly | pick), the hours read (day → { v, at, src })
  live: { day: 'today', dayPick: '', cmp: 'yest', cmpPick: '', got: {}, reading: {}, timer: 0, gen: 0 },
  charts: {}, made: {}, last: null, started: false, up: false, st: [], tw: [], lenis: null, tick: null, dotsRaf: 0, dots: null, lines: false, ech: null, mot: null, gen: 0,
  rev: [], io: null, refT: 0 };
const SDC_TABLES_LS = 'sdTablesOpen';
const SDC_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SDC_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SDC_NF = new Intl.NumberFormat('en-US');
const sdcEsc = s => String(s == null ? '' : s).replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
const sdcDay = iso => `${SDC_MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;
const sdcDowOf = iso => new Date(iso + 'T00:00:00Z').getUTCDay();
const sdcMoney = v => (v < 0 ? '−$' : '$') + SDC_NF.format(Math.round(Math.abs(v)));
const sdcK = v => (Math.abs(v) >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1e3 ? '$' + Math.round(v / 1e3) + 'k' : '$' + Math.round(v));
const sdcPane = () => (typeof document !== 'undefined' && document.getElementById ? document.getElementById('paneSales') : null);
const sdcShown = () => { const p = sdcPane(); return !!p && !p.classList.contains('hide'); };
const sdcReduce = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const sdcPhone = () => typeof innerWidth === 'number' && innerWidth < 760;
const sdcMotion = () => SDC.fx && !sdcReduce();
const sdcBgMotion = () => sdcMotion() && !sdcPhone() && SDC.mode === 'story';

/* ----- the numbers per day (read, never worked out anew) ----- */
const sdcChans = () => (SD_CH === 'ALL' ? ['SP', 'CPC'] : [SD_CH]);   // no Shopify (19 Dec 2026): All = Ridhi + CPC
/** day → value for the channel on view: sales (0) or units (1) from sdDays, ad spend from matchAds; null for a day nobody holds. */
function sdcValueOf(metric) {
  if (metric === 'ads') {
    const brands = SD_CH === 'ALL' ? ['SP', 'CPC'] : [SD_CH];
    const ads = typeof T_MATCH !== 'undefined' && T_MATCH.ads && T_MATCH.ads.d;
    if (!ads || !brands.length) return () => null;
    return day => {
      let s = null;
      brands.forEach(b => {
        const k = ads[b] && ads[b][day];
        if (!k || !k.sp) return;                    // Sponsored Products is the bulk: without it the day is not known (as the Overview)
        s = (s || 0) + [k.sp, k.sb, k.sd].filter(Boolean).reduce((t, a) => t + (Number(a[2]) || 0), 0);
      });
      return s == null ? null : Math.round(s * 100) / 100;
    };
  }
  const i = metric === 'units' ? 1 : 0;
  const maps = sdcChans().map(ch => sdDays(ch));
  return day => {
    let s = null;
    maps.forEach(m => { const v = m[day]; if (v) s = (s || 0) + (Number(v[i]) || 0); });
    return s;
  };
}
/* ----- THE SALES CALENDAR, shared (1 Dec 2026): this page's "Sales calendar" heatmap and Dayparting's "Sales calendar · Amazon"
 * (ads/daypart-cal.js) lay out the same weeks and say a day the same way. Its colour rule is the heatmap's: a value's share of the
 * way from 0 (the chip colour) to the most on show (blue). ----- */
// n rows of Sun–Sat, the last the week holding today: [{ start, days: [7 × 'YYYY-MM-DD'] }].
function sdcCalWeeks(today, n) {
  const start = sdShift(today, -sdcDowOf(today) - 7 * (n - 1));
  return Array.from({ length: n }, (_, w) => ({ start: sdShift(start, w * 7), days: Array.from({ length: 7 }, (_, k) => sdShift(start, w * 7 + k)) }));
}
// A day as both calendars say it: "Wed, Sep 30", then "$14,855 · 376 units" ("(so far)" on today).
const sdcCalHead = d => `${SDC_DOW[sdcDowOf(d)]}, ${sdcDay(d)}`;
const sdcCalLine = (sales, units, d, today) => `${sdcMoney(sales)} · ${units == null ? '—' : SDC_NF.format(units)} units${d === today ? ' (so far)' : ''}`;
const sdcFmt = (metric, v, short) => {
  if (v == null) return '—';
  if (metric === 'units') return SDC_NF.format(Math.round(v));
  if (short && Math.abs(v) >= 1000) return '$' + (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : (v / 1000).toFixed(Math.abs(v) >= 1e4 ? 0 : 1) + 'k');
  return '$' + SDC_NF.format(Math.round(v));
};

/* ----- 3. EVERY DAY VS ...: the window, the days it is compared with, Daily / Weekly and the totals (pure: the test calls them) ----- */
const SDC_CMP_NAME = { ly: 'Last year (same weekday)', prev: 'Previous period', custom: 'Custom dates' };
const sdcDaysFrom = (from, to) => { const out = []; for (let d = from; d <= to; d = sdShift(d, 1)) out.push(d); return out; };
const sdcR2 = v => (v == null ? null : Math.round(v * 100) / 100);
// Values added up, gaps left out: null when there is no value at all (never a made-up 0).
const sdcAddUp = vals => { let s = null; vals.forEach(v => { if (v != null) s = (s || 0) + Number(v); }); return sdcR2(s); };
/** The days on view (US Pacific): the last 30 / 90 FINISHED days and today so far, or 1 Jan to today ('ytd'). There is no custom range here.
 *  (Until 2 Jan 2027 today was one of the 30, and the totals, which leave it out, added up 29 days: less than Amazon's 30.) */
function sdcWindow(range, today) {
  const from = range === 'ytd' ? today.slice(0, 4) + '-01-01' : sdShift(today, -(Number(range) || 90));
  return { from, to: today, days: sdcDaysFrom(from, today) };
}
/** Previous period: as many days as the window, just before it starts (This year → the same count of days before 1 Jan). */
const sdcCmpDefault = days => ({ from: sdShift(days[0], -days.length), to: sdShift(days[0], -1) });
/** Custom compare dates as typed: none after today, From after To swapped; null while either is missing. */
function sdcCustomFix(from, to, today) {
  const ok = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  if (!ok(from) || !ok(to)) return null;
  let a = from > today ? today : from, b = to > today ? today : to;
  if (a > b) [a, b] = [b, a];
  return { from: a, to: b };
}
/** The day each window day is compared with, index by index (null = none: a gap on the chart, never 0).
 *  ly: the same weekday 364 days back · prev: as many days earlier as the window is long · custom: day 1 beside day 1 from
 *  custom.from, and a shorter compare runs out (no custom dates yet: the previous period). */
function sdcCmpDays(days, cmp, custom) {
  if (cmp === 'prev' || (cmp === 'custom' && !custom)) return days.map(d => sdShift(d, -days.length));
  if (cmp === 'custom') return days.map((d, i) => { const c = sdShift(custom.from, i); return c <= custom.to ? c : null; });
  return days.map(d => sdShift(d, -364));
}
/** Sunday–Saturday weeks (the app's week) over the days on view: [{ first, last, idx: [day indexes], n }]. A part week at either
 *  end keeps its real days (n < 7); each week is labelled by its first day on view. */
function sdcWeeks(days) {
  const out = [];
  days.forEach((d, i) => {
    if (!out.length || sdcDowOf(d) === 0) out.push({ first: d, last: d, idx: [], n: 0 });
    const w = out[out.length - 1];
    w.idx.push(i); w.last = d; w.n++;
  });
  return out;
}
/** The chart's points: per day, or per week (by = 'week') — a week's compare value adds up its MATCHING compare days only, so a
 *  part week is compared with a part week. → { labels, ty, was, weeks (null by day) } */
function sdcSeries(days, cmpDays, val, by) {
  const ty = days.map(d => val(d)), was = cmpDays.map(d => (d ? val(d) : null));
  if (by !== 'week') return { labels: days.slice(), ty, was, weeks: null };
  const weeks = sdcWeeks(days);
  return { labels: weeks.map(w => w.first), ty: weeks.map(w => sdcAddUp(w.idx.map(i => ty[i]))), was: weeks.map(w => sdcAddUp(w.idx.map(i => was[i]))), weeks };
}
// The window's days the totals count: COMPLETE DAYS ONLY — today (still running) is left out, and with it its compare day.
const sdcDone = (days, today) => days.map((d, i) => i).filter(i => days[i] !== today);
/** The dates the totals row names: the window's complete days and the compare days beside them (a custom compare may be shorter:
 *  n and cn, the two counts). → { from, to, cFrom, cTo, n, cn, part } */
function sdcSpan(days, cmpDays, today) {
  const keep = sdcDone(days, today), c = keep.map(i => cmpDays[i]).filter(Boolean);
  return { from: keep.length ? days[keep[0]] : null, to: keep.length ? days[keep[keep.length - 1]] : null, cFrom: c[0] || null, cTo: c[c.length - 1] || null,
    n: keep.length, cn: c.length, part: keep.length < days.length };
}
/** One total of the totals row: the window's complete days against the compare days beside them. published (ad spend): only the
 *  window's days Amazon has published count (val is null otherwise), each with its own compare day — so a day not published yet
 *  is left out of BOTH sides, never a made-up 0. → { cur, was, n: the window's days counted } (null = no value at all) */
function sdcTotals(days, cmpDays, val, today, published) {
  const cur = [], was = [];
  sdcDone(days, today).forEach(i => {
    const a = val(days[i]);
    if (published && a == null) return;
    cur.push(a); was.push(cmpDays[i] ? val(cmpDays[i]) : null);
  });
  return { cur: sdcAddUp(cur), was: sdcAddUp(was), n: cur.filter(v => v != null).length };
}
/** "+12.3%" / "−4.0%"; "—" when there is nothing to compare with (a compare total of 0 or none: never +100%). */
const sdcPctTxt = (cur, was) => {
  const p = cur != null && was ? (cur - was) / was * 100 : null;
  return p == null ? '—' : (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p).toFixed(1) + '%';
};
// "Nov 22 – Dec 20", a year added to an end that is not this year's ("Dec 24, 2025 – Jan 21").
const sdcSpanTxt = (a, b, yr) => {
  const one = d => sdcDay(d) + (d.slice(0, 4) !== yr ? ', ' + d.slice(0, 4) : '');
  return a === b ? one(a) : `${one(a)} – ${one(b)}`;
};
/** How far a label centred at x and w wide moves sideways to stay inside lo…hi (0 when it already fits; its text never changes). */
const sdcFitDx = (x, w, lo, hi) => (x + w / 2 > hi ? hi - (x + w / 2) : x - w / 2 < lo ? lo - (x - w / 2) : 0);
// A text's width in px, measured where a canvas is there (else ~6.4 px a character, the label rule of sdcNotes).
let sdcCv = null;
function sdcTextW(text, font) {
  try {
    if (!sdcCv && typeof document !== 'undefined' && document.createElement) sdcCv = document.createElement('canvas').getContext('2d');
    if (sdcCv) { sdcCv.font = font; return sdcCv.measureText(String(text)).width; }
  } catch (e) { /* the rough rule */ }
  return String(text).length * 6.4;
}

/* ----- 3b. LIVE: the day by the hour as a running total, against another day at the same time of day (pure parts first) ----- */
const SDC_LIVE_EVERY = 5 * 60 * 1000;             // as Live vs Last Year (YOY_EVERY)
const SDC_HOUR0 = () => ({ orders: 0, units: 0, sales: 0 });
const sdcHourAdd = (a, b) => ({ orders: a.orders + (b ? Number(b.orders) || 0 : 0), units: a.units + (b ? Number(b.units) || 0 : 0), sales: a.sales + (b ? Number(b.sales) || 0 : 0) });
/** The two days on view and where the compare day's hours come from. L = SDC.live. → { day, cmp, from } — from: 'now' (a day read
 *  on its own: Yesterday = the day before the Live day, or a picked date), 'lastWeek' (7 days back) or 'last' (the same weekday,
 *  364 days back), the last two from the Live day's own answer. No day after today. */
function sdcLiveDays(L, today) {
  const cap = d => (d > today ? today : d);
  const day = L.day === 'yest' ? sdShift(today, -1) : L.day === 'pick' && L.dayPick ? cap(L.dayPick) : today;
  if (L.cmp === 'lw') return { day, cmp: sdShift(day, -7), from: 'lastWeek' };
  if (L.cmp === 'ly') return { day, cmp: sdShift(day, -364), from: 'last' };
  if (L.cmp === 'pick' && L.cmpPick) return { day, cmp: cap(L.cmpPick), from: 'now' };
  return { day, cmp: sdShift(day, -1), from: 'now' };
}
/** One day's answer per brand ({ SP, CPC }) → the brands on view, added hour by hour as Live vs Last Year's yoyView does.
 *  → { keys, day, ly, lw, asOf, now, last, lastWeek } or null when no brand on view was read. */
function sdcLiveMerge(ans, keys) {
  const ks = keys.filter(k => ans && ans[k]);
  if (!ks.length) return null;
  const merge = f => {
    const lists = ks.map(k => ans[k][f] || []);
    const n = Math.max(0, ...lists.map(l => l.length));
    return Array.from({ length: n }, (_, i) => lists.reduce((t, l) => sdcHourAdd(t, l[i]), SDC_HOUR0()));
  };
  const A = ans[ks[0]];
  return { keys: ks, day: A.day, ly: A.ly, lw: A.lw, asOf: A.asOf, now: merge('now'), last: merge('last'), lastWeek: merge('lastWeek') };
}
/** The running total at each hour boundary 0…24 (0 = midnight, 24 = the day's end) from hour rows (index = Pacific hour);
 *  past the rows' end null, unless whole (a finished day: an hour not listed sold nothing). */
function sdcLiveCum(rows, metric, whole) {
  const f = metric === 'units' ? 'units' : 'sales', out = [0];
  let t = 0;
  for (let h = 0; h < 24; h++) {
    if (h >= rows.length && !whole) { out.push(null); continue; }
    t += h < rows.length ? Number(rows[h][f]) || 0 : 0;
    out.push(sdcR2(t));
  }
  return out;
}
/** The compare day by the same moment — Live vs Last Year's "same time" rule: its completed hours, plus the same share (frac) of the
 *  current hour; n = the Live day's hours read so far (the last one a part hour). The whole day when the Live day is a past day. */
function sdcLiveSame(rows, n, frac, live, metric) {
  const f = metric === 'units' ? 'units' : 'sales';
  let t = 0;
  rows.forEach((r, i) => { const v = Number(r && r[f]) || 0; if (!live || i < n - 1) t += v; else if (i === n - 1) t += v * frac; });
  return sdcR2(t);
}
// The share of the current hour gone by at the newest figures (Pacific), as Live vs Last Year: at least 0.02; 1 for a past day.
const sdcPT = ms => (typeof sdPT === 'function' ? sdPT(ms) : new Date(new Date(ms).toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })));
const sdcLiveFrac = (asOf, live) => { if (!live) return 1; const pt = sdcPT(Date.parse(asOf)); return Math.max(0.02, (pt.getMinutes() + pt.getSeconds() / 60) / 60); };
// "6:07 PM (PST)": the newest figures' time, Pacific.
function sdcLiveTime(asOf) {
  try {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).formatToParts(new Date(asOf));
    const g = t => (p.find(x => x.type === t) || {}).value || '';
    return `${g('hour')}:${g('minute')} ${g('dayPeriod').toUpperCase()} (${g('timeZoneName')})`;
  } catch (e) { return ''; }
}
// An hour boundary as the x-axis says it: 0 → "12:00 AM", 18 → "6:00 PM", 24 → "11:59 PM".
const sdcHourTxt = k => (k >= 24 ? '11:59 PM' : `${k % 12 || 12}:00 ${k < 12 ? 'AM' : 'PM'}`);

/* ----- the event labels: real deals and the week's biggest mover — at most 3, never overlapping (two rows) ----- */
function sdcNotes(days, vals, xOf, yOf, metric) {
  const out = [];
  const inView = d => d >= days[0] && d <= days[days.length - 1];
  const peakIn = (a, b) => {
    let best = -1;
    days.forEach((d, i) => { if (d >= a && d <= b && vals[i] != null && (best < 0 || vals[i] > vals[best])) best = i; });
    return best;
  };
  try {
    const brand = SD_CH === 'SP' || SD_CH === 'CPC' ? SD_CH : SD_CH === 'ALL' ? 'ALL' : null;
    const res = metric === 'sales' && brand && typeof viFor === 'function' && typeof VI !== 'undefined' && VI.data ? viFor(brand) : null;
    if (res && res.ok && res.movers.length) {
      const m = res.movers[0];
      const i = peakIn(res.wk.L, sdShift(res.wk.L, 6));
      if (i >= 0) out.push({ i, text: `${m.name.slice(0, 28)}${m.name.length > 28 ? '…' : ''} ${viMoney(m.d, true)}`, tip: `Last week's biggest mover: ${m.full || m.name} ${viMoney(m.d, true)} — ${m.driver.t}`, k: 'mover' });
    }
  } catch (e) { /* no mover label */ }
  try {
    if (typeof D_PLAN !== 'undefined' && D_PLAN && typeof dPlanSpan === 'function') {
      const bmap = typeof dBrandOf === 'function' ? dBrandOf() : new Map();
      Object.entries(D_PLAN).forEach(([key, p]) => {
        if (!p || !p.t) return;
        const at = key.lastIndexOf('|');
        if (at < 0) return;
        const parent = key.slice(0, at), span = dPlanSpan(key.slice(at + 1), p);
        if (!(inView(span.start) || inView(span.end))) return;
        const b = bmap.get(parent) || '';
        if ((SD_CH === 'SP' || SD_CH === 'CPC') && b !== SD_CH) return;
        const i = peakIn(span.start, span.end);
        if (i < 0) return;
        const name = (b && typeof parentName === 'function' && parentName(b, parent, '')) || parent;
        const type = String(p.t).charAt(0) + String(p.t).slice(1).toLowerCase();
        out.push({ i, text: `${type}${p.v ? ' ' + p.v + '%' : ''} · ${String(name).slice(0, 22)}${String(name).length > 22 ? '…' : ''}`,
          tip: `${p.t}${p.v ? ' ' + p.v + '%' : ''} — ${name} (${parent}), ${span.start} → ${span.end} (Deal Calendar)`, k: 'deal', v: vals[i] });
      });
    }
  } catch (e) { /* no deal labels */ }
  const deals = out.filter(n => n.k === 'deal').sort((a, b) => (b.v || 0) - (a.v || 0));
  const picked = [];
  out.filter(n => n.k === 'mover').concat(deals).forEach(n => {
    if (picked.length >= 3) return;
    const w = n.text.length * 6.4 + 18, x = xOf(n.i);
    const row = [0, 1].find(r => !picked.some(p => p.row === r && Math.abs(p.x - x) < (p.w + w) / 2 + 6));
    if (row == null) return;
    picked.push(Object.assign(n, { x, y: yOf(vals[n.i]), w, row }));
  });
  return picked;
}

/* ----- 1. the KPI sparklines: the last 30 days of sales, each card's own days drawn strong (the preview's sparkSvg) ----- */
function sdcSparks(today) {
  if (typeof document === 'undefined' || !document.querySelectorAll) return;
  const from = sdShift(today, -29), yest = sdShift(today, -1), month = today.slice(0, 8) + '01';
  const val = sdcValueOf('sales');
  const days = Array.from({ length: 30 }, (_, i) => sdShift(from, i));
  const vals = days.map(d => val(d) || 0);
  const W = 200, H = 34, max = Math.max(1, ...vals);
  const xy = i => [(i / 29 * W).toFixed(1), (H - 2 - vals[i] / max * (H - 6)).toFixed(1)];
  const all = vals.map((v, i) => (i ? 'L' : 'M') + xy(i).join(',')).join('');
  const own = { today: [today, today], yest: [yest, yest], seven: [sdShift(yest, -6), yest], mtd: [month, today], proj: [month, yest], ytd: [from, today] };
  document.querySelectorAll('#paneSales [data-spark]').forEach(el => {
    const [a, b] = own[el.dataset.spark] || [from, today];
    let path = '', on = false;
    days.forEach((d, i) => { if (d >= a && d <= b) { path += (on ? 'L' : 'M') + xy(i).join(','); on = true; } else on = false; });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="${all}L${W},${H}L0,${H}Z"/>`
      + `<path d="${all}" style="opacity:.35"/><path d="${path || all}"/></svg>`;
    el.title = 'Daily sales, the last 30 days';
  });
  const y = document.getElementById('sdYestp');
  if (y) y.textContent = sdcDay(yest);
}

/* ----- the charts (ECharts), each made when its card comes into view ----- */
const sdcCss = n => getComputedStyle(sdcPane()).getPropertyValue(n).trim();
const sdcColours = () => ({ ink: sdcCss('--sx-ink'), muted: sdcCss('--sx-muted'), line: sdcCss('--sx-line'), blue: sdcCss('--sx-blue'), ly: sdcCss('--sx-ly'),
  card: sdcCss('--sx-card'), up: sdcCss('--sx-up'), down: sdcCss('--sx-down'), chip: sdcCss('--sx-chip'), font: sdcCss('--sx-font'),
  violet: sdcCss('--series-violet'), amber: sdcCss('--series-amber'), shadow: 'color-mix(in srgb,' + sdcCss('--shade') + ' 14%,transparent)' });
const sdcBase = c => ({ animation: sdcMotion(), textStyle: { fontFamily: c.font, color: c.muted },
  tooltip: { backgroundColor: c.card, borderColor: c.line, textStyle: { color: c.ink, fontSize: 12 }, extraCssText: 'border-radius:12px;box-shadow:0 8px 28px ' + c.shadow + ';' } });
const sdcAxisY = (c, fmt) => ({ type: 'value', splitNumber: 4, axisLabel: { color: c.muted, formatter: fmt }, splitLine: { lineStyle: { color: c.line } }, axisLine: { show: false }, axisTick: { show: false } });
const sdcPct = (a, b) => (a != null && b ? (a - b) / b * 100 : null);
const sdcPctHtml = (c, p) => `<b style="color:${p == null ? c.muted : p < 0 ? c.down : c.up}">${p == null ? '—' : (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p).toFixed(1) + '%'}</b>`;

const SDC_MAKERS = {
  daily(c, today, el) {
    if (SDC.range === 'live') return sdcLiveChart(c, today, el);
    const metric = SDC.metric, weekly = SDC.by === 'week';
    const W0 = sdcWindow(SDC.range, today), days = W0.days;
    const custom = SDC.cmp === 'custom' ? sdcCustomOn(days, today) : null;
    const cmpDays = sdcCmpDays(days, SDC.cmp, custom);
    const val = sdcValueOf(metric);
    const S = sdcSeries(days, cmpDays, val, SDC.by);
    const labels = S.labels, ty = S.ty, ly = S.was, lg = sdcLegend(days, custom), yr = today.slice(0, 4);
    sdcNoteSet(metric, custom);
    if (!ty.some(v => v != null)) return { empty: metric === 'ads' ? 'No ad spend from Seller Central for these days yet.' : 'No data yet.' };
    const n = labels.length;
    // today is still running: its piece (its day, or the week holding it) is dashed and apart, so a part day never reads as a fall
    const partial = n > 1 && ty[n - 1] != null && ty[n - 2] != null;
    const tyMain = ty.map((v, i) => (partial && i === n - 1 ? null : v));
    const tyToday = ty.map((v, i) => (partial && i >= n - 2 ? v : null));
    const fmt = v => sdcFmt(metric, v);
    const cw = Math.max(300, (el && el.clientWidth) || 900), W = cw - 80;
    const notes = sdcNotes(labels, tyMain, i => i / Math.max(1, n - 1) * W, v => v, metric);
    // a label that would run past the chart's edge moves sideways to fit (the plot runs 56 px in from the left, 18 px from the right)
    const plotW = cw - 74, lblFont = `600 11px ${c.font || 'sans-serif'}`;
    const dxOf = a => sdcFitDx(a.i / Math.max(1, n - 1) * plotW, sdcTextW(a.text, lblFont) + 18, -52, cw - 60);
    const dayHead = d => `${SDC_DOW[sdcDowOf(d)]}, ${sdcDay(d)}`;
    const cmpShort = { ly: 'vs last year', prev: 'vs the previous period', custom: 'vs the custom dates' }[SDC.cmp] || 'change';
    const tip = i => {
      const a = ty[i], b = ly[i];
      if (!weekly) {
        const d = days[i], cd = cmpDays[i];
        return `<b>${dayHead(d)}</b>${d === today ? ' · so far' : ''}<br>${sdcEsc(lg.a)} <b>${a == null ? '—' : fmt(a)}</b><br>`
          + `${sdcEsc(lg.b)} · ${cd ? `${dayHead(cd)} ${cd.slice(0, 4)}` : 'no day'} <b>${b == null ? '—' : fmt(b)}</b><br>${cmpShort} ${sdcPctHtml(c, sdcPct(a, b))}`;
      }
      const w = S.weeks[i], cd = w.idx.map(k => cmpDays[k]).filter(Boolean), holds = w.idx.some(k => days[k] === today);
      const cTxt = cd.length ? sdcSpanTxt(cd[0], cd[cd.length - 1], yr) + (cd.length !== w.n ? ` (${cd.length} day${cd.length === 1 ? '' : 's'})` : '') : 'no days';
      return `<b>Week of ${dayHead(w.first)}</b>${w.n < 7 ? ` (${w.n} day${w.n === 1 ? '' : 's'})` : ''}${holds ? ' · so far' : ''}<br>`
        + `${sdcSpanTxt(w.first, w.last, yr)} <b>${a == null ? '—' : fmt(a)}</b><br>${sdcEsc(lg.b)} · ${cTxt} <b>${b == null ? '—' : fmt(b)}</b><br>${cmpShort} ${sdcPctHtml(c, sdcPct(a, b))}`;
    };
    return Object.assign(sdcBase(c), {
      grid: { left: 56, right: 18, top: 50, bottom: 34 },
      tooltip: Object.assign(sdcBase(c).tooltip, { trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: c.muted, type: 'dashed' } },
        formatter: ps => tip(ps[0].dataIndex) }),
      xAxis: { type: 'category', data: labels, boundaryGap: false, axisLabel: { color: c.muted, formatter: sdcDay, hideOverlap: true }, axisLine: { lineStyle: { color: c.line } }, axisTick: { show: false } },
      yAxis: sdcAxisY(c, v => (metric === 'units' ? SDC_NF.format(v) : sdcK(v))),
      series: [
        { name: lg.b, type: 'line', data: ly, smooth: 0.35, symbol: weekly ? 'circle' : 'none', symbolSize: 5, connectNulls: false, lineStyle: { color: c.ly, width: 2, type: [6, 5] }, itemStyle: { color: c.ly }, z: 1 },
        { name: lg.a, type: 'line', data: tyMain, smooth: 0.35, symbol: weekly ? 'circle' : 'none', symbolSize: 6, connectNulls: false, lineStyle: { color: c.blue, width: 2.5 }, itemStyle: { color: c.blue }, z: 2,
          areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: c.blue + '40' }, { offset: 1, color: c.blue + '00' }] } },
          markPoint: { symbol: 'circle', symbolSize: 9, itemStyle: { color: c.card, borderColor: c.blue, borderWidth: 2 },
            label: { show: true, position: 'top', distance: 10, color: c.ink, fontSize: 11, fontWeight: 600, backgroundColor: c.card, borderColor: c.line, borderWidth: 1, borderRadius: 10, padding: [3, 8], formatter: p => p.data.text },
            tooltip: { formatter: p => sdcEsc(p.data.tip) },
            data: notes.map(a => ({ coord: [labels[a.i], tyMain[a.i]], text: a.text, tip: a.tip, label: { offset: [dxOf(a), -a.row * 24] }, itemStyle: a.k === 'mover' ? { color: c.card, borderColor: c.down, borderWidth: 2 } : undefined })) } },
        { name: weekly ? 'This week so far' : 'Today so far', type: 'line', data: tyToday, symbol: 'none', lineStyle: { color: c.blue, width: 2, type: [2, 4] }, z: 2, tooltip: { show: false } },
      ],
      animationDuration: 1600, animationEasing: 'cubicOut',
    });
  },
  heat(c, today) {
    const val = sdcValueOf('sales'), units = sdcValueOf('units');
    const data = [], rows = [];
    let max = 1;
    sdcCalWeeks(today, 13).forEach((wk, w) => {
      rows.push(sdcDay(wk.start));
      wk.days.forEach((d, k) => {
        const v = d > today ? null : val(d);
        if (v == null) return;
        max = Math.max(max, v);
        data.push({ value: [k, w, Math.round(v * 100) / 100], units: units(d), date: d });
      });
    });
    if (!data.length) return { empty: 'No data yet.' };
    return Object.assign(sdcBase(c), {
      grid: { left: 52, right: 8, top: 26, bottom: 8 },
      tooltip: Object.assign(sdcBase(c).tooltip, { formatter: p => `<b>${sdcCalHead(p.data.date)}</b><br>${sdcCalLine(p.value[2], p.data.units, p.data.date, today)}` }),
      xAxis: { type: 'category', data: SDC_DOW, position: 'top', axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: c.muted }, splitArea: { show: false } },
      yAxis: { type: 'category', data: rows, inverse: true, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: c.muted, fontSize: 11 } },
      visualMap: { show: false, min: 0, max, inRange: { color: [c.chip, c.blue] } },
      series: [{ type: 'heatmap', data, itemStyle: { borderRadius: 7, borderColor: c.card, borderWidth: 4 }, emphasis: { itemStyle: { borderColor: c.ink, borderWidth: 2 } },
        animationDelay: i => i * 9, animationDuration: 500 }],
    });
  },
  top(c, today) {
    const sub = document.getElementById('sdxTopSub');
    const say = t => { if (sub) sub.textContent = t; };
    const D = typeof VI !== 'undefined' && VI.data && VI.data.days;
    if (!D || !D.d) { say('This month so far.'); return { empty: typeof VI !== 'undefined' && VI.busy ? 'Reading the per-product days…' : 'The per-product days are not read yet.' }; }
    const brands = SD_CH === 'ALL' ? ['SP', 'CPC'] : [SD_CH];
    const upTo = D.upTo && D.upTo < today ? D.upTo : sdShift(today, -1);
    const mStart = today.slice(0, 8) + '01';
    if (upTo < mStart) { say('This month so far.'); return { empty: 'No per-product day of this month yet — the nightly run brings yesterday.' }; }
    const dom = +upTo.slice(8, 10);
    const pm = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 2, 1));
    const pmDays = new Date(Date.UTC(pm.getUTCFullYear(), pm.getUTCMonth() + 1, 0)).getUTCDate();
    const pStart = pm.toISOString().slice(0, 10), pEnd = sdShift(pStart, Math.min(dom, pmDays) - 1);
    const held = !!D.from && D.from <= pStart;
    const g = {};
    Object.entries(D.d).forEach(([asin, byDay]) => {
      const b = (D.brand && D.brand[asin]) || '';
      if (!brands.includes(b)) return;
      const parent = typeof wParentOf === 'function' ? wParentOf(asin) : asin;
      const k = b + '|' + parent;
      const o = g[k] || (g[k] = { name: (typeof viNameOf === 'function' && viNameOf(parent, asin, b)) || parent, now: 0, was: 0, u: 0 });
      Object.entries(byDay || {}).forEach(([day, v]) => {
        if (day >= mStart && day <= upTo) { o.now += Number(v[1]) || 0; o.u += Number(v[0]) || 0; }
        else if (held && day >= pStart && day <= pEnd) o.was += Number(v[1]) || 0;
      });
    });
    const P = Object.values(g).filter(o => o.now > 0).sort((a, b) => b.now - a.now).slice(0, 8)
      .map(o => ({ name: String(o.name).replace(/^~\s*/, ''), now: Math.round(o.now * 100) / 100, u: o.u, p: held && o.was ? Math.round((o.now - o.was) / o.was * 100) : null }));
    say(held ? `This month to ${sdcDay(upTo)} (the nightly per-product days), against the same days last month.`
      : `This month to ${sdcDay(upTo)} (the nightly per-product days). Last month's same days are past those 45 days, so no change % today.`);
    if (!P.length) return { empty: 'No product has sold this month yet.' };
    return Object.assign(sdcBase(c), {
      grid: { left: 172, right: 118, top: 4, bottom: 4 },
      tooltip: Object.assign(sdcBase(c).tooltip, { formatter: p => `<b>${sdcEsc(P[p.dataIndex].name)}</b><br>${sdcMoney(p.value)} · ${SDC_NF.format(P[p.dataIndex].u)} units`
        + (P[p.dataIndex].p == null ? '' : ` · ${P[p.dataIndex].p < 0 ? '▼' : '▲'} ${Math.abs(P[p.dataIndex].p)}% vs the same days last month`) }),
      xAxis: { type: 'value', show: false },
      // the names stay cut at 160 px; hovering (or tapping) a cut one shows its full name (triggerEvent → sdcChartTips)
      yAxis: { type: 'category', inverse: true, data: P.map(p => p.name), triggerEvent: true, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: c.ink, fontSize: 13, width: 160, overflow: 'truncate', align: 'right', margin: 12 } },
      series: [{ type: 'bar', data: P.map(p => p.now), barWidth: 16, showBackground: true, backgroundStyle: { color: c.chip, borderRadius: 8 },
        itemStyle: { color: c.blue, borderRadius: 8 },
        label: { show: true, position: 'right', distance: 10, formatter: p => { const x = P[p.dataIndex].p; return `{v|${sdcMoney(p.value)}}` + (x == null ? '' : `  {${x < 0 ? 'd' : 'u'}|${x < 0 ? '▼' : '▲'}${Math.abs(x)}%}`); },
          rich: { v: { color: c.ink, fontWeight: 600, fontSize: 13 }, u: { color: c.up, fontWeight: 700, fontSize: 12 }, d: { color: c.down, fontWeight: 700, fontSize: 12 } } },
        animationDelay: i => i * 90, animationDuration: 900, animationEasing: 'cubicOut' }],
    });
  },
  polar(c, today) {
    const val = sdcValueOf('sales');
    const sum = [0, 0, 0, 0, 0, 0, 0], n = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 1; i <= 56; i++) { const d = sdShift(today, -i), v = val(d); if (v == null) continue; sum[sdcDowOf(d)] += v; n[sdcDowOf(d)]++; }
    const v = sum.map((s, i) => (n[i] ? Math.round(s / n[i]) : 0));
    if (!v.some(Boolean)) return { empty: 'No data yet.' };
    const best = v.indexOf(Math.max(...v));
    const lab = document.getElementById('sdxBest');
    if (lab) lab.innerHTML = `Average of the last 8 weeks — <b>${['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'][best]}</b> sell most (${sdcMoney(v[best])}).`;
    return Object.assign(sdcBase(c), {
      polar: { radius: ['14%', '82%'] },
      angleAxis: { type: 'category', data: SDC_DOW, startAngle: 90, axisLine: { lineStyle: { color: c.line } }, axisTick: { show: false }, axisLabel: { color: c.muted, fontWeight: 600 } },
      radiusAxis: { axisLabel: { show: false }, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: c.line } } },
      tooltip: Object.assign(sdcBase(c).tooltip, { formatter: p => `<b>${SDC_DOW[p.dataIndex]}</b><br>${sdcMoney(p.value)} on an average day` }),
      series: [{ type: 'bar', coordinateSystem: 'polar', roundCap: true, barWidth: '62%', data: v.map((x, i) => ({ value: x, itemStyle: { color: i === best ? c.blue : c.blue + '55' } })),
        animationDuration: 1500, animationEasing: 'elasticOut', animationDelay: i => i * 70 }],
    });
  },
  donut(c, today) {
    const mS = today.slice(0, 8) + '01';
    const part = ch => { const m = sdDays(ch); let s = 0; Object.keys(m).forEach(d => { if (d >= mS && d <= today) s += Number(m[d][0]) || 0; }); return Math.round(s * 100) / 100; };
    const parts = [['Amazon · Ridhi', part('SP'), c.blue], ['Amazon · CPC', part('CPC'), c.violet]];
    const total = parts.reduce((s, p) => s + p[1], 0);
    if (!total) return { empty: 'No sales this month yet.' };
    return Object.assign(sdcBase(c), {
      tooltip: Object.assign(sdcBase(c).tooltip, { trigger: 'item', formatter: p => `<b>${p.name}</b><br>${sdcMoney(p.value)} · ${p.percent}%` }),
      legend: { bottom: 0, icon: 'circle', itemWidth: 9, itemHeight: 9, textStyle: { color: c.muted } },
      title: { text: sdcK(total), subtext: 'this month', left: 'center', top: '36%', textStyle: { color: c.ink, fontSize: 26, fontWeight: 700 }, subtextStyle: { color: c.muted, fontSize: 12 } },
      series: [{ type: 'pie', radius: ['56%', '78%'], center: ['50%', '45%'], avoidLabelOverlap: true, label: { show: false },
        itemStyle: { borderRadius: 10, borderColor: c.card, borderWidth: 4 }, data: parts.map(p => ({ name: p[0], value: p[1], itemStyle: { color: p[2] } })),
        animationType: 'scale', animationEasing: 'elasticOut', animationDuration: 1300 }],
    });
  },
  month(c, today) {
    const yr = today.slice(0, 4), lyr = String(Number(yr) - 1), ty = [], ly = [];
    for (let m = 0; m < 12; m++) {
      const mm = String(m + 1).padStart(2, '0');
      const last = new Date(Date.UTC(Number(yr), m + 1, 0)).toISOString().slice(0, 10);
      ty.push(`${yr}-${mm}-01` > today ? null : sdSum(`${yr}-${mm}-01`, last)[0]);   // the Monthly Comparison table's own sums
      ly.push(sdSum(`${lyr}-${mm}-01`, `${lyr}-${mm}-31`)[0]);
    }
    return Object.assign(sdcBase(c), {
      grid: { left: 56, right: 14, top: 20, bottom: 30 },
      tooltip: Object.assign(sdcBase(c).tooltip, { trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: c.chip + '88' } },
        formatter: ps => { const i = ps[0].dataIndex, a = ty[i], b = ly[i];
          return `<b>${SDC_MON[i]}</b><br>${yr} <b>${a == null ? '—' : sdcMoney(a)}</b><br>${lyr} <b>${sdcMoney(b)}</b><br>change ${sdcPctHtml(c, sdcPct(a, b))}`; } }),
      xAxis: { type: 'category', data: SDC_MON, axisLine: { lineStyle: { color: c.line } }, axisTick: { show: false }, axisLabel: { color: c.muted } },
      yAxis: sdcAxisY(c, sdcK),
      series: [
        { name: 'This year', type: 'bar', data: ty, barGap: '12%', barWidth: '28%', itemStyle: { color: c.blue, borderRadius: [7, 7, 0, 0] }, animationDelay: i => i * 70 },
        { name: 'Last year', type: 'bar', data: ly, barWidth: '28%', itemStyle: { color: c.ly + '99', borderRadius: [7, 7, 0, 0] }, animationDelay: i => i * 70 + 35 },
      ],
      animationDuration: 900, animationEasing: 'cubicOut',
    });
  },
};
/** Make (or remake) one chart from the data on view. */
function sdcMake(key) {
  const el = document.querySelector(`#paneSales [data-chart="${key}"]`);
  if (!el || !SDC.last) return;
  if (!window.echarts) { el.innerHTML = `<div class="sdx-chart-fail">${SDC.ech ? 'The chart library did not load — the numbers above are still right.' : 'Loading the chart…'}</div>`; return; }
  let opt;
  try { opt = SDC_MAKERS[key](sdcColours(), SDC.last.today, el); } catch (e) { opt = { empty: 'This chart could not be drawn: ' + ((e && e.message) || e) }; }
  if (opt.empty) {
    if (SDC.charts[key]) { SDC.charts[key].dispose(); delete SDC.charts[key]; }
    el.innerHTML = `<div class="sdx-chart-fail">${sdcEsc(opt.empty)}</div>`;
    SDC.made[key] = true;
    sdcRefresh();
    return;
  }
  if (SDC.charts[key] && SDC.charts[key].getDom() !== el) { SDC.charts[key].dispose(); delete SDC.charts[key]; }
  if (!SDC.charts[key]) { el.innerHTML = ''; SDC.charts[key] = window.echarts.init(el, null, { renderer: 'svg' }); sdcChartTips(SDC.charts[key]); }
  SDC.charts[key].setOption(opt, true);
  SDC.made[key] = true;
  sdcRefresh();
}
const sdcRemakeMade = () => Object.keys(SDC.made).forEach(sdcMake);
const sdcMakeAll = () => document.querySelectorAll('#paneSales [data-chart]').forEach(el => sdcMake(el.dataset.chart));

/* ----- 3. the chapter's controls: Compare to, Daily / Weekly, the totals row, the legend and the lines under the heading ----- */
const sdcEl = id => (typeof document !== 'undefined' && document.getElementById ? document.getElementById(id) : null);
// The custom compare dates in use: as typed (none after today, swapped when back to front), else the previous period.
const sdcCustomOn = (days, today) => (SDC.custom && sdcCustomFix(SDC.custom.from, SDC.custom.to, today)) || sdcCmpDefault(days);
/** The legend's two names: { a: the window, b: what it is compared with }. */
function sdcLegend(days, custom) {
  if (SDC.cmp === 'ly') return { a: 'This year', b: 'Same weekday last year' };
  const a = SDC.range === 'ytd' ? 'This year' : `Last ${days.length} days`;
  if (SDC.cmp === 'custom' && custom) return { a, b: sdcSpanTxt(custom.from, custom.to, days[days.length - 1].slice(0, 4)) };
  return { a, b: 'Previous period' };
}
// #sdcNote: the days, and which compare rule is on.
function sdcNoteSet(metric, custom) {
  const note = sdcEl('sdcNote');
  if (!note) return;
  const wk = SDC.by === 'week' ? ' Weekly: Sunday–Saturday weeks; a part week at either end is compared with the same part of the compare days.' : '';
  const rule = SDC.cmp === 'prev' ? 'Previous period: as many days just before the window, day 1 beside day 1.'
    : SDC.cmp === 'custom' && custom ? `Custom: ${sdcSpanTxt(custom.from, custom.to, '')} beside the window, day 1 beside day 1; a shorter compare leaves a gap (never 0).`
      : 'Last year: the same weekday a year back (364 days), so a Saturday sits beside a Saturday.';
  note.textContent = (metric === 'ads'
    ? 'Ad spend: Seller Central\'s ad totals (Sponsored Products + Brands + Display), on the days Amazon has published them. '
    : 'US Pacific days; today is still running (dashed). ') + rule + wk;
}
// The Ad spend button: off while Live is on (Amazon gives no ad spend by the hour).
function sdcAdsBtn() {
  const ads = typeof document !== 'undefined' && document.querySelector ? document.querySelector('#sdcMetric [data-m="ads"]') : null;
  if (!ads) return;
  const live = SDC.range === 'live';
  ads.disabled = live;
  ads.title = live ? 'Not by the hour' : 'Seller Central\'s ad totals per day';
}
// One card of the totals row: this window's total, the compare total and the change (ad spend's change in a neutral colour).
function sdcSumCard(label, metric, t, neutral, extra) {
  const p = t.cur != null && t.was ? (t.cur - t.was) / t.was * 100 : null;
  const badge = p == null ? '<span class="sdx-delta flat">—</span>'
    : `<span class="sdx-delta ${neutral ? 'flat' : p < 0 ? 'down' : 'up'}">${p < 0 ? '▼' : '▲'} ${Math.abs(p).toFixed(1)}%</span>`;
  return `<div class="sdx-sum-c"><div class="sdx-sum-l">${label}</div><div class="sdx-sum-v">${sdcFmt(metric, t.cur)}</div>`
    + `<div class="sdx-sum-s"><span>vs ${sdcFmt(metric, t.was)}</span>${badge}</div>${extra ? `<div class="sdx-sum-x">${extra}</div>` : ''}</div>`;
}
/** The totals row and the line above it (Sales · Units · Ad spend), for the window and compare choice on view. */
function sdcSumPaint(today) {
  const box = sdcEl('sdcSum'), line = sdcEl('sdcSumLine');
  if (!box || !today || typeof sdDays !== 'function') return;
  const days = sdcWindow(SDC.range, today).days, custom = SDC.cmp === 'custom' ? sdcCustomOn(days, today) : null;
  const cmpDays = sdcCmpDays(days, SDC.cmp, custom), sp = sdcSpan(days, cmpDays, today), yr = today.slice(0, 4);
  if (line) {
    line.textContent = !sp.from ? 'No complete day in this window yet.'
      : `${sdcSpanTxt(sp.from, sp.to, yr)}${sp.cn !== sp.n ? ` (${sp.n} days)` : ''} vs ${sp.cFrom ? sdcSpanTxt(sp.cFrom, sp.cTo, yr) : 'no days'}`
        + `${sp.cn !== sp.n && sp.cn ? ` (${sp.cn} day${sp.cn === 1 ? '' : 's'})` : ''} · ${SDC_CMP_NAME[SDC.cmp]}${sp.part ? ' · complete days' : ''}`;
  }
  const done = sdcDone(days, today).length;
  const S = sdcTotals(days, cmpDays, sdcValueOf('sales'), today), U = sdcTotals(days, cmpDays, sdcValueOf('units'), today);
  const A = sdcTotals(days, cmpDays, sdcValueOf('ads'), today, true);
  const adsNote = A.n && A.n < done ? `${A.n} of ${done} days Amazon has published` : !A.n ? 'Amazon has not published these days' : '';
  box.innerHTML = sdcSumCard('Sales', 'sales', S) + sdcSumCard('Units', 'units', U) + sdcSumCard('Ad spend', 'ads', A, true, adsNote);
}
/** Chapter 3's controls as SDC says: the buttons pressed, what shows (Live hides Compare to, Daily / Weekly and the totals; the
 *  custom dates show with Custom), the legend, the line under the heading and the totals. */
function sdcCtlPaint() {
  if (typeof document === 'undefined' || !document.getElementById) return;
  const live = SDC.range === 'live', today = (SDC.last && SDC.last.today) || (typeof sdToday === 'function' ? sdToday() : '');
  sdcSeg('sdcMetric', 'm', SDC.metric); sdcSeg('sdcRange', 'r', SDC.range); sdcSeg('sdcCmp', 'c', SDC.cmp); sdcSeg('sdcBy', 'b', SDC.by);
  sdcAdsBtn();
  const show = (id, on) => { const e = sdcEl(id); if (e) e.hidden = !on; };
  show('sdcCmpRow', !live); show('sdcSumBox', !live); show('sdcLegend', !live); show('sdcLive', live);
  show('sdcCmpDates', !live && SDC.cmp === 'custom');
  const sub = sdcEl('sdcSub'), each = SDC.by === 'week' ? 'week' : 'day';
  if (live) {
    sdcLivePickers(today);
    const D = sdcLiveDays(SDC.live, today);
    if (sub) sub.textContent = `${D.day === today ? 'Today' : sdcDay(D.day)} by the hour in blue, ${sdcLiveCmpName(D, today).toLowerCase()} in grey — running totals. Hover any hour for the gap.`;
    return;
  }
  if (!today) return;
  const days = sdcWindow(SDC.range, today).days, custom = SDC.cmp === 'custom' ? sdcCustomOn(days, today) : null, lg = sdcLegend(days, custom);
  const a = sdcEl('sdcLgA'), b = sdcEl('sdcLgB');
  if (a) a.textContent = lg.a;
  if (b) b.textContent = lg.b;
  if (sub) sub.textContent = SDC.cmp === 'ly' ? `This year in blue, the same weekday last year in grey. Hover any ${each} for the gap.`
    : `${lg.a} in blue, ${SDC.cmp === 'prev' ? `the ${days.length} days just before them` : lg.b} in grey${SDC.cmp === 'custom' ? ', day 1 beside day 1' : ''}. Hover any ${each} for the gap.`;
  const f = sdcEl('sdcCmpFrom'), t = sdcEl('sdcCmpTo');
  if (custom && f && t) { f.max = today; t.max = today; if (f.value !== custom.from) f.value = custom.from; if (t.value !== custom.to) t.value = custom.to; }
  sdcSumPaint(today);
}

/* ----- 3b. LIVE: reading the hours, the two pickers, the two big numbers and the chart ----- */
/** One day's hours for both brands, read exactly as Live vs Last Year reads them: Sellora's backend first (window.LiveData), Apps
 *  Script (?live=yoy) where it has no hours for that day. Kept in SDC.live.got (never in YOY*); today again after 5 minutes. */
async function sdcLiveRead(day, force) {
  const L = SDC.live, c = L.got[day], today = sdToday();
  if (c && !force && (day !== today || Date.now() - c.at < SDC_LIVE_EVERY)) return c.v;
  if (L.reading[day]) return L.reading[day];
  const p = (async () => {
    let v = null, src = '';
    const LD = typeof window !== 'undefined' ? window.LiveData : null;
    if (LD) {
      try {
        const pd = await LD.load(day);
        if (LD.ready(pd, day)) { v = { SP: LD.brandYoy(pd, 'SP'), CPC: LD.brandYoy(pd, 'CPC') }; src = 'Sellora\'s backend'; }
      } catch (e) { v = null; }
    }
    if (!v && typeof baCall === 'function') {
      const got = await Promise.all(['SP', 'CPC'].map(b => baCall({ live: 'yoy', brand: b, day, ly: sdShift(day, -364) })
        .then(r => (r && Array.isArray(r.now) && r.now.length ? r : null), () => null)));
      if (got.some(Boolean)) { v = { SP: got[0], CPC: got[1] }; src = 'Apps Script'; }
    }
    L.got[day] = { v, at: Date.now(), src };
    return v;
  })();
  L.reading[day] = p;
  try { return await p; } finally { delete L.reading[day]; }
}
/** Live on: read the Live day (and the compare day, when it is read on its own), then draw. force = read today again. */
async function sdcLiveGo(force) {
  const L = SDC.live, today = sdToday(), D = sdcLiveDays(L, today), gen = ++L.gen;
  sdcLiveTimer();
  const need = D.from === 'now' && D.cmp !== D.day ? [D.day, D.cmp] : [D.day];
  if (SDC.made.daily) sdcMake('daily');             // "--" and "Reading the hours…" until the figures arrive
  await Promise.all(need.map(d => sdcLiveRead(d, !!force && d === today).catch(() => null)));
  if (gen !== L.gen || SDC.range !== 'live') return;
  sdcCtlPaint();
  if (SDC.made.daily) sdcMake('daily');
}
/** The 5-minute re-read: runs only while Live is on today, the page is up and the tab is visible; stops otherwise. */
function sdcLiveTimer() {
  const L = SDC.live, today = typeof sdToday === 'function' ? sdToday() : '';
  const hidden = typeof document !== 'undefined' && document.hidden;
  const run = SDC.range === 'live' && SDC.up && sdcShown() && !hidden && sdcLiveDays(L, today).day === today;
  if (run && !L.timer) L.timer = setInterval(() => { if (SDC.range === 'live' && SDC.up && sdcShown() && !document.hidden) sdcLiveGo(true); else sdcLiveTimer(); }, SDC_LIVE_EVERY);
  else if (!run && L.timer) { clearInterval(L.timer); L.timer = 0; }
}
/** A range button: 30 / 90 / ytd, or 'live' (Ad spend goes off and Sales comes on; back on when Live is left). */
function sdcPickRange(r) {
  SDC.range = r;
  if (r === 'live' && SDC.metric === 'ads') SDC.metric = 'sales';
  sdcCtlPaint();
  if (r === 'live') sdcLiveGo();
  else sdcLiveTimer();
}
// The compare day in words: "Yesterday" (the day before the Live day: "Day before" when that is not today), "Same day last week" …
function sdcLiveCmpName(D, today) {
  const L = SDC.live;
  return L.cmp === 'lw' ? 'Same day last week' : L.cmp === 'ly' ? 'Same day last year' : L.cmp === 'pick' && L.cmpPick ? sdcDay(D.cmp) + (D.cmp.slice(0, 4) !== today.slice(0, 4) ? ', ' + D.cmp.slice(0, 4) : '')
    : D.day === today ? 'Yesterday' : 'Day before';
}
// The two pickers as SDC.live says (a date box shows with "Pick a date"; no date after today).
function sdcLivePickers(today) {
  const L = SDC.live, D = sdcLiveDays(L, today);
  const dSel = sdcEl('sdcLiveDay'), cSel = sdcEl('sdcLiveCmp'), dPick = sdcEl('sdcLiveDayPick'), cPick = sdcEl('sdcLiveCmpPick');
  if (dSel && dSel.value !== L.day) dSel.value = L.day;
  if (cSel && cSel.value !== L.cmp) cSel.value = L.cmp;
  const yo = cSel && cSel.querySelector ? cSel.querySelector('option[value="yest"]') : null;
  if (yo) yo.textContent = D.day === today ? 'Yesterday' : 'Day before';
  [[dPick, L.day === 'pick', D.day], [cPick, L.cmp === 'pick', D.cmp]].forEach(([el, on, v]) => {
    if (!el) return;
    el.hidden = !on;
    el.max = today;
    if (on && el.value !== v) el.value = v;
  });
}
/** The two big numbers and the change badge. o: { now, nowAt, cmp, cmpAt, pct: [a, b] } — "--" until the figures arrive. */
function sdcLiveHead(o) {
  const put = (id, t) => { const e = sdcEl(id); if (e) e.textContent = t; };
  put('sdcLiveNow', o.now || '--'); put('sdcLiveNowAt', o.nowAt || ''); put('sdcLiveCmpV', o.cmp || '--'); put('sdcLiveCmpAt', o.cmpAt || '');
  const b = sdcEl('sdcLiveChg');
  if (!b) return;
  const p = o.pct ? sdcPct(o.pct[0], o.pct[1]) : null;
  b.textContent = p == null ? '—' : `${p < 0 ? '▼' : '▲'} ${Math.abs(p).toFixed(1)}%`;
  b.className = 'sdx-delta ' + (p == null ? 'flat' : p < 0 ? 'down' : 'up');
}
/** The Live chart: the running total by the hour, 12:00 AM → 11:59 PM (Pacific). Blue = the Live day, stopping at the newest
 *  figures; grey = the compare day, the whole day, with a dot at "now". Sales or Units; Ridhi / CPC / All (added hour by hour). */
function sdcLiveChart(c, today, el) {
  const L = SDC.live, D = sdcLiveDays(L, today), metric = SDC.metric === 'units' ? 'units' : 'sales', fmt = v => sdcFmt(metric, v);
  const live = D.day === today, A = L.got[D.day], B = D.from === 'now' ? L.got[D.cmp] : A, yr = today.slice(0, 4);
  const dayTxt = d => `${SDC_DOW[sdcDowOf(d)]}, ${sdcDay(d)}${d.slice(0, 4) !== yr ? ' ' + d.slice(0, 4) : ''}`;
  const note = sdcEl('sdcNote');
  if (note) note.textContent = 'US Pacific hours; running totals of Amazon\'s orders, read as Live vs Last Year reads them. '
    + (live ? 'The grey number is that day by the same time of day: its finished hours plus the same share of the current hour. Read again every 5 minutes.' : 'A past day is a whole day on both sides.');
  if (!A) { sdcLiveHead({}); return { empty: 'Reading the hours…' }; }
  const Va = A.v ? sdcLiveMerge(A.v, sdcChans()) : null;
  if (!Va || !Va.now.length) { sdcLiveHead({ nowAt: ' · no hour-by-hour figures' }); return { empty: `No hour-by-hour figures for that day (${dayTxt(D.day)}).` }; }
  // the compare day's hours: null while still reading, [] when there are none
  let crow;
  if (D.from === 'now') { const Vb = B && B.v ? sdcLiveMerge(B.v, sdcChans()) : null; crow = Vb && Vb.now.length ? Vb.now : B ? [] : null; }
  else crow = Va[D.from] && Va[D.from].length ? Va[D.from] : [];
  const cDay = D.from === 'last' ? Va.ly || D.cmp : D.from === 'lastWeek' ? Va.lw || D.cmp : D.cmp;
  const n = Va.now.length, frac = sdcLiveFrac(Va.asOf, live);
  const nowTot = sdcLiveSame(Va.now, n, 1, false, metric), has = !!(crow && crow.length);
  const cmpTot = has ? sdcLiveSame(crow, n, frac, live, metric) : null;
  const at = live ? ' / ' + sdcLiveTime(Va.asOf) : ' / whole day';
  sdcLiveHead({ now: fmt(nowTot), nowAt: at, cmp: has ? fmt(cmpTot) : '--', cmpAt: has ? at : crow ? ' · No hour-by-hour figures for that day' : '', pct: has ? [nowTot, cmpTot] : null });
  const cNow = sdcLiveCum(Va.now, metric, !live), cCmp = has ? sdcLiveCum(crow, metric, true) : null;
  const nowX = live ? Math.min(24, n - 1 + frac) : 24;
  const xs = Array.from({ length: 25 }, (_, k) => k);
  if (!xs.includes(nowX)) xs.push(nowX);
  xs.sort((a, b) => a - b);
  const blueAt = x => (x === nowX ? nowTot : x < nowX ? cNow[x] : null);
  const greyAt = x => (!cCmp ? null : live && x === nowX ? cmpTot : cCmp[x]);
  const nowName = `${live ? 'Today' : 'Live day'} · ${dayTxt(D.day)}`, cmpName = `${sdcLiveCmpName(D, today)} · ${dayTxt(cDay)}`;
  const step = sdcPhone() ? 6 : 3;
  const dots = live ? [{ value: [nowX, nowTot], itemStyle: { color: c.blue } }].concat(has ? [{ value: [nowX, cmpTot], itemStyle: { color: c.card, borderColor: c.ly, borderWidth: 2 } }] : []) : [];
  return Object.assign(sdcBase(c), {
    grid: { left: 56, right: 34, top: 24, bottom: 34 },
    tooltip: Object.assign(sdcBase(c).tooltip, { trigger: 'axis', axisPointer: { type: 'line', snap: true, lineStyle: { color: c.muted, type: 'dashed' } },
      formatter: ps => {
        const g = ps.find(p => p.seriesId === 'sdcCmp') || ps.find(p => p.seriesId === 'sdcNow') || ps[0];
        const x = g && g.value ? g.value[0] : 0, a = blueAt(x), b = greyAt(x);
        const head = live && x === nowX ? sdcLiveTime(Va.asOf).replace(/ \(.*\)$/, '') + ' · now' : sdcHourTxt(x);
        const gap = a != null && b != null ? `<br>Gap <b style="color:${a < b ? c.down : c.up}">${a < b ? '−' : '+'}${fmt(Math.abs(a - b))}</b> ${sdcPctHtml(c, sdcPct(a, b))}` : '';
        return `<b>${head}</b><br>${sdcEsc(nowName)} <b>${a == null ? '—' : fmt(a)}</b><br>${sdcEsc(cmpName)} <b>${b == null ? '—' : fmt(b)}</b>${gap}`;
      } }),
    xAxis: { type: 'value', min: 0, max: 24, interval: 1, axisLine: { lineStyle: { color: c.line } }, axisTick: { show: false },
      splitLine: { show: true, lineStyle: { color: c.line, opacity: 0.6 } },
      // a phone: every 6 hours, short ("6 AM"); the day's end still "11:59 PM"
      axisLabel: { color: c.muted, showMinLabel: true, showMaxLabel: true, formatter: v => (v % step === 0 || v === 24 ? (step > 3 && v < 24 ? sdcHourTxt(v).replace(':00', '') : sdcHourTxt(v)) : '') } },
    yAxis: sdcAxisY(c, v => (metric === 'units' ? SDC_NF.format(v) : sdcK(v))),
    series: [
      { id: 'sdcCmp', name: cmpName, type: 'line', data: cCmp ? xs.map(x => [x, greyAt(x)]) : [], symbol: 'none', lineStyle: { color: c.ly, width: 2 }, z: 1 },
      { id: 'sdcNow', name: nowName, type: 'line', data: xs.filter(x => x <= nowX).map(x => [x, blueAt(x)]), symbol: 'none', lineStyle: { color: c.blue, width: 2.5 }, z: 2,
        areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: c.blue + '33' }, { offset: 1, color: c.blue + '00' }] } } },
      { id: 'sdcDots', type: 'scatter', data: dots, symbolSize: 8, z: 3, silent: true, tooltip: { show: false } },
    ],
    animationDuration: 1100, animationEasing: 'cubicOut',
  });
}

/* ----- full product names on hover: a cut name keeps its cut; hovering (or tapping) it shows the whole name at once ----- */
function sdcTipEl() {
  let el = sdcEl('sdcNameTip');
  const p = sdcPane();
  if (!el && p && document.createElement) {
    el = document.createElement('div');
    el.id = 'sdcNameTip'; el.className = 'sdx-nametip'; el.setAttribute('role', 'tooltip'); el.hidden = true;
    p.appendChild(el);
  }
  return el;
}
/** Is a name on show cut short? By the page (its text is not the full name) or by its box (the text overflows it). */
const sdcIsCut = el => !!el && !!el.dataset && (String(el.dataset.full || '') !== el.textContent.trim() || el.scrollWidth > el.clientWidth + 1);
/** Show the full name in the small box, above r (a box in the viewport: { left, top, bottom, width }) — below when there is no room. */
function sdcTipAt(text, r) {
  const el = sdcTipEl();
  if (!el || !text) return;
  el.textContent = text;
  el.hidden = false;
  const vw = document.documentElement.clientWidth, w = el.offsetWidth, h = el.offsetHeight;
  const top = (typeof navTopH === 'function' ? navTopH() : 0) + 8;
  let y = r.top - h - 8;
  if (y < top) y = r.bottom + 8;
  el.style.left = Math.round(Math.min(Math.max(8, r.left + r.width / 2 - w / 2), vw - w - 8)) + 'px';
  el.style.top = Math.round(y) + 'px';
}
const sdcTipHide = () => { const el = sdcEl('sdcNameTip'); if (el && !el.hidden) el.hidden = true; };
// A y-axis label of the top products is cut by ECharts at 160 px (13 px text): only then does it get the box.
const sdcAxisCut = (text, c) => sdcTextW(text, `13px ${(c && c.font) || 'sans-serif'}`) > 160;
/** The top products' y-axis labels (triggerEvent): hovering or tapping a cut one shows its full name, as the names elsewhere. */
function sdcChartTips(chart) {
  if (!chart || chart.sdcTips || typeof chart.on !== 'function') return;
  chart.sdcTips = true;
  const at = p => {
    const r = chart.getDom().getBoundingClientRect(), ev = p.event || {}, x = r.left + (ev.offsetX || 0), y = r.top + (ev.offsetY || 0);
    return { left: x, top: y - 10, bottom: y + 12, width: 0 };
  };
  const on = p => { if (p && p.componentType === 'yAxis' && p.value != null && sdcAxisCut(p.value, sdcColours())) sdcTipAt(String(p.value), at(p)); };
  chart.on('mouseover', on);
  chart.on('click', on);
  chart.on('mouseout', p => { if (p && p.componentType === 'yAxis') sdcTipHide(); });
  chart.on('globalout', sdcTipHide);
}

/* ----- the background: trend lines per chapter, the glow, the rising data dots ----- */
// The story background is shared: Home → Dashboard (core/dashboard.js) draws the same lines (sdcLinePaths) and runs the same dots
// (sdcDotsRun) behind its own page — one copy of the code, the same look.
const sdcSeeded = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// Three soft rising lines across a 1200 × 420 box (pathLength 1, so they can be drawn in), from the seeded rnd.
function sdcLinePaths(rnd) {
  let html = '';
  for (let k = 0; k < 3; k++) {
    let y = 330 - k * 60 - rnd() * 30, d = `M0,${y.toFixed(0)}`;
    for (let x = 80; x <= 1200; x += 80) { y = Math.max(30, y - 8 - rnd() * 26 + rnd() * 14); d += ` S${x - 40},${(y + 18).toFixed(0)} ${x},${y.toFixed(0)}`; }
    html += `<path d="${d}" pathLength="1" stroke-opacity="${(0.9 - k * 0.25).toFixed(2)}"/>`;
  }
  return html;
}
function sdcTrendLines() {
  if (SDC.lines) return;
  SDC.lines = true;
  const rnd = sdcSeeded(7);
  document.querySelectorAll('#paneSales .sdx-lines').forEach(svg => { svg.innerHTML = sdcLinePaths(rnd); });
}
/* ~30 faint dots rising on a full-screen canvas, one frame per animation frame. o = { cv, st (keeps .dots and .dotsRaf), alive()
   (false → the loop clears the canvas and stops), colour() }. It also stops while the tab is hidden; whoever runs it starts it
   again when the tab comes back. */
function sdcDotsRun(o) {
  const cv = o.cv, ctx = cv && cv.getContext && cv.getContext('2d');
  if (!ctx || o.st.dotsRaf) return;
  if (!o.st.dots) o.st.dots = Array.from({ length: 30 }, () => ({ x: Math.random(), y: Math.random(), r: 1.5 + Math.random() * 2.5, s: 0.00012 + Math.random() * 0.00028 }));
  const step = () => {
    o.st.dotsRaf = 0;
    if (!o.alive() || document.hidden) { ctx.clearRect(0, 0, cv.width, cv.height); return; }
    if (cv.width !== innerWidth * devicePixelRatio) { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; }
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = o.colour();
    o.st.dots.forEach(p => { p.y -= p.s; if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); } ctx.beginPath(); ctx.arc(p.x * cv.width, p.y * cv.height, p.r * devicePixelRatio, 0, 6.283); ctx.fill(); });
    o.st.dotsRaf = requestAnimationFrame(step);
  };
  o.st.dotsRaf = requestAnimationFrame(step);
}
function sdcDotsStart() {
  sdcDotsRun({ cv: document.getElementById('sdxDots'), st: SDC, alive: () => SDC.up && sdcBgMotion() && sdcShown(), colour: () => sdcCss('--sx-dot') });
}

/* ----- the libraries: only when the Sales Dashboard opens ----- */
function sdcScript(url) {
  return new Promise(res => {
    const s = document.createElement('script');
    let done = false;
    const end = ok => { if (!done) { done = true; res(ok); } };
    s.src = url; s.async = true; s.onload = () => end(true); s.onerror = () => end(false);
    document.head.appendChild(s);
    setTimeout(() => end(false), 20000);
  });
}
function sdcLoadCharts() {
  if (window.echarts) return Promise.resolve(true);
  if (!SDC.ech) SDC.ech = sdcScript(SDC_CDN.echarts).then(() => !!window.echarts);
  return SDC.ech;
}
function sdcLoadMotion() {
  if (!SDC.mot) SDC.mot = (async () => {
    if (!window.gsap) await sdcScript(SDC_CDN.gsap);                       // the Dashboard's build: one GSAP on the page
    if (window.gsap && !window.ScrollTrigger) await sdcScript(SDC_CDN.st);
    if (!window.Lenis) await sdcScript(SDC_CDN.lenis);
    try { if (window.gsap && window.ScrollTrigger) window.gsap.registerPlugin(window.ScrollTrigger); } catch (e) { /* plain */ }
    return !!(window.gsap && window.ScrollTrigger);
  })();
  return SDC.mot;
}

/* ----- the scroll story: set up when the page shows, torn down when it goes (or when Story / Compact or ✨ change) ----- */
const sdcTrig = t => { if (t) SDC.st.push(t); return t; };
const sdcTween = t => { if (t) { SDC.tw.push(t); if (t.scrollTrigger) SDC.st.push(t.scrollTrigger); } return t; };
// A heading's words as spans (the per-word fallback of SplitText). The heading keeps its own text, and is split again if its words were
// ever moved out of order.
function sdcWords(h) {
  if (!h.dataset.text) h.dataset.text = h.textContent.trim();
  if (!h.querySelector('.sdx-w') || h.textContent !== h.dataset.text) h.innerHTML = h.dataset.text.split(' ').map(w => `<span class="sdx-w">${sdcEsc(w)}</span>`).join(' ');
  return h.querySelectorAll('.sdx-w');
}
// The six numbers count up from 0 to the text renderSales wrote and END ON THAT EXACT TEXT. The true text is kept on the element
// (_sdxFinal) with what this wrote last (_sdxWrote): a newer number renderSales writes meanwhile stops the count and stays.
function sdcCountEnd(el, restore) {
  if (!el._sdxCount) return;
  try { el._sdxCount.kill(); } catch (e) { /* gone */ }
  if (restore && el.textContent === el._sdxWrote) el.textContent = el._sdxFinal;
  el._sdxCount = null;
}
function sdcCountUp() {
  document.querySelectorAll('#paneSales .sdx-kpi-v').forEach((el, i) => {
    if (el._sdxCount || !window.gsap) return;
    const final = el.textContent;
    if (!/^\$[\d,]+$/.test(final)) return;
    const to = Number(final.replace(/[^0-9]/g, ''));
    const o = { v: 0 };
    el._sdxFinal = final;
    el._sdxWrote = '$0';
    el.textContent = el._sdxWrote;
    el._sdxCount = window.gsap.to(o, { v: to, duration: 1.4, delay: i * 0.08, ease: 'power3.out',
      onUpdate() { if (el.textContent !== el._sdxWrote) { sdcCountEnd(el, false); return; } el._sdxWrote = '$' + Math.round(o.v).toLocaleString('en-US'); el.textContent = el._sdxWrote; },
      onComplete() { sdcCountEnd(el, true); } });
    // a safety net: GSAP's clock runs on screen frames, which a hidden tab (or a busy page) pauses — the number never stays at $0
    const tw = el._sdxCount;
    setTimeout(() => { if (el._sdxCount === tw) sdcCountEnd(el, true); }, (1.4 + i * 0.08) * 1000 + 1500);
  });
}
/* ----- NEVER HIDDEN: the safety net under the motion ----- */
// What the motion leaves on an element; cleared by hand (never through GSAP: on a hidden pane GSAP lifts an element out to measure it).
const SDC_MOVED = ['transform', 'translate', 'rotate', 'scale', 'opacity', 'visibility', 'stroke-dasharray', 'stroke-dashoffset'];
const sdcUnstyle = els => els.forEach(el => { if (!el || !el.style) return; SDC_MOVED.forEach(p => el.style.removeProperty(p)); if (el._gsap) el._gsap.uncache = 1; });
// One entrance (a heading's words, its line, a card), kept with the element whose scroll starts it.
const sdcReveal = (tw, at, els) => {
  if (tw && at) { SDC.rev.push({ tw, at, els: Array.from(els && els.length != null ? els : [els]), done: false }); if (SDC.io) SDC.io.observe(at); }
  return sdcTween(tw);
};
/** Show one entrance now, as with ✨ off: its trigger and tween go, and the element is left as drawn. */
function sdcShowNow(r) {
  if (r.done) return;
  r.done = true;
  try { if (r.tw.scrollTrigger) r.tw.scrollTrigger.kill(); } catch (e) { /* gone */ }
  try { r.tw.kill(); } catch (e) { /* gone */ }
  sdcUnstyle(r.els);
}
const sdcProg = tw => { try { return tw.progress(); } catch (e) { return 0; } };
// An element has been on screen for 1 s: an entrance that has not started is shown now (a paused clock, a trigger measured before
// the page settled, anything), and one still not finished 3 s later too; a chart not made yet is made.
function sdcNetCheck(el) {
  if (!SDC.up) return;
  const mine = SDC.rev.filter(r => r.at === el && !r.done);
  const stuck = window.gsap && window.gsap.globalTimeline && window.gsap.globalTimeline.paused();
  mine.forEach(r => { if (stuck || sdcProg(r.tw) === 0) sdcShowNow(r); });
  if (el.dataset && el.dataset.chart && !SDC.made[el.dataset.chart]) sdcLoadCharts().then(() => { if (SDC.up && !SDC.made[el.dataset.chart]) sdcMake(el.dataset.chart); });
  const gen = SDC.gen;
  if (mine.some(r => !r.done)) setTimeout(() => { if (SDC.up && gen === SDC.gen) mine.forEach(r => { if (sdcProg(r.tw) < 1) sdcShowNow(r); }); }, 3000);
}
/** Watch every element that starts an entrance or holds a chart, anywhere on screen — also a card peeking in at the bottom, below
 *  where its ScrollTrigger starts (top 85–90%), which would otherwise sit there invisible. */
function sdcWatch() {
  if (typeof IntersectionObserver !== 'function') return false;
  SDC.io = new IntersectionObserver(list => list.forEach(e => {
    const el = e.target;
    if (!e.isIntersecting) { clearTimeout(el._sdxNet); el._sdxNet = 0; return; }
    if (!el._sdxNet) el._sdxNet = setTimeout(() => { el._sdxNet = 0; if (SDC.io) SDC.io.unobserve(el); sdcNetCheck(el); }, 1000);
  }), { rootMargin: '0px 0px -16px 0px' });
  new Set(SDC.rev.map(r => r.at)).forEach(el => SDC.io.observe(el));
  document.querySelectorAll('#paneSales [data-chart]').forEach(el => { if (!SDC.made[el.dataset.chart]) SDC.io.observe(el); });
  return true;
}
/** Everything that moves stops, and every element is left as drawn (teardown, and a motion that failed). */
function sdcUnmove() {
  // a number caught mid count-up shows its own text again
  document.querySelectorAll('#paneSales .sdx-kpi-v').forEach(el => sdcCountEnd(el, true));
  if (SDC.io) { try { SDC.io.disconnect(); } catch (e) { /* gone */ } SDC.io = null; }
  SDC.rev.forEach(r => { clearTimeout(r.at._sdxNet); r.at._sdxNet = 0; });
  document.querySelectorAll('#paneSales [data-chart]').forEach(el => { clearTimeout(el._sdxNet); el._sdxNet = 0; });
  SDC.rev = [];
  clearTimeout(SDC.refT);
  SDC.st.forEach(t => { try { t.kill(); } catch (e) { /* gone */ } });
  SDC.tw.forEach(t => { try { t.kill(); } catch (e) { /* gone */ } });
  SDC.st = []; SDC.tw = [];
  if (SDC.lenis) {
    try { window.gsap.ticker.remove(SDC.tick); window.gsap.ticker.lagSmoothing(500, 33); SDC.lenis.destroy(); } catch (e) { /* gone */ }
    SDC.lenis = null; SDC.tick = null;
  }
  if (SDC.dotsRaf) { cancelAnimationFrame(SDC.dotsRaf); SDC.dotsRaf = 0; }
  sdcUnstyle(document.querySelectorAll('#paneSales .sdx-card, #paneSales .sdx-card > *, #paneSales .sdx-h .sdx-w, #paneSales .sdx-sub, #paneSales .sdx-lines, #paneSales .sdx-lines path, #viBox .sdx-mv-bar i'));
}
/** The motion failed (a library missing, or it threw): the page as with ✨ off — every element shown, every chart made. */
function sdcStill(gen) {
  sdcUnmove();
  const p = sdcPane();
  if (p) p.classList.add('sdx-still');
  sdcLoadCharts().then(() => { if (SDC.up && gen === SDC.gen) sdcMakeAll(); });
}
/** Content above changed height (a chart, "This week, explained", another brand, fonts): ScrollTrigger measures again. */
function sdcRefresh() {
  if (!SDC.up || !SDC.st.length || typeof window === 'undefined' || !window.ScrollTrigger) return;
  clearTimeout(SDC.refT);
  SDC.refT = setTimeout(() => { try { if (SDC.up && SDC.st.length) window.ScrollTrigger.refresh(); } catch (e) { /* the safety net still shows it */ } }, 150);
}

function sdcAnimate() {
  const gsap = window.gsap, ST = window.ScrollTrigger;
  const story = SDC.mode === 'story';
  // GSAP's clock is shared with the Dashboard: if anything left it paused, every entrance would stay at its first frame
  if (gsap.globalTimeline.paused()) gsap.globalTimeline.resume();
  if (window.Lenis && !sdcPhone() && !SDC.lenis) {
    try {
      SDC.lenis = new window.Lenis({ lerp: 0.11, smoothWheel: true });
      SDC.lenis.on('scroll', ST.update);
      SDC.tick = t => { if (SDC.lenis) SDC.lenis.raf(t * 1000); };
      gsap.ticker.add(SDC.tick);
      gsap.ticker.lagSmoothing(0);
    } catch (e) { SDC.lenis = null; }
  }
  document.querySelectorAll('#paneSales .sdx-ch').forEach(ch => {
    const h = ch.querySelector('.sdx-h'), sub = ch.querySelector('.sdx-sub'), cards = ch.querySelectorAll('.sdx-card');
    if (story) {
      const words = sdcWords(h);
      sdcReveal(gsap.from(words, { yPercent: 110, opacity: 0, duration: 0.9, stagger: 0.07, ease: 'power4.out', scrollTrigger: { trigger: h, start: 'top 88%' } }), h, words);
      if (sub) sdcReveal(gsap.from(sub, { y: 24, opacity: 0, duration: 0.9, delay: 0.15, ease: 'power3.out', scrollTrigger: { trigger: h, start: 'top 88%' } }), h, sub);
    }
    cards.forEach((card, i) => {
      sdcReveal(gsap.from(card, { y: story ? 60 : 16, scale: story ? 0.96 : 1, opacity: 0, duration: story ? 1.1 : 0.5, delay: 0.12 + i * 0.1, ease: 'power3.out',
        scrollTrigger: { trigger: card, start: 'top 90%' } }), card, card);
      if (story && !sdcPhone() && card.firstElementChild) sdcTween(gsap.fromTo(card.firstElementChild, { y: 14 }, { y: -14, ease: 'none', scrollTrigger: { trigger: card, start: 'top bottom', end: 'bottom top', scrub: true } }));
    });
    const lines = ch.querySelectorAll('.sdx-lines path');
    if (lines.length && sdcBgMotion()) {
      gsap.set(lines, { strokeDasharray: 1, strokeDashoffset: 1 });
      sdcTween(gsap.to(lines, { strokeDashoffset: 0, ease: 'none', stagger: 0.1, scrollTrigger: { trigger: ch, start: 'top 90%', end: 'center 40%', scrub: 1 } }));
      sdcTween(gsap.to(ch.querySelector('.sdx-lines'), { y: -60, ease: 'none', scrollTrigger: { trigger: ch, start: 'top bottom', end: 'bottom top', scrub: true } }));
    }
    sdcTrig(ST.create({ trigger: ch, start: 'top 55%', end: 'bottom 55%', onToggle: self => { if (self.isActive) { const g = document.getElementById('sdxGlow'); if (g) g.style.backgroundColor = ch.dataset.glow; } } }));
  });
  sdcTrig(ST.create({ trigger: '#paneSales .sdx-kpis', start: 'top 85%', once: true, onEnter: sdcCountUp }));
  sdcTrig(ST.create({ trigger: '#viBox', start: 'top 80%', once: true, onEnter: () => {
    const bars = document.querySelectorAll('#viBox .sdx-mv-bar i');
    if (bars.length) sdcReveal(gsap.from(bars, { scaleX: 0, duration: 0.9, stagger: 0.06, ease: 'power3.out' }), document.getElementById('viBox'), bars);
  } }));
  // each chart is made as its card comes into view, so its own animation plays there
  document.querySelectorAll('#paneSales [data-chart]').forEach(el => {
    if (SDC.made[el.dataset.chart]) return;
    sdcTrig(ST.create({ trigger: el, start: 'top 85%', once: true, onEnter: () => sdcLoadCharts().then(() => { if (SDC.up) sdcMake(el.dataset.chart); }) }));
  });
  ST.refresh();
  // fonts arriving late move everything below them: measure again
  try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(sdcRefresh); } catch (e) { /* measured once */ }
}
function sdcApplyState() {
  const p = sdcPane();
  if (!p) return;
  p.dataset.mode = SDC.mode;
  p.classList.toggle('sdx-still', !sdcBgMotion());
  document.querySelectorAll('#sdxMode button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === SDC.mode)));
  const top = (typeof navTopH === 'function' ? navTopH() : 0);                     // the app's pinned top bar (core/nav.js navTopH)
  p.style.setProperty('--sdx-top', top + 'px');
  sdcEdges();
}
// The trend lines' box (styles.css .sdx-lines-box): the page's visible width, from the chapters' left edge — so they bleed to the
// page's edges and never past them (no sideways scroll). Measured when the page shows and whenever its width changes.
function sdcEdges() { if (sdcShown()) sdcEdgesOf(sdcPane()); }
// The same for any page with these chapters (Parent Performance uses it too)
function sdcEdgesOf(p) {
  if (!p || !p.querySelector) return;
  const ch = p.querySelector('.sdx-ch'), root = document.documentElement;
  if (!ch || !root) return;
  const l = Math.round(ch.getBoundingClientRect().left), vw = root.clientWidth;
  if (p.style.getPropertyValue('--sdx-l') !== l + 'px') p.style.setProperty('--sdx-l', l + 'px');
  if (p.style.getPropertyValue('--sdx-vw') !== vw + 'px') p.style.setProperty('--sdx-vw', vw + 'px');
}
/** The page is on screen: the background, the charts and (with motion) the scroll story. */
async function sdcSetup() {
  if (SDC.up || !sdcShown()) return;
  SDC.up = true;
  const gen = ++SDC.gen;                             // a set-up overtaken by a newer one (two quick switches) stops
  sdcApplyState();
  sdcTrendLines();
  let animate = false;
  try { animate = sdcMotion() && typeof IntersectionObserver === 'function' && await sdcLoadMotion(); } catch (e) { animate = false; }
  if (!SDC.up || gen !== SDC.gen) return;           // left again, or switched again, while loading
  if (animate) {
    try { sdcAnimate(); sdcWatch(); if (sdcBgMotion()) sdcDotsStart(); }
    catch (e) { sdcStill(gen); }                    // the motion threw: everything shown, as with ✨ off
  } else { await sdcLoadCharts(); if (SDC.up && gen === SDC.gen) sdcMakeAll(); }
  if (SDC.up && gen === SDC.gen) sdcLiveTimer();   // Live on today: the 5-minute re-read again
}
/** The page went away, or Story / Compact / ✨ changed: everything that moves stops, and every element is left as drawn. */
function sdcTeardown() {
  SDC.up = false;
  SDC.gen++;
  sdcUnmove();
  sdcLiveTimer();                                   // the page went: Live's re-read stops
  if (typeof document !== 'undefined' && document.getElementById) sdcTipHide();
}
const sdcRestart = () => { sdcTeardown(); sdcApplyState(); sdcSetup(); };

/* ----- the tables' fold ----- */
function sdcTablesSet(open) {
  const box = document.getElementById('sdTables'), btn = document.getElementById('sdTablesBtn');
  if (!box || !btn) return;
  box.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  btn.textContent = open ? 'Hide tables ▴' : 'Show tables ▾';
}
function sdcSeg(id, attr, val) {
  const g = typeof document !== 'undefined' && document.getElementById ? document.getElementById(id) : null;
  if (g && g.querySelectorAll) g.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset[attr] === val)));
}

/* ----- once: the controls, leaving / coming back, light / dark ----- */
function sdcStart() {
  if (SDC.started || typeof document === 'undefined' || !document.addEventListener || !sdcPane()) return;
  SDC.started = true;
  sdcTablesSet(sdcLs.get(SDC_TABLES_LS) === '1');
  // a full product name: tapped (a phone) or clicked, its box shows; a tap anywhere else closes it
  const nameAt = e => (e.target && e.target.closest ? e.target.closest('#paneSales [data-full]') : null);
  document.addEventListener('click', e => {
    const nm = nameAt(e);
    if (nm && sdcIsCut(nm)) sdcTipAt(nm.dataset.full, nm.getBoundingClientRect());
    else if (!nm) sdcTipHide();
    const t = e.target && e.target.closest ? e.target.closest('#sdcMetric [data-m], #sdcRange [data-r], #sdcCmp [data-c], #sdcBy [data-b], #sdTablesBtn, #sdxMode [data-m], #fxBtn') : null;
    if (!t || t.disabled) return;
    // the app's ✨ (core/dashboard.js has already saved the new choice on the button itself): this page follows at once
    if (t.id === 'fxBtn') { const on = sdcFxSaved(); if (on !== SDC.fx) { SDC.fx = on; sdcRestart(); } return; }
    if (t.id === 'sdTablesBtn') {
      const open = document.getElementById('sdTables').hidden;
      sdcLs.set(SDC_TABLES_LS, open ? '1' : '0');
      sdcTablesSet(open);
      sdcRefresh();
      return;
    }
    if (t.closest('#sdxMode')) {
      if (SDC.mode !== t.dataset.m) { SDC.mode = t.dataset.m; sdcLs.set('sdxMode', SDC.mode); sdcRestart(); setTimeout(() => Object.values(SDC.charts).forEach(c => c.resize()), 60); }
      return;
    }
    if (t.dataset.m) { SDC.metric = t.dataset.m; sdcCtlPaint(); }
    if (t.dataset.r) { if (SDC.range === t.dataset.r) return; sdcPickRange(t.dataset.r); }
    if (t.dataset.c) { SDC.cmp = t.dataset.c; sdcLs.set('sdcCmp', SDC.cmp); sdcCtlPaint(); }
    if (t.dataset.b) { SDC.by = t.dataset.b; sdcLs.set('sdcBy', SDC.by); sdcCtlPaint(); }
    if (SDC.made.daily) sdcMake('daily');
  });
  // the date boxes: Custom's From / To, and Live's two "Pick a date"; Live's two pickers
  document.addEventListener('change', e => {
    const t = e.target, id = t && t.id, L = SDC.live, today = sdToday();
    if (id === 'sdcCmpFrom' || id === 'sdcCmpTo') {
      const days = sdcWindow(SDC.range, today).days, was = sdcCustomOn(days, today), f = sdcEl('sdcCmpFrom'), to = sdcEl('sdcCmpTo');
      const got = sdcCustomFix((f && f.value) || was.from, (to && to.value) || was.to, today);
      if (!got) return;
      SDC.custom = got;
      sdcLs.set('sdcCmpDates', got.from + '|' + got.to);
      sdcCtlPaint();
      if (SDC.made.daily) sdcMake('daily');
      return;
    }
    if (!['sdcLiveDay', 'sdcLiveCmp', 'sdcLiveDayPick', 'sdcLiveCmpPick'].includes(id)) return;
    const D = sdcLiveDays(L, today);                // what is on view now: "Pick a date" starts from it
    if (id === 'sdcLiveDay') { L.day = t.value; if (L.day === 'pick' && !L.dayPick) L.dayPick = D.day; }
    if (id === 'sdcLiveCmp') { L.cmp = t.value; if (L.cmp === 'pick' && !L.cmpPick) L.cmpPick = D.cmp; }
    if (id === 'sdcLiveDayPick' && t.value) { L.dayPick = t.value; L.day = 'pick'; }
    if (id === 'sdcLiveCmpPick' && t.value) { L.cmpPick = t.value; L.cmp = 'pick'; }
    sdcCtlPaint();
    sdcLiveGo();
  });
  // a cut name: its full name at once on hover or keyboard focus (not the slow browser title); gone when the pointer leaves or the page scrolls
  document.addEventListener('mouseover', e => { const nm = nameAt(e); if (nm && sdcIsCut(nm)) sdcTipAt(nm.dataset.full, nm.getBoundingClientRect()); });
  document.addEventListener('mouseout', e => { const nm = nameAt(e); if (nm && !(e.relatedTarget && nm.contains(e.relatedTarget))) sdcTipHide(); });
  document.addEventListener('focusin', e => { const nm = nameAt(e); if (nm && sdcIsCut(nm)) sdcTipAt(nm.dataset.full, nm.getBoundingClientRect()); });
  document.addEventListener('focusout', e => { if (nameAt(e)) sdcTipHide(); });
  addEventListener('scroll', sdcTipHide, { passive: true, capture: true });
  // the page shown / hidden (core/nav.js showTab toggles .hide): set up or tear down
  if (typeof MutationObserver === 'function') new MutationObserver(() => { if (sdcShown()) sdcSetup(); else sdcTeardown(); }).observe(sdcPane(), { attributes: true, attributeFilter: ['class'] });
  // the page's width changed (a window resize, a scrollbar coming or going): the trend lines' box follows
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => sdcEdges()).observe(sdcPane());
  // light / dark (the app's 🌙, #themeBtn): the charts take the new colours
  const recolour = () => { if (Object.keys(SDC.charts).length) setTimeout(sdcRemakeMade, 30); };
  if (typeof MutationObserver === 'function') new MutationObserver(recolour).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolour); } catch (e) { /* an old browser */ }
  let rT = 0;
  addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => { Object.values(SDC.charts).forEach(c => c.resize()); sdcApplyState(); }, 150); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && SDC.up && sdcBgMotion()) sdcDotsStart();
    // Live: the re-read stops while the tab is hidden; back on view, today is read again when it is older than 5 minutes
    if (!document.hidden && SDC.up && SDC.range === 'live') sdcLiveGo();
    else sdcLiveTimer();
  });
}

/** renderSales calls this after its own numbers: the sparklines, the controls, and the charts already made redrawn from the new data. */
function sdcRender(today, yr, lyr) {
  SDC.last = { today, yr, lyr };
  sdcStart();
  sdcSeg('sdBrand', 'ch', SD_CH);
  sdcCtlPaint();                                     // chapter 3: the buttons (Ad spend off in Live), what shows, the legend, the totals
  sdcSparks(today);
  if (typeof window !== 'undefined' && window.echarts) sdcRemakeMade();
  if (typeof alStripPaint === 'function') { try { alStripPaint(); } catch (e) { /* the strip only */ } }   // "Needs attention" (sales/sales-alerts.js)
  if (sdcShown()) { if (SDC.up) sdcRefresh(); sdcSetup(); }
}
/** The per-product days arrived (sales/sales-insight.js viLoad): the top products and the event labels take them. */
function sdcAfterVi() {
  if (SDC.made.top) sdcMake('top');
  if (SDC.made.daily) sdcMake('daily');
  sdcRefresh();                                      // "This week, explained" has its new height
}
