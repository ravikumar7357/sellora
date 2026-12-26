/* ================= SALES · PARENT PERFORMANCE — THE MATHS (redesign by Vansh, 21 Dec 2026: a deliberate change, not translated) =================
 * Screen: Sales → Analyse → Parent Performance (sales/parent-listing-review.js draws the table, sales/plr-insights.js the cards).
 * This file only counts: no screen, no network, no saving. It is built ON Variation Insights' own model (sales/variation-calc.js
 * vinsBuild: the catalogue, the nightly caches weekly · adsAsin · sessions · dailyAsin, the monthly orders and ad reports, the saved
 * stock — read by sales/variation-data.js vinsLoad / vinsLoadMonths). One shared copy: nothing here reads a figure a second way.
 * Two more sources, both nightly caches the page already reads: dailyAsin (units and sales per ASIN per day, 45 days) and adsAsinDay
 * (impressions, clicks, spend, ad orders, ad sales per ASIN per day, 45 days) — only for a Custom range inside those 45 days.
 *
 * PERIODS: Week · Month · Quarter (Variation Insights' own periods) · Year to date (the whole months of this year) · Custom range.
 * USED BY Parent Performance AND Variation Insights (sales/variation-calc.js vinsWindow, vinsCtx; 23 Dec 2026): one copy of these sums.
 * COMPARE WITH: Previous period · Same period last year · 6-period average (six weeks, months or quarters up to and including the one
 * chosen; Prime Day weeks left out of the weekly one, the old page's baseline; Parent Performance offers it for Week only) · None. A period or comparison with no source says why (plrSpan / plrCmp .why); a figure the
 * source does not hold is null (the screen shows "—" with the reason on hover), never 0.
 * ANY DATES (Variation Insights' date range, 25 Dec 2026): plrPick (the quick picks), plrRange (from–to put together from whole months, whole
 * weeks and days, plrCover) and plrCmpRange (what it is compared with). plrSum adds such a range up; a comparison can be brought to the
 * range's own number of days (scaleTo: its daily rate × those days), so a part month compares fairly.
 * Main functions: plrKeys, plrSpan, plrCmp, plrRange, plrCmpRange, plrSum, plrFigs, plrModel. Tests: tests/plr-calc-test.js, tests/sellora-vins-range-test.js. */

const PLR_KINDS = [['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['ytd', 'YTD'], ['custom', 'Custom']];
const PLR_CMPS = [['prev', 'vs previous'], ['yoy', 'vs last year'], ['avg6', 'vs 6-wk avg'], ['none', 'none']];
const PLR_M = { avgWeeks: 6, dayKeep: 45, daysPerMonth: 30.4 };
// the order of the nine figures per product (Variation Insights' VINS_MET): units, sales, impressions, clicks, spend, ad orders, ad sales, sessions, page views
const PLR_F = { u: 0, s: 1, im: 2, c: 3, sp: 4, ao: 5, as: 6, ss: 7, pv: 8 };
const PLR_NF = 9;

const plrOk = v => typeof v === 'number' && isFinite(v);
const plrDiv = (a, b) => (plrOk(a) && plrOk(b) && b ? a / b : null);
const plrDays = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000) + 1;
const plrYearBack = iso => { const y = +iso.slice(0, 4) - 1, md = iso.slice(5); return md === '02-29' ? y + '-02-28' : y + '-' + md; };
const plrMonthName = ym => VINS_MON[+ym.slice(5, 7) - 1];

/** The periods a person can pick for a kind (Week, Month, Quarter): complete ones only, newest first → [{ key, label }]. */
function plrKeys(D, kind) {
  const G = D && D.grans && D.grans[kind];
  if (!G) return [];
  const out = [];
  for (let p = G.keys.length - 1; p >= 0; p--) if (!G.thin[p]) out.push({ key: G.keys[p], label: vinsLabel(kind, G.keys[p], true) });
  return out;
}
/** Year to date: the whole months of the year of the latest complete month → { year, months: ['2026-01', …] }. */
function plrYtdMonths(D, today) {
  const ym = String(today || '').slice(0, 7), y = ym.slice(0, 4), out = [];
  for (let m = y + '-01'; m < ym; m = vinsMonthShift(m, 1)) out.push(m);
  return { year: y, months: out };
}

/* ==================================================================================================================
 * A SPAN: which days, and where their figures come from — the weekly or monthly grid (positions in it) or the daily caches.
 * → { ok, why, loading, kind, key, from, to, label, nDays, src: 'week' | 'month' | 'day', pos: [grid positions], G }
 * X: { today, yest, daily: {b: {asin: {day: [u, s]}}}, dailyFrom, adsDay: {b: {asin: {day: [im, c, sp, ao, as]}}}, adsDayFrom, adsDayTo,
 *      monLoading: true while the monthly orders are read, adWait: { b: { ym: true } } monthly ad reports Amazon is still building }
 * ================================================================================================================== */
function plrGridSpan(D, gran, keys, base) {
  const G = D.grans[gran];
  const pos = keys.map(k => G.keys.indexOf(k));
  if (pos.some(p => p < 0)) return Object.assign(base, { ok: false, why: 'No figures for ' + base.label + '.' });
  return Object.assign(base, { ok: true, why: '', src: gran, G, pos, nDays: plrDays(base.from, base.to) });
}
const plrWholeWeeks = (from, to) => new Date(from + 'T00:00:00Z').getUTCDay() === 0 && new Date(to + 'T00:00:00Z').getUTCDay() === 6;
const plrWholeMonths = (from, to) => from.slice(8) === '01' && to === vinsMonthEnd(to.slice(0, 7));
function plrWeeksIn(from, to) { const out = []; for (let w = from; w <= to; w = vinsAdd(w, 7)) out.push(w); return out; }
function plrMonthsIn(from, to) { const out = []; for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = vinsMonthShift(m, 1)) out.push(m); return out; }

function plrSpan(D, X, kind, key, from, to) {
  if (!D) return { ok: false, why: 'The figures are still loading.', loading: true, kind };
  const x = X || {};
  if (kind === 'week' || kind === 'month' || kind === 'quarter') {
    const G = D.grans[kind];
    if (!G) return kind === 'week' ? { ok: false, kind, why: 'No weekly figures came back from the backend.' }
      : { ok: false, kind, loading: !!x.monLoading, why: x.monLoading ? 'Reading the monthly orders (Month and Quarter need them)…' : 'The monthly orders could not be read.' };
    const k = key || (plrKeys(D, kind)[0] || {}).key;
    if (!k) return { ok: false, kind, why: 'No complete ' + kind + ' yet.' };
    const [f, t] = vinsSpan(kind, k);
    return plrGridSpan(D, kind, [k], { kind, key: k, from: f, to: t, label: vinsLabel(kind, k, true) });
  }
  if (kind === 'ytd') {
    if (!D.grans.month) return { ok: false, kind, loading: !!x.monLoading, why: x.monLoading ? 'Reading the monthly orders (Year to date needs them)…' : 'The monthly orders could not be read.' };
    const Y = plrYtdMonths(D, x.today || D.today);
    if (!Y.months.length) return { ok: false, kind, why: 'No whole month of ' + Y.year + ' yet: Year to date starts once January is over.' };
    const a = Y.months[0], z = Y.months[Y.months.length - 1];
    const label = 'Year to date · ' + plrMonthName(a) + (a === z ? '' : '–' + plrMonthName(z)) + ' ' + Y.year;
    return plrGridSpan(D, 'month', Y.months, { kind, key: Y.year, from: a + '-01', to: vinsMonthEnd(z), label });
  }
  // a custom range: the daily caches when it is inside their 45 days, else whole weeks, else whole months
  const f = String(from || ''), t = String(to || ''), yest = x.yest || vinsAdd(D.today, -1);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(f) && /^\d{4}-\d{2}-\d{2}$/.test(t);
  const base = { kind: 'custom', key: f + '_' + t, from: f, to: t, label: valid ? plrRangeLabel(f, t) : 'Custom range' };
  if (!valid) return Object.assign(base, { ok: false, why: 'Pick the first and the last day.' });
  if (f > t) return Object.assign(base, { ok: false, why: 'The first day is after the last day.' });
  if (t > yest) return Object.assign(base, { ok: false, why: 'The range runs past yesterday: today is not complete yet.' });
  if (x.daily && x.dailyFrom && f >= x.dailyFrom) return Object.assign(base, { ok: true, why: '', src: 'day', nDays: plrDays(f, t) });
  if (plrWholeWeeks(f, t) && D.grans.week) {
    const r = plrGridSpan(D, 'week', plrWeeksIn(f, vinsSunday(t)), Object.assign({}, base));
    if (r.ok) return r;
  }
  if (plrWholeMonths(f, t) && D.grans.month) {
    const r = plrGridSpan(D, 'month', plrMonthsIn(f, t), Object.assign({}, base));
    if (r.ok) return r;
  }
  return Object.assign(base, { ok: false, loading: !D.grans.month && !!x.monLoading,
    why: 'Per-product daily figures go back ' + PLR_M.dayKeep + ' days' + (x.dailyFrom ? ' (to ' + x.dailyFrom + ')' : '') + '. Before that, pick whole weeks '
      + '(Sunday to Saturday, the last 26 weeks) or whole months' + (!D.grans.month && x.monLoading ? ' (the monthly orders are still loading)' : '') + '.' });
}
function plrRangeLabel(f, t) {
  const m = d => VINS_MON[+d.slice(5, 7) - 1] + ' ' + +d.slice(8);
  return f === t ? m(f) + ', ' + f.slice(0, 4) : m(f) + (f.slice(0, 4) === t.slice(0, 4) ? '' : ', ' + f.slice(0, 4)) + ' – ' + m(t) + ', ' + t.slice(0, 4);
}

/** The comparisons a kind of period can never have, with the reason ('' = it can; the data may still refuse it: plrCmp says why). */
function plrCmpRule(kind, cmp) {
  if (cmp === 'avg6' && (kind === 'ytd' || kind === 'custom')) return 'An average needs periods of one length: pick Week, Month or Quarter to compare with the 6 up to it.';
  if (cmp === 'yoy' && kind === 'week') return 'Sellora keeps 26 weeks of weekly figures per product, so a week a year ago has none. Pick Month, Quarter or Year to date to compare with last year.';
  if (cmp === 'prev' && kind === 'ytd') return 'Year to date has no previous period of the same kind: compare with the same period last year.';
  return '';
}
/** The comparison for a span: → { none } · { ok: false, why } · a span (plrSpan's shape) · the 6-period average { avg: true, pos, keys, … }. */
function plrCmp(D, X, span, cmp) {
  if (cmp === 'none') return { none: true, ok: false, why: '', label: 'no comparison' };
  if (!span || !span.ok) return { ok: false, why: '' };
  const k = span.kind, rule = plrCmpRule(k, cmp);
  if (rule) return { ok: false, why: rule };
  if (cmp === 'avg6' && k !== 'week') {
    // months or quarters: the last six complete ones up to and including the one chosen, as the weeks below
    const G = D.grans[k], keys = G.keys.filter((x, p) => !G.thin[p] && x <= span.key).slice(-PLR_M.avgWeeks), n = keys.length;
    if (n < 2) return { ok: false, why: 'Only one complete ' + k + ' is held: nothing to average.' };
    const from = vinsSpan(k, keys[0])[0], to = vinsSpan(k, keys[n - 1])[1];
    return { ok: true, avg: true, kind: k, src: k, G, pos: keys.map(x => G.keys.indexOf(x)), keys, skipped: [], nDays: Math.round(plrDays(from, to) / n), from, to,
      label: n + '-' + k + ' average (' + vinsLabel(k, keys[0]) + ' to ' + vinsLabel(k, keys[n - 1]) + ')' };
  }
  if (cmp === 'avg6') {
    const G = D.grans.week, done = G.keys.filter((w, p) => !G.thin[p] && w <= span.key);
    const weeks = done.filter(w => !plExcludedWeekSafe(w)).slice(-PLR_M.avgWeeks);
    if (!weeks.length) return { ok: false, why: 'No complete weeks to average.' };
    const skipped = done.slice(done.indexOf(weeks[0])).filter(w => plExcludedWeekSafe(w)).map(w => vinsLabel('week', w) + ' (' + plExcludedWeekSafe(w).why + ')');
    return { ok: true, avg: true, kind: 'week', src: 'week', G, pos: weeks.map(w => G.keys.indexOf(w)), weeks, keys: weeks, skipped, nDays: 7,
      from: weeks[0], to: vinsAdd(weeks[weeks.length - 1], 6),
      label: weeks.length + '-week average (' + vinsLabel('week', weeks[0]) + ' to ' + vinsLabel('week', weeks[weeks.length - 1]) + ')' + (skipped.length ? ', leaving out ' + skipped.join(', ') : '') };
  }
  if (cmp === 'prev') {
    if (k === 'custom') { const n = span.nDays; return plrNamed(plrSpan(D, X, 'custom', '', vinsAdd(span.from, -n), vinsAdd(span.from, -1)), 'the ' + n + ' days before'); }
    const prev = vinsShift(k, span.key, -1);
    const r = plrSpan(D, X, k, prev);
    return r.key === prev ? r : { ok: false, why: 'No figures for ' + vinsLabel(k, prev, true) + '.' };
  }
  // the same period last year
  if (k === 'month' || k === 'quarter') {
    const ly = vinsShift(k, span.key, k === 'month' ? -12 : -4);
    const r = plrSpan(D, X, k, ly);
    return r.key === ly && r.ok ? r : { ok: false, why: 'No orders for ' + vinsLabel(k, ly, true) + ' in the workbooks.' };
  }
  if (k === 'ytd') {
    const months = span.pos.map(p => span.G.keys[p]).map(m => vinsMonthShift(m, -12));
    const G = D.grans.month, pos = months.map(m => G.keys.indexOf(m));
    if (pos.some(p => p < 0)) return { ok: false, why: 'No orders for the same months of ' + (+span.key - 1) + ' in the workbooks.' };
    return { ok: true, kind: 'ytd', src: 'month', G, pos, from: months[0] + '-01', to: vinsMonthEnd(months[months.length - 1]), nDays: plrDays(months[0] + '-01', vinsMonthEnd(months[months.length - 1])),
      label: plrMonthName(months[0]) + (months.length > 1 ? '–' + plrMonthName(months[months.length - 1]) : '') + ' ' + (+span.key - 1) };
  }
  return plrNamed(plrSpan(D, X, 'custom', '', plrYearBack(span.from), plrYearBack(span.to)), 'the same days last year');
}
const plrNamed = (r, name) => (r.ok ? Object.assign(r, { label: r.label + ' (' + name + ')' }) : Object.assign(r, { why: 'No figures for ' + name + ': ' + r.why }));
// The old page's Prime Day rule (parent-listing-review.js plExcludedWeek), when that file is on the page; none otherwise.
const plExcludedWeekSafe = w => (typeof plExcludedWeek === 'function' ? plExcludedWeek(w) : null);

/* ==================================================================================================================
 * ANY DATES. A range is covered by pieces that touch end to end: whole months, whole weeks (Sunday–Saturday) and, in the last 45 days, days.
 * Sales, ads and sessions are kept for different times, so each finds its own pieces (fam: 's' · 'ad' · 'ss'); no pieces = not known ("—").
 * ================================================================================================================== */
const PLR_FAM = { s: [0, 2], ad: [2, 7], ss: [7, 9] };   // the places of each kind of figure in the nine (PLR_F)
const PLR_SNAP = 3;                                       // a comparison at a daily rate may start or end up to 3 days off, when only whole weeks or months are kept
const PLR_PICKS = [['mtd', 'This month to date'], ['lm', 'Last month'], ['d7', 'Last 7 days'], ['d14', 'Last 14 days'], ['d30', 'Last 30 days'], ['d90', 'Last 90 days'],
  ['qtd', 'This quarter'], ['ytd', 'Year to date'], ['custom', 'Custom']];
/** A quick pick's days: today is still running, so they end on the last complete day. → { from, to, why } (why: it has no complete day yet) */
function plrPick(k, today, last) {
  const m0 = today.slice(0, 7) + '-01', n = { d7: 7, d14: 14, d30: 30, d90: 90 }[k];
  if (n) return { from: vinsAdd(last, 1 - n), to: last, why: '' };
  if (k === 'lm') { const ym = vinsMonthShift(today.slice(0, 7), -1); return { from: ym + '-01', to: vinsMonthEnd(ym), why: '' }; }
  const from = k === 'mtd' ? m0 : k === 'qtd' ? vinsSpan('quarter', vinsQOf(today.slice(0, 7)))[0] : today.slice(0, 4) + '-01-01';
  return { from, to: last, why: from > last ? 'It has no complete day yet.' : '' };
}
/** Days as the date button says them: "1 Dec – 20 Dec 2026". */
function plrDayText(a, b) {
  const d = x => +x.slice(8) + ' ' + VINS_MON[+x.slice(5, 7) - 1], y = x => ' ' + x.slice(0, 4);
  return a === b ? d(a) + y(a) : d(a) + (a.slice(0, 4) === b.slice(0, 4) ? '' : y(a)) + ' – ' + d(b) + y(b);
}
/** Days in few letters, for headings and chips: "Nov'26", "Q3'26", "2025", "Nov 1–23", "Oct 26–Nov 24". */
function plrShort(a, b) {
  const yy = "'" + b.slice(2, 4), m = d => VINS_MON[+d.slice(5, 7) - 1] + ' ' + +d.slice(8);
  if (plrWholeMonths(a, b)) {
    const ms = plrMonthsIn(a, b);
    if (ms.length === 1) return plrMonthName(ms[0]) + yy;
    if (ms.length === 3 && vinsQOf(ms[0]) === vinsQOf(ms[2])) return vinsQOf(ms[0]).slice(5) + yy;
    if (ms.length === 12 && a.slice(5) === '01-01') return a.slice(0, 4);
    if (a.slice(0, 4) === b.slice(0, 4)) return plrMonthName(ms[0]) + '–' + plrMonthName(ms[ms.length - 1]) + yy;
  }
  return a === b ? m(a) : a.slice(0, 7) === b.slice(0, 7) ? m(a) + '–' + +b.slice(8) : m(a) + '–' + m(b);
}
/** The pieces that make up from..to exactly for one kind of figure of one brand, the fewest there are; null when there are none.
 *  → [{ src: 'day', from, to } | { src: 'week' | 'month', p (its place in the grid) }] */
function plrCover(D, X, fam, b, from, to) {
  const x = X || {}, known = fam === 'ad' ? 'adBy' : 'sessBy';
  const day = fam === 's' ? x.daily && x.dailyFrom && [x.dailyFrom, x.dailyTo || x.yest] : fam === 'ad' ? x.adsDay && x.adsDay[b] && x.adsDayFrom && [x.adsDayFrom, x.adsDayTo || x.yest] : null;
  const at = (g, key) => { const G = D.grans[g], p = G ? G.keys.indexOf(key) : -1; return p >= 0 && !G.thin[p] && (fam === 's' || (G[known][b] && G[known][b][p])) ? p : -1; };
  const memo = new Map();
  const go = cur => {
    if (cur > to) return [];
    if (memo.has(cur)) return memo.get(cur);
    let best = day && cur >= day[0] && to <= day[1] ? [{ src: 'day', from: cur, to }] : null;
    const take = (src, p, end) => { if (p < 0 || end > to) return; const rest = go(vinsAdd(end, 1)); if (rest && (!best || rest.length + 1 < best.length)) best = [{ src, p }].concat(rest); };
    if (!best && cur.slice(8) === '01') take('month', at('month', cur.slice(0, 7)), vinsMonthEnd(cur.slice(0, 7)));
    if (!best || best.length > 1) if (vinsSunday(cur) === cur) take('week', at('week', cur), vinsAdd(cur, 6));
    memo.set(cur, best);
    return best;
  };
  return from <= to ? go(from) : null;
}
/** The same, or with both ends moved by at most snap days (the smallest move) → { parts, from, to, n } or null. */
function plrCoverNear(D, X, fam, b, from, to, snap) {
  const last = (X && X.yest) || vinsAdd(D.today, -1), s = snap || 0;
  for (let off = 0; off <= 2 * s; off++) for (let a = -Math.min(off, s); a <= Math.min(off, s); a++) for (const z of off - Math.abs(a) ? [Math.abs(a) - off, off - Math.abs(a)] : [0]) {
    if (Math.abs(z) > s) continue;
    const f = vinsAdd(from, a), t = vinsAdd(to, z);
    if (t > last || f > t) continue;
    const parts = plrCover(D, X, fam, b, f, t);
    if (parts) return { parts, from: f, to: t, n: plrDays(f, t) };
  }
  return null;
}
/** Any from..to as a span plrSum adds up. o: { snap: true (the ends may move up to 3 days), scaleTo: n (its daily rate × n days) } */
function plrRange(D, X, from, to, o) {
  const opt = o || {}, f = String(from || ''), t = String(to || ''), x = X || {}, valid = /^\d{4}-\d{2}-\d{2}$/.test(f) && /^\d{4}-\d{2}-\d{2}$/.test(t);
  const base = { kind: 'range', key: f + '_' + t, from: f, to: t, scaleTo: opt.scaleTo || 0, label: valid ? vinsDates(f, t) : 'Custom range' };
  if (!D) return Object.assign(base, { ok: false, loading: true, why: 'The figures are still loading.' });
  if (!valid) return Object.assign(base, { ok: false, why: 'Pick the first and the last day.' });
  if (f > t) return Object.assign(base, { ok: false, why: 'The first day is after the last day.' });
  if (t > (x.yest || vinsAdd(D.today, -1))) return Object.assign(base, { ok: false, why: 'The range runs past yesterday: today is not complete yet.' });
  const hit = plrCoverNear(D, x, 's', D.brands[0], f, t, opt.snap ? PLR_SNAP : 0);
  if (!hit) return Object.assign(base, { ok: false, loading: !D.grans.month && !!x.monLoading,
    why: 'No figures per product for ' + base.label + ': Sellora keeps ' + PLR_M.dayKeep + ' days per day' + (x.dailyFrom ? ' (from ' + x.dailyFrom + ')' : '') + ', 26 whole weeks, and whole months before that'
      + (!D.grans.month && x.monLoading ? ' (the monthly orders are still being read)' : '') + '.' });
  return Object.assign(base, { ok: true, why: '', src: 'mix', parts: hit.parts, asked: [f, t], from: hit.from, to: hit.to, nDays: hit.n, label: vinsDates(hit.from, hit.to) });
}
/** What a range is compared with. o: { cmp: prev · yoy · none, pick: the quick pick, rate: true = at a daily rate (the comparison is brought to
 *  the range's own number of days), false = the plain totals }.
 *  Before it: a month, quarter or year still running is set against the WHOLE one before (at a daily rate; as totals: its first days); the last
 *  month against the month before; anything else against as many days just before. Last year: the same days; when only whole months are kept
 *  that far back, the whole months (at a daily rate only). */
function plrCmpRange(D, X, span, o) {
  const opt = o || {}, rate = !!opt.rate;
  if (opt.cmp === 'none') return { none: true, ok: false, why: '', label: 'no comparison' };
  if (!span || !span.ok) return { ok: false, why: '' };
  const n = span.nDays, to1 = opt.pick === 'mtd' || opt.pick === 'qtd' || opt.pick === 'ytd', ym = span.from.slice(0, 7);
  const tries = [];
  if (opt.cmp === 'yoy') {
    const f = plrYearBack(span.from), t = plrYearBack(span.to);
    tries.push([f, plrWholeMonths(span.from, span.to) ? vinsMonthEnd(t.slice(0, 7)) : t]);
    if (rate && to1) tries.push([f, vinsMonthEnd(t.slice(0, 7))]);
  } else if (to1 && !plrWholeMonths(span.from, span.to)) {
    const f = opt.pick === 'mtd' ? vinsMonthShift(ym, -1) : opt.pick === 'qtd' ? vinsMonthShift(ym, -3) : vinsMonthShift(ym, -12);
    tries.push([f + '-01', rate ? vinsAdd(span.from, -1) : vinsAdd(f + '-01', n - 1)]);
  } else if (plrWholeMonths(span.from, span.to)) {
    tries.push([vinsMonthShift(ym, -plrMonthsIn(span.from, span.to).length) + '-01', vinsAdd(span.from, -1)]);
  } else tries.push([vinsAdd(span.from, -n), vinsAdd(span.from, -1)]);
  let first = null;
  for (const [f, t] of tries) {
    const r = plrRange(D, X, f, t, { snap: rate, scaleTo: rate ? n : 0 });
    if (r.ok) return r;
    first = first || r;
  }
  return first;
}

/* ==================================================================================================================
 * ADDING UP a span per product: Map(item → Float64Array(9)) and what is known per brand: { ad: {b}, sess: {b}, adWhy, sessWhy }.
 * The 6-week average divides each figure by the weeks that hold it (ads and sessions per brand), as the old page did for sessions.
 * ================================================================================================================== */
function plrSum(D, X, span) {
  const out = { by: new Map(), ad: {}, sess: {}, adWhy: '', sessWhy: '' };
  if (!span || !span.ok) return out;
  const x = X || {}, brands = D.brands;
  const cell = i => { let c = out.by.get(i); if (!c) { c = new Float64Array(PLR_NF); out.by.set(i, c); } return c; };
  if (span.src === 'mix') return plrSumMix(D, x, span, out, cell);
  if (span.src === 'day') {
    const idx = plrIdx(D);
    brands.forEach(b => Object.entries((x.daily || {})[b] || {}).forEach(([a, days]) => {
      const i = idx.get(b + '|' + String(a).toUpperCase());
      if (i === undefined) return;
      Object.entries(days || {}).forEach(([d, v]) => { if (d < span.from || d > span.to) return; const c = cell(i); c[0] += +v[0] || 0; c[1] += +v[1] || 0; });
    }));
    const adOk = !!(x.adsDay && x.adsDayFrom && span.from >= x.adsDayFrom && (!x.adsDayTo || span.to <= x.adsDayTo));
    brands.forEach(b => { out.ad[b] = adOk && !!(x.adsDay || {})[b]; });
    if (adOk) brands.forEach(b => Object.entries(x.adsDay[b] || {}).forEach(([a, days]) => {
      const i = idx.get(b + '|' + String(a).toUpperCase());
      if (i === undefined) return;
      Object.entries(days || {}).forEach(([d, v]) => { if (d < span.from || d > span.to) return; const c = cell(i); for (let k = 0; k < 5; k++) c[2 + k] += +v[k] || 0; });
    }));
    out.adWhy = adOk ? '' : !x.adsDay && x.adsDayState === 'reading' ? 'The ad figures per day are still being read.'
      : !x.adsDayFrom ? 'No ad figures per day came back from the backend.' : 'The ad figures per day reach ' + (x.adsDayTo ? 'up to ' + x.adsDayTo : 'only the last ' + PLR_M.dayKeep + ' days') + ', so they do not cover ' + span.label + '.';
    // sessions come per week: only a range of whole weeks has them
    const G = D.grans.week, wk = plrWholeWeeks(span.from, span.to) && G ? plrWeeksIn(span.from, vinsSunday(span.to)).map(w => G.keys.indexOf(w)) : null;
    if (wk && wk.every(p => p >= 0)) {
      const on = new Set(wk), f = G.f;
      brands.forEach(b => { out.sess[b] = wk.every(p => G.sessBy[b] && G.sessBy[b][p]); });
      for (let r = 0; r < f.n; r++) if (on.has(f.p[r])) { const c = cell(f.i[r]); c[7] += f.ss[r]; c[8] += f.pv[r]; }
    } else { brands.forEach(b => { out.sess[b] = false; }); out.sessWhy = 'Amazon gives sessions per week (Sunday to Saturday): pick whole weeks to see them.'; }
    return out;
  }
  const G = span.G, pos = span.pos, on = new Map(pos.map((p, j) => [p, j])), f = G.f;
  brands.forEach(b => {
    out.ad[b] = span.avg ? pos.some(p => G.adBy[b] && G.adBy[b][p]) : pos.every(p => G.adBy[b] && G.adBy[b][p]);
    out.sess[b] = span.avg ? pos.some(p => G.sessBy[b] && G.sessBy[b][p]) : pos.every(p => G.sessBy[b] && G.sessBy[b][p]);
  });
  const nAd = {}, nSs = {};
  if (span.avg) brands.forEach(b => { nAd[b] = pos.filter(p => G.adBy[b] && G.adBy[b][p]).length; nSs[b] = pos.filter(p => G.sessBy[b] && G.sessBy[b][p]).length; });
  for (let r = 0; r < f.n; r++) {
    const p = f.p[r];
    if (!on.has(p)) continue;
    const i = f.i[r], b = D.items[i].b, c = cell(i);
    c[0] += f.u[r]; c[1] += f.s[r];
    const adHere = G.adBy[b] && G.adBy[b][p], ssHere = G.sessBy[b] && G.sessBy[b][p];
    if (adHere) { c[2] += f.im[r]; c[3] += f.c[r]; c[4] += f.sp[r]; c[5] += f.ao[r]; c[6] += f.as[r]; }
    if (ssHere) { c[7] += f.ss[r]; c[8] += f.pv[r]; }
  }
  if (span.avg) out.by.forEach((c, i) => {
    const b = D.items[i].b, n = pos.length;
    c[0] /= n; c[1] /= n;
    for (let k = 2; k < 7; k++) c[k] = nAd[b] ? c[k] / nAd[b] : 0;
    for (let k = 7; k < 9; k++) c[k] = nSs[b] ? c[k] / nSs[b] : 0;
  });
  const wait = x.adWait && brands.some(b => pos.some(p => (x.adWait[b] || {})[G.keys[p]]));
  out.adWhy = wait ? 'Amazon is still building the monthly ad report for ' + span.label + ' (usually 2–5 minutes).'
    : span.src === 'week' ? 'No ad figures for ' + span.label + ': the weekly ad figures cover about 13 weeks.'
      : 'No ad figures for ' + span.label + ': Amazon keeps about 95 days of ad reports.';
  out.sessWhy = 'No sessions for ' + span.label + ': Sellora keeps 26 weeks of sessions per product' + (span.src === 'month' ? ', and a month needs every one of its weeks.' : '.');
  return out;
}
/* A per-day cache as flat columns (item, day number, its figures), made once per model and cache: every range then reads the same ones. */
function plrDayRows(D, src, nf) {
  if (!D._dayRows) D._dayRows = new Map();
  if (D._dayRows.has(src)) return D._dayRows.get(src);
  const idx = plrIdx(D), i = [], d = [], v = [], num = new Map();
  const dayNo = s => { let n = num.get(s); if (n === undefined) { n = Math.round(Date.parse(s + 'T00:00:00Z') / 86400000); num.set(s, n); } return n; };
  D.brands.forEach(b => Object.entries((src || {})[b] || {}).forEach(([a, days]) => {
    const it = idx.get(b + '|' + String(a).toUpperCase());
    if (it === undefined) return;
    Object.entries(days || {}).forEach(([day, row]) => { i.push(it); d.push(dayNo(day)); for (let k = 0; k < nf; k++) v.push(+row[k] || 0); });
  }));
  const R = { n: i.length, i: Int32Array.from(i), d: Int32Array.from(d), v: Float64Array.from(v), nf };
  D._dayRows.set(src, R);
  return R;
}
// A range (plrRange): each brand's sales, ads and sessions from their own pieces, each at the range's days (scaleTo) when it is a comparison
function plrSumMix(D, x, span, out, cell) {
  const NO = s => Math.round(Date.parse(s + 'T00:00:00Z') / 86400000), take = { week: {}, month: {} }, days = [];
  D.brands.forEach(b => Object.keys(PLR_FAM).forEach(fam => {
    const cov = fam === 's' ? { parts: span.parts, n: span.nDays } : plrCoverNear(D, x, fam, b, span.from, span.to, span.scaleTo ? PLR_SNAP : 0);
    if (fam !== 's') out[fam === 'ad' ? 'ad' : 'sess'][b] = !!cov;
    if (!cov) return;
    const k = span.scaleTo ? span.scaleTo / cov.n : 1;
    cov.parts.forEach(p => {
      if (p.src === 'day') days.push({ b, fam, from: NO(p.from), to: NO(p.to), k });
      else { const T = take[p.src]; (T[p.p] || (T[p.p] = [])).push([b, PLR_FAM[fam], k]); }
    });
  }));
  days.forEach(q => {
    const [f0] = PLR_FAM[q.fam], R = plrDayRows(D, q.fam === 's' ? x.daily : x.adsDay, q.fam === 's' ? 2 : 5);
    for (let r = 0; r < R.n; r++) {
      if (R.d[r] < q.from || R.d[r] > q.to || D.items[R.i[r]].b !== q.b) continue;
      const c = cell(R.i[r]);
      for (let k = 0; k < R.nf; k++) c[f0 + k] += R.v[r * R.nf + k] * q.k;
    }
  });
  ['week', 'month'].forEach(g => {
    const T = take[g], G = D.grans[g];
    if (!G || !Object.keys(T).length) return;
    const f = G.f, cols = VINS_MET.map(k => f[k]);
    for (let r = 0; r < f.n; r++) {
      const list = T[f.p[r]];
      if (!list) continue;
      const b = D.items[f.i[r]].b;
      for (const [who, [a, z], k] of list) if (who === b) { const c = cell(f.i[r]); for (let j = a; j < z; j++) c[j] += cols[j][r] * k; }
    }
  });
  const wait = x.adWait && D.brands.some(b => plrMonthsIn(span.from, span.to).some(m => (x.adWait[b] || {})[m]));
  out.adWhy = !x.adsDay && x.adsDayState === 'reading' ? 'The ad figures per day are still being read.'
    : wait ? 'Amazon is still building the monthly ad report for ' + span.label + ' (usually 2–5 minutes).'
      : 'No ad figures per product for ' + span.label + ': Sellora keeps them for ' + PLR_M.dayKeep + ' days per day and about 13 whole weeks. Older whole months come from Amazon\'s monthly ad reports (Read monthly ads, at the top).';
  out.sessWhy = 'No sessions for ' + span.label + ': Amazon gives them per week (Sunday to Saturday), so they need whole weeks or whole months.';
  return out;
}
// brand|ASIN → item, made once per model
function plrIdx(D) {
  if (!D._plrIdx) D._plrIdx = new Map(D.items.map(it => [it.b + '|' + it.asin, it.i]));
  return D._plrIdx;
}

/* ==================================================================================================================
 * THE FIGURES OF ONE ROW (a parent or one of its sizes), from its sums now and in the comparison. Unknown = null, with the reason.
 * c, k: Float64Array(9) or null · ad, ss: known now · adK, ssK: known in the comparison · n: the period's days · q: stock (null unknown)
 * ================================================================================================================== */
function plrFigs(c, k, o) {
  const v = c || new Float64Array(PLR_NF), w = k || null;
  const ad = !!o.ad, ss = !!o.ss, cmpOn = !!o.cmpOk;
  const u = v[0], s = v[1];
  const r = {
    s, u, ss: ss ? v[7] : null, pv: ss ? v[8] : null,
    sp: ad ? v[4] : null, as: ad ? v[6] : null, im: ad ? v[2] : null, c: ad ? v[3] : null, ao: ad ? v[5] : null,
    q: o.q == null ? null : o.q,
  };
  r.cvr = ss ? plrDiv(u, v[7]) : null;
  r.acos = ad ? plrDiv(v[4], v[6]) : null;
  r.tacos = ad ? plrDiv(v[4], s) : null;
  r.roas = ad ? plrDiv(v[6], v[4]) : null;
  r.adShare = ad ? plrDiv(v[6], s) : null;
  r.ctr = ad ? plrDiv(v[3], v[2]) : null;
  r.cpc = ad ? plrDiv(v[4], v[3]) : null;
  r.adCvr = ad ? plrDiv(v[5], v[3]) : null;
  // the comparison: sales always (when the comparison exists), ad spend and sessions only when both sides hold them
  r.sC = cmpOn ? (w ? w[1] : 0) : null;
  r.uC = cmpOn ? (w ? w[0] : 0) : null;
  r.ch = cmpOn && r.sC > 0 ? (s - r.sC) / r.sC : null;
  r.d = cmpOn ? s - r.sC : null;
  r.spC = cmpOn && ad && o.adK ? (w ? w[4] : 0) : null;
  r.spCh = r.spC != null && r.spC > 0 ? (r.sp - r.spC) / r.spC : null;
  r.spD = r.spC != null ? r.sp - r.spC : null;
  r.ssC = cmpOn && o.ssK ? (w ? w[7] : 0) : null;
  // days of stock: stock ÷ the period's average units a day (no sale: "no sales" when there is stock)
  const perDay = o.n > 0 ? u / o.n : 0;
  r.dos = r.q == null ? null : perDay > 0 ? r.q / perDay : r.q > 0 ? Infinity : null;
  return r;
}

/* ==================================================================================================================
 * THE MODEL: one row per parent (and its sizes), for the brands chosen, with the shares of the brand choice's totals.
 * o: { D, X, kind, key, from, to, cmp, brands, parentOf(b, asin) → parent, health: { b: [{ asin, parent, … }] } }
 * → { span, cmpSpan, rows: [parent rows, biggest sales first], T: { s, sp, spOk }, why, loading }
 * A parent row: { key: 'b|parent', brand, parent, kids: [child rows], n, ...plrFigs }; a child row: { key, brand, parent, asin, sku, item, color, size, ... }
 * ================================================================================================================== */
function plrModel(o) {
  const D = o.D, X = o.X || {};
  const span = plrSpan(D, X, o.kind, o.key, o.from, o.to);
  if (!span.ok) return { span, cmpSpan: null, rows: [], T: { s: 0, sp: null }, why: span.why, loading: !!span.loading };
  const cmpSpan = plrCmp(D, X, span, o.cmp);
  const now = plrSum(D, X, span), was = cmpSpan.ok ? plrSum(D, X, cmpSpan) : null;
  const brands = (o.brands || D.brands).filter(b => D.brands.includes(b));
  const parentOf = typeof o.parentOf === 'function' ? o.parentOf : (b, a) => a;
  // the stock per product (Variation Insights' D.stock: the saved stock per SKU, added up per ASIN); unknown when not in the record
  const stockOf = i => { const st = D.stock && D.stock.get(i); return st ? st.q : null; };
  const fam = new Map();
  const famOf = (b, parent) => { const key = b + '|' + parent; let f = fam.get(key); if (!f) { f = { key, brand: b, parent, kids: new Map() }; fam.set(key, f); } return f; };
  D.items.forEach(it => {
    if (!brands.includes(it.b)) return;
    if (!now.by.has(it.i) && !(was && was.by.has(it.i)) && stockOf(it.i) == null) return;    // nothing to show for it, ever
    const f = famOf(it.b, it.noAsin ? it.asin : parentOf(it.b, it.asin) || it.asin);
    f.kids.set(it.asin, { item: it.i, asin: it.asin, sku: it.sku, color: it.color, size: it.size });
  });
  // a listed size with no figure at all still counts in "N sizes" (Listing Health knows it)
  brands.forEach(b => ((o.health || {})[b] || []).forEach(h => {
    const a = String(h.asin || '').trim().toUpperCase();
    if (!a) return;
    const f = famOf(b, String(h.parent || '').trim().toUpperCase() || a);
    if (!f.kids.has(a)) {
      const i = plrIdx(D).get(b + '|' + a);
      f.kids.set(a, i !== undefined && D.items[i] ? { item: i, asin: a, sku: D.items[i].sku, color: D.items[i].color, size: D.items[i].size } : { item: -1, asin: a, sku: h.sku || '', color: '', size: '' });
    }
  }));
  const n = span.nDays, cOk = !!cmpSpan.ok;
  const add = (into, c) => { if (c) for (let k = 0; k < PLR_NF; k++) into[k] += c[k]; };
  const rows = [];
  fam.forEach(f => {
    const b = f.brand, ad = !!now.ad[b], ss = !!now.sess[b], adK = !!(was && was.ad[b]), ssK = !!(was && was.sess[b]);
    const P = new Float64Array(PLR_NF), PC = new Float64Array(PLR_NF);
    let q = null;
    const kids = [...f.kids.values()].map(k => {
      const c = k.item >= 0 ? now.by.get(k.item) : null, w = k.item >= 0 && was ? was.by.get(k.item) : null, kq = k.item >= 0 ? stockOf(k.item) : null;
      add(P, c); add(PC, w);
      if (kq != null) q = (q || 0) + kq;
      return Object.assign({ key: b + '|' + f.parent + '|' + k.asin, brand: b, parent: f.parent, asin: k.asin, sku: k.sku, item: k.item, color: k.color, size: k.size, child: true },
        plrFigs(c, w, { ad, ss, adK, ssK, cmpOk: cOk, n, q: kq }));
    });
    const row = Object.assign({ key: f.key, brand: b, parent: f.parent, n: kids.length }, plrFigs(P, PC, { ad, ss, adK, ssK, cmpOk: cOk, n, q }));
    kids.forEach(k => { k.spPar = k.sp != null && row.sp > 0 ? k.sp / row.sp : null; });
    row.kids = kids;
    rows.push(row);
  });
  // the shares: of ALL sales and ALL ad spend of the brand choice (before any filter)
  const T = { s: 0, sp: 0, spOk: brands.every(b => now.ad[b]) };
  rows.forEach(r => { T.s += r.s; if (r.sp != null) T.sp += r.sp; });
  if (!T.spOk) T.sp = null;
  const shareOf = r => { r.share = T.s > 0 ? r.s / T.s : null; r.spShare = r.sp != null && T.sp > 0 ? r.sp / T.sp : null; };
  rows.forEach(r => { shareOf(r); r.kids.forEach(shareOf); });
  rows.sort((a, b) => b.s - a.s || String(a.parent).localeCompare(String(b.parent)));
  return { span, cmpSpan, rows, T, now, was, why: '', loading: false, adWhy: now.adWhy, sessWhy: now.sessWhy, cmpAdWhy: was ? was.adWhy : '', cmpSessWhy: was ? was.sessWhy : '' };
}

/** The TOTAL of the rows on screen: sums, and every ratio worked out from the sums (never an average of percentages). */
function plrTotal(rows, T, o) {
  const opt = o || {}, sum = k => rows.reduce((t, r) => t + (r[k] || 0), 0), all = k => rows.length > 0 && rows.every(r => r[k] != null);
  const known = k => rows.some(r => r[k] != null);
  const c = new Float64Array(PLR_NF), w = new Float64Array(PLR_NF);
  c[0] = sum('u'); c[1] = sum('s'); c[2] = sum('im'); c[3] = sum('c'); c[4] = sum('sp'); c[5] = sum('ao'); c[6] = sum('as'); c[7] = sum('ss'); c[8] = sum('pv');
  w[0] = sum('uC'); w[1] = sum('sC'); w[4] = sum('spC'); w[7] = sum('ssC');
  const qs = rows.filter(r => r.q != null);
  const t = plrFigs(c, w, { ad: all('sp'), ss: all('ss'), adK: all('spC'), ssK: all('ssC'), cmpOk: known('sC'), n: opt.n || 0, q: qs.length ? qs.reduce((a, r) => a + r.q, 0) : null });
  t.share = T && T.s > 0 ? t.s / T.s : null;
  t.spShare = t.sp != null && T && T.sp > 0 ? t.sp / T.sp : null;
  t.n = rows.length;
  t.spKnown = rows.filter(r => r.sp != null).length;
  return t;
}
