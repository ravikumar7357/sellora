/* ================= SALES · PARENT LISTING REVIEW — THE MATHS (redesign by Vansh, 21 Dec 2026: a deliberate change, not translated) =================
 * Screen: Sales → Analyse → Parent Listing Review (sales/parent-listing-review.js draws the table, sales/plr-insights.js the cards).
 * This file only counts: no screen, no network, no saving. It is built ON Variation Insights' own model (sales/variation-calc.js
 * vinsBuild: the catalogue, the nightly caches weekly · adsAsin · sessions · dailyAsin, the monthly orders and ad reports, the saved
 * stock — read by sales/variation-data.js vinsLoad / vinsLoadMonths). One shared copy: nothing here reads a figure a second way.
 * Two more sources, both nightly caches the page already reads: dailyAsin (units and sales per ASIN per day, 45 days) and adsAsinDay
 * (impressions, clicks, spend, ad orders, ad sales per ASIN per day, 45 days) — only for a Custom range inside those 45 days.
 *
 * PERIODS: Week · Month · Quarter (Variation Insights' own periods) · Year to date (the whole months of this year) · Custom range.
 * COMPARE WITH: Previous period · Same period last year · 6-week average (the old page's baseline: the six weeks up to and including
 * the week, Prime Day weeks left out) · None. A period or comparison with no source says why (plrSpan / plrCmp .why); a figure the
 * source does not hold is null (the screen shows "—" with the reason on hover), never 0.
 * Main functions: plrKeys, plrSpan, plrCmp, plrSum, plrFigs, plrModel. Tests: tests/plr-calc-test.js. */

const PLR_KINDS = [['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['ytd', 'Year to date'], ['custom', 'Custom range']];
const PLR_CMPS = [['prev', 'Previous period'], ['yoy', 'Same period last year'], ['avg6', '6-week average'], ['none', 'None']];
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

/** The comparison for a span: → { none } · { ok: false, why } · a span (plrSpan's shape) · the 6-week average { avg: true, pos, … }. */
function plrCmp(D, X, span, cmp) {
  if (cmp === 'none') return { none: true, ok: false, why: '', label: 'no comparison' };
  if (!span || !span.ok) return { ok: false, why: '' };
  const k = span.kind;
  if (cmp === 'avg6') {
    if (k !== 'week') return { ok: false, why: 'The 6-week average is a weekly baseline: pick Week to compare with it.' };
    const G = D.grans.week, done = G.keys.filter((w, p) => !G.thin[p] && w <= span.key);
    const weeks = done.filter(w => !plExcludedWeekSafe(w)).slice(-PLR_M.avgWeeks);
    if (!weeks.length) return { ok: false, why: 'No complete weeks to average.' };
    const skipped = done.slice(done.indexOf(weeks[0])).filter(w => plExcludedWeekSafe(w)).map(w => vinsLabel('week', w) + ' (' + plExcludedWeekSafe(w).why + ')');
    return { ok: true, avg: true, kind: 'week', src: 'week', G, pos: weeks.map(w => G.keys.indexOf(w)), weeks, skipped, nDays: 7,
      from: weeks[0], to: vinsAdd(weeks[weeks.length - 1], 6),
      label: weeks.length + '-week average (' + vinsLabel('week', weeks[0]) + ' to ' + vinsLabel('week', weeks[weeks.length - 1]) + ')' + (skipped.length ? ', leaving out ' + skipped.join(', ') : '') };
  }
  if (cmp === 'prev') {
    if (k === 'ytd') return { ok: false, why: 'Year to date has no previous period of the same kind: compare with the same period last year.' };
    if (k === 'custom') { const n = span.nDays; return plrNamed(plrSpan(D, X, 'custom', '', vinsAdd(span.from, -n), vinsAdd(span.from, -1)), 'the ' + n + ' days before'); }
    const prev = vinsShift(k, span.key, -1);
    const r = plrSpan(D, X, k, prev);
    return r.key === prev ? r : { ok: false, why: 'No figures for ' + vinsLabel(k, prev, true) + '.' };
  }
  // the same period last year
  if (k === 'week') return { ok: false, why: 'Sellora keeps 26 weeks of weekly figures per product, so a week a year ago has none. Pick Month, Quarter or Year to date to compare with last year.' };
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
 * ADDING UP a span per product: Map(item → Float64Array(9)) and what is known per brand: { ad: {b}, sess: {b}, adWhy, sessWhy }.
 * The 6-week average divides each figure by the weeks that hold it (ads and sessions per brand), as the old page did for sessions.
 * ================================================================================================================== */
function plrSum(D, X, span) {
  const out = { by: new Map(), ad: {}, sess: {}, adWhy: '', sessWhy: '' };
  if (!span || !span.ok) return out;
  const x = X || {}, brands = D.brands;
  const cell = i => { let c = out.by.get(i); if (!c) { c = new Float64Array(PLR_NF); out.by.set(i, c); } return c; };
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
    out.adWhy = adOk ? '' : 'The ad figures per day reach ' + (x.adsDayTo ? 'up to ' + x.adsDayTo : 'only the last ' + PLR_M.dayKeep + ' days') + ', so they do not cover ' + span.label + '.';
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
