/* ================= SALES · VARIATION INSIGHTS — THE COMMAND CENTRE'S MATHS (25 Dec 2026) =================
 * What the sections of Variation Insights need beyond sales/variation-calc.js (the model, the window, the rows, the action cards) and
 * sales/plr-calc.js (any dates, sums per product). This file only counts and words: no screen, no network, no saving.
 *   the last day every per-day source holds (vinsLastDay) · the filters' lists with their counts (vinsFacets) · parent and launch type per
 *   product (vinsTag) · one measure per row with its change, share and rank (vinsTab) · months side by side (vinsMonthCols, vinsSeries) ·
 *   the totals of any span (vinsTotals) · the stock forecast (vinsForecast) · what stands out (vinsOutliers) and the one sentence that says
 *   what matters most and why (vinsSay) · numbers as this page writes them (vinsUsd, vinsPc, vinsMetTxt).
 * A figure the sources do not hold is null (the screen shows "—" with the reason), never 0. Tests: tests/sellora-vins-range-test.js. */

const VINS_METRICS = [['s', 'Total sales', 'money'], ['u', 'Units', 'int'], ['o', 'Orders', 'int'], ['as', 'Ad sales', 'money'], ['sp', 'Ad spend', 'money'], ['org', 'Organic sales', 'money'],
  ['acos', 'ACoS', 'pct'], ['tacos', 'TACoS', 'pct'], ['ss', 'Sessions', 'int'], ['cvr', 'Conversion', 'pct']];
const VINS_IS_RATIO = m => ['acos', 'tacos', 'cvr', 'orgSh', 'aov'].includes(m);     // a rate: no share, no "per day"
const VINS_IS_COST = m => ['sp', 'acos', 'tacos'].includes(m);                       // up is bad
const vinsMetName = m => (VINS_METRICS.find(x => x[0] === m) || VINS_METRICS[0])[1];
const VINS_NO_ORDERS = 'Orders are kept per day for a whole brand only (Sales Dashboard), not per product.';
const VINS_KEYS = { all: () => 'all', color: it => it.color, fam: it => it.fam, size: it => it.size, cat: it => it.cat, sub: it => it.sub, par: it => it.par, launch: it => it.launch, item: it => it.i };
const VINS_DIM = { color: 'Colour', fam: 'Colour family', size: 'Size', cat: 'Category', sub: 'Sub-category', par: 'Parent', launch: 'Launch', item: 'Child ASIN' };

/* ---------- numbers as this page writes them: $371.0K · $9,300 · 27.3% · 1,234 ---------- */
function vinsUsd(v) {
  if (!vinsOk(v)) return '—';
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  return a >= 999950 ? s + '$' + (a / 1e6).toFixed(2) + 'M' : a >= 1e4 ? s + '$' + (a / 1e3).toFixed(1) + 'K' : a > 0 && a < 1 ? s + '<$1' : s + '$' + Math.round(a).toLocaleString('en-US');
}
const vinsPc = v => (vinsOk(v) ? (v < 0 ? '−' : '') + (Math.abs(v) * 100).toFixed(1) + '%' : '—');
const vinsCount = v => (!vinsOk(v) ? '—' : Math.abs(v) >= 999950 ? (v / 1e6).toFixed(2) + 'M' : Math.abs(v) < 10 && Math.abs(v - Math.round(v)) > 0.05 ? v.toFixed(1) : Math.round(v).toLocaleString('en-US').replace('-', '−'));
const vinsMetTxt = (m, v) => (!vinsOk(v) ? '—' : m === 'aov' ? '$' + v.toFixed(2) : VINS_IS_RATIO(m) ? vinsPc(v) : ['s', 'as', 'sp', 'org'].includes(m) ? vinsUsd(v) : vinsCount(v));
const vinsMove = v => (!vinsOk(v) ? '—' : Math.abs(v) < 0.0005 ? '0.0%' : (v > 0 ? '▲ ' : '▼ ') + (Math.abs(v) > 9.99 ? '>999%' : (Math.abs(v) * 100).toFixed(1) + '%'));
// a change in the measure's own words: +$1,200 · −35 · +2.1 pts
const vinsDiff = (m, v) => (!vinsOk(v) ? '—' : !VINS_IS_RATIO(m) && Math.abs(v) < 0.5 ? vinsMetTxt(m, 0) : m !== 'aov' && VINS_IS_RATIO(m) ? vinsPts(v) : (v > 0 ? '+' : v < 0 ? '−' : '') + vinsMetTxt(m, Math.abs(v)));

/* ---------- the days ---------- */
const VINS_MAXDAY = typeof WeakMap === 'function' ? new WeakMap() : null;
/** The newest day in a per-day cache ({ brand: { asin: { day: … } } }); '' when it has none. */
function vinsMaxDay(d) {
  if (!d) return '';
  if (VINS_MAXDAY && VINS_MAXDAY.has(d)) return VINS_MAXDAY.get(d);
  let to = '';
  Object.values(d).forEach(byA => Object.values(byA || {}).forEach(days => { for (const k in days) if (k > to) to = k; }));
  if (VINS_MAXDAY) VINS_MAXDAY.set(d, to);
  return to;
}
/** The last day this page counts: yesterday, or the last day the sales per product hold; the ads' last day when it is at most 3 days earlier. */
function vinsLastDay(today, dailyTo, adsTo) {
  const yest = vinsAdd(today, -1), last = dailyTo && dailyTo < yest ? dailyTo : yest;
  return adsTo && adsTo < last && plrDays(adsTo, last) <= PLR_SNAP + 1 ? adsTo : last;
}

/* ---------- parent and launch type per product; the filters' lists ---------- */
/** T: { parentOf(b, asin), nameOf(b, parent), launchOf(b, parent) → 'Old' | 'New' | 'Unknown' } */
function vinsTag(D, T) {
  D.parNames = new Map();
  D.items.forEach(it => {
    const p = T.parentOf(it.b, it.asin) || it.asin;
    it.par = it.b + '|' + p;
    if (!D.parNames.has(it.par)) D.parNames.set(it.par, { name: T.nameOf(it.b, p) || p, launch: T.launchOf(it.b, p) || 'Unknown', asin: p, b: it.b });
    it.launch = D.parNames.get(it.par).launch;
  });
  return D;
}
/** A group's name on screen: a parent's title, a product's words, else the value itself. */
function vinsKeyName(D, dim, key, both) {
  if (dim === 'par') { const p = D.parNames && D.parNames.get(key); return p ? p.name + (both ? ' (' + VINS_BRAND[p.b] + ')' : '') : String(key || 'Unknown').split('|').pop(); }
  if (dim === 'item') { const it = D.items[key]; return it ? vinsName(it) + (both ? ' (' + VINS_BRAND[it.b] + ')' : '') : String(key); }
  return key == null ? 'Unknown' : String(key);
}
const VINS_FILTERS = ['cat', 'sub', 'launch', 'par', 'fam', 'color', 'size'];
/** Each filter's choices, given the OTHER filters → { cat: ['Napkins', …], …, n: child ASINs on view, parents }. */
function vinsFacets(D, S) {
  const out = {};
  VINS_FILTERS.forEach(k => {
    const m = vinsMask(D, Object.assign({}, S, { [k]: '', list: null })), set = new Set();
    D.items.forEach((it, i) => { if (m[i] && it[k]) set.add(it[k]); });
    const name = v => (k === 'par' ? vinsKeyName(D, 'par', v) : String(v));
    out[k] = [...set].sort((a, b) => (a === 'Unknown' ? 1 : 0) - (b === 'Unknown' ? 1 : 0) || name(a).localeCompare(name(b), 'en', { numeric: true }));
  });
  const m = vinsMask(D, S), pars = new Set();
  let n = 0;
  D.items.forEach((it, i) => { if (m[i]) { n++; pars.add(it.par); } });
  out.n = n; out.parents = pars.size;
  return out;
}

/* ==================================================================================================================
 * ONE MEASURE PER ROW: vinsRows' rows with v (now), was, ch (%), d (the difference), share, rank, move (places up; null: not ranked before)
 * ================================================================================================================== */
function vinsTab(D, ctx, keyFn, m, o) {
  const rows = vinsRows(D, ctx, keyFn, o), ratio = VINS_IS_RATIO(m);
  let T = 0, TP = 0;
  rows.forEach(r => {
    r.v = m === 'o' ? null : vinsMetOf(r.c, m, ctx.adOk, ctx.ssOk);
    r.was = m === 'o' || !r.k ? null : vinsMetOf(r.k, m, ctx.adPOk, ctx.ssPOk);
    r.ch = vinsChange(r.v, r.was);
    r.d = r.v == null || r.was == null ? null : r.v - r.was;
    T += r.v || 0; TP += r.was || 0;
  });
  rows.forEach(r => { r.share = ratio || !T || r.v == null ? null : r.v / T; });
  const by = f => (a, b) => (f(b) == null ? -Infinity : f(b)) - (f(a) == null ? -Infinity : f(a)) || b.s - a.s || 0;
  const now = r => (ratio ? r.s : r.v), was = r => (ratio ? r.sP : r.was);
  const old = new Map(rows.filter(r => was(r) > 0).sort(by(was)).map((r, i) => [r.key, i + 1]));
  rows.sort(by(now)).forEach((r, i) => { r.rank = i + 1; r.rankP = old.get(r.key) || null; r.move = ctx.was && r.rankP ? r.rankP - r.rank : null; });
  rows.total = { v: ratio ? null : T, was: ratio || !ctx.was ? null : TP };
  return rows;
}
/** Why a row's figure (or its comparison) is "—". */
function vinsWhyNo(ctx, m, was) {
  const w = ctx.w;
  if (was && !ctx.was) return w.none ? 'No comparison chosen.' : w.why || 'No comparison.';
  if (m === 'o') return VINS_NO_ORDERS;
  const ad = ['as', 'sp', 'org', 'acos', 'tacos'].includes(m), ss = ['ss', 'cvr'].includes(m);
  if (ad && !(was ? ctx.adPOk : ctx.adOk)) return (was ? ctx.was.adWhy : ctx.adWhy) || 'No ad figures.';
  if (ss && !(was ? ctx.ssPOk : ctx.ssOk)) return (was ? ctx.was.sessWhy : ctx.ssWhy) || 'No sessions.';
  return was ? 'Nothing in ' + w.prevShort + ' to compare with.' : m === 'acos' ? 'No ad sales in these days.' : 'Nothing sold in these days.';
}
/** The rows whose change stands far apart from the others' (median ± 3.5 robust deviations, and 25 points off) → Map(key → why). */
function vinsOutliers(rows) {
  const T = rows.reduce((a, r) => a + r.s, 0), list = rows.filter(r => vinsOk(r.ch) && r.key !== 'Unknown' && r.s + (r.sP || 0) >= T * 0.01), out = new Map();
  if (list.length < 8) return out;
  const mid = a => { const x = a.slice().sort((p, q) => p - q), h = x.length >> 1; return x.length % 2 ? x[h] : (x[h - 1] + x[h]) / 2; };
  const med = mid(list.map(r => r.ch)), dev = Math.max(0.03, 1.4826 * mid(list.map(r => Math.abs(r.ch - med))));
  list.forEach(r => { if (Math.abs(r.ch - med) > 3.5 * dev && Math.abs(r.ch - med) > 0.25) out.set(r.key, 'Stands out: ' + vinsMove(r.ch) + ', while the middle of the list moved ' + vinsMove(med) + '.'); });
  return out;
}

/* ==================================================================================================================
 * MONTHS SIDE BY SIDE: every month back from the last day, each a span plrSum adds up. Before the monthly orders are read, a month is put
 * together from whole weeks and days (up to 3 days off at each end, at its daily rate): approx says which days.
 * ================================================================================================================== */
function vinsMonthCols(D, X, n) {
  const x = vinsX(D, X), last = x.yest, out = [], brands = D.brands;
  for (let ym = last.slice(0, 7), j = 0; j < (n || 60); j++, ym = vinsMonthShift(ym, -1)) {
    const from = ym + '-01', end = vinsMonthEnd(ym), sofar = end > last, to = sofar ? last : end, days = plrDays(from, to);
    const span = plrRange(D, x, from, to, sofar ? {} : { snap: true, scaleTo: days });
    if (!span.ok) { if (sofar) continue; break; }
    const sum = vinsSumOf(D, x, span);
    out.unshift({ ym, short: plrShort(from, end), long: vinsLabel('month', ym), from, to, days, sofar, span, sum, brands,
      approx: span.from !== from || span.to !== to ? 'Whole weeks and days ' + vinsDates(span.from, span.to) + ' stand for this month until the monthly orders are read.' : '' });
  }
  return out;
}
const vinsKnownIn = (by, brands) => brands.length > 0 && brands.every(b => by[b]);
/** Every group's nine figures per month → Map(key → [Float64Array(9) | null per column]). */
function vinsSeries(D, cols, mask, keyFn) {
  const out = new Map();
  cols.forEach((col, j) => col.sum.by.forEach((c, i) => {
    if (!mask[i]) return;
    const k = keyFn(D.items[i]);
    if (k == null) return;
    let a = out.get(k);
    if (!a) { a = new Array(cols.length).fill(null); out.set(k, a); }
    const t = a[j] || (a[j] = new Float64Array(VINS_MET.length));
    for (let q = 0; q < t.length; q++) t[q] += c[q];
  }));
  return out;
}
/** One measure of a group in a month; rate: per day (a rate stays a rate). null: the month has no such figures; 0: nothing sold. */
function vinsCell(a, j, cols, m, brands, rate) {
  const col = cols[j], ad = vinsKnownIn(col.sum.ad, brands), ss = vinsKnownIn(col.sum.sess, brands);
  if (m === 'o') return null;
  const v = vinsMetOf((a && a[j]) || new Float64Array(VINS_MET.length), m, ad, ss);
  return v == null ? null : rate && !VINS_IS_RATIO(m) ? v / col.days : v;
}
const vinsCellWhy = (col, m, brands) => (m === 'o' ? VINS_NO_ORDERS : ['as', 'sp', 'org', 'acos', 'tacos'].includes(m) && !vinsKnownIn(col.sum.ad, brands) ? col.sum.adWhy
  : ['ss', 'cvr'].includes(m) && !vinsKnownIn(col.sum.sess, brands) ? col.sum.sessWhy : 'Nothing to work it out from in ' + col.long + '.');
/** Sales Dashboard's own days per month, the last n months → [{ ym, short, long, s, u, o, days, sofar, full }] (full: every day is there). */
function vinsSdMonths(sd, brands, last, n) {
  const out = [];
  for (let ym = last.slice(0, 7), j = 0; j < n; j++, ym = vinsMonthShift(ym, -1)) {
    const from = ym + '-01', end = vinsMonthEnd(ym), to = end > last ? last : end, days = plrDays(from, to), t = vinsSdSum(sd, brands, from, to);
    if (!t.days) break;
    out.unshift({ ym, short: plrShort(from, end), long: vinsLabel('month', ym), s: t.s, u: t.u, o: t.o, days, sofar: end > last, full: t.days >= days * brands.length });
  }
  return out;
}

/* ==================================================================================================================
 * THE TOTALS OF A SPAN for the products on view. With no filter but the brand (sd given), sales, units and orders are Sales Dashboard's own days.
 * → { s, u, o, as, sp, ao, org, acos, tacos, orgSh, aov, ss, cvr, days, src, why: { o, ad, ss, s } }; a span at a daily rate is already scaled
 * ================================================================================================================== */
function vinsTotals(D, X, span, mask, brands, sd) {
  const out = { src: 'products', days: span ? span.scaleTo || span.nDays || 0 : 0, why: {} }, c = new Float64Array(VINS_MET.length);
  const ok = !!(span && span.ok), sum = ok ? vinsSumOf(D, vinsX(D, X), span) : null;
  if (ok) sum.by.forEach((v, i) => { if (mask[i]) for (let k = 0; k < c.length; k++) c[k] += v[k]; });
  const ad = ok && vinsKnownIn(sum.ad, brands), ss = ok && vinsKnownIn(sum.sess, brands);
  out.s = ok ? c[1] : null; out.u = ok ? c[0] : null; out.o = null;
  const [f, t] = (span && span.asked) || [span && span.from, span && span.to], own = f && t ? plrDays(f, t) : 0;
  out.why.o = sd === undefined ? VINS_NO_ORDERS : 'Sales Dashboard\'s days have not loaded yet.';
  if (sd && own > 0) {
    const n = span.scaleTo || own, k = n / own, x = vinsSdSum(sd, brands, f, t);
    if (x.days >= own * brands.length) { out.src = 'sd'; out.s = x.s * k; out.u = x.u * k; out.o = x.o * k; out.days = out.days || n; }
    else out.why.o = 'Sales Dashboard has not every day of ' + vinsDates(f, t) + '.';
  }
  out.sp = ad ? c[4] : null; out.ao = ad ? c[5] : null; out.as = ad ? c[6] : null; out.ss = ss ? c[7] : null;
  out.org = ad && out.s != null ? out.s - out.as : null;
  out.acos = vinsRatio(out.sp, out.as); out.tacos = vinsRatio(out.sp, out.s); out.orgSh = vinsRatio(out.org, out.s);
  out.aov = vinsRatio(out.s, out.o); out.cvr = ss ? vinsRatio(c[0], c[7]) : null;
  out.why.s = ok ? '' : (span && span.why) || 'No figures for these days.';
  out.why.ad = ok ? sum.adWhy : out.why.s; out.why.ss = ok ? sum.sessWhy : out.why.s;
  return out;
}
const vinsTotWhy = (t, m) => (m === 'o' || m === 'aov' ? t.why.o : ['ss', 'cvr'].includes(m) ? t.why.ss : ['s', 'u'].includes(m) ? t.why.s : t.sp == null ? t.why.ad : 'No ad sales in these days.');

/* ==================================================================================================================
 * THE STOCK FORECAST, per product with a stock record: units a day from the last 7, 14, 30 or 90 days (blended: the average of 7, 14 and 30;
 * a product out of stock with no sale in 30 days counts at its 90-day pace), the days of cover, the next 30 days' demand and what stock cannot serve.
 * ================================================================================================================== */
const VINS_VELS = [['mix', 'Blended 7/14/30'], ['7', '7 days'], ['14', '14 days'], ['30', '30 days'], ['90', '90 days']];
const VINS_STOCKS = [['out', 'Out of stock', 'Selling, and none in stock'], ['crit', 'Critical', 'Under 15 days of stock'], ['low', 'Low', '15 to 30 days of stock'], ['ok', 'Healthy', '30 to 120 days of stock'],
  ['over', 'Overstock', 'Over 120 days of stock'], ['none', 'No recent sales', 'No sale in the days the pace is taken from']];
const VINS_FC_DAYS = 30;
const vinsStatusOf = (q, rate) => (!(rate > 0) ? 'none' : q <= 0 ? 'out' : q / rate < 15 ? 'crit' : q / rate < 30 ? 'low' : q / rate > 120 ? 'over' : 'ok');
/** The last 7, 14, 30 and 90 days per product → { 7: { ok, n, by, from, to, why }, … } */
function vinsPaces(D, X) {
  const x = vinsX(D, X), out = {};
  [7, 14, 30, 90].forEach(n => {
    const span = plrRange(D, x, vinsAdd(x.yest, 1 - n), x.yest, n === 90 ? { snap: true, scaleTo: 90 } : {});
    out[n] = { ok: span.ok, n, from: span.from, to: span.to, why: span.why, by: span.ok ? vinsSumOf(D, x, span).by : new Map() };
  });
  return out;
}
function vinsForecast(D, X, mask, vel) {
  const P = vinsPaces(D, X), rows = [], want = vel === 'mix' ? [7, 14, 30] : [+vel], ok = want.every(n => P[n].ok);
  let unknown = 0;
  if (ok) P[30].by.forEach((c, i) => { if (mask[i] && c[0] > 0 && !D.stock.has(i)) unknown++; });
  if (ok && D.hasStock) D.stock.forEach((s, i) => {
    if (!mask[i]) return;
    const at = n => (P[n].ok ? P[n].by.get(i) || null : null), u = n => (P[n].ok ? (at(n) ? at(n)[0] : 0) : null), q = Math.max(0, s.q);
    let rate = want.reduce((a, n) => a + u(n) / n, 0) / want.length, old = false;
    if (rate === 0 && q === 0 && u(90) > 0) { rate = u(90) / 90; old = true; }
    const from = [30, 90, 14, 7].map(at).find(c => c && c[0] > 0), price = from ? from[1] / from[0] : null;
    const need = rate * VINS_FC_DAYS, sell = Math.min(q, need), lost = need - sell;
    rows.push({ i, key: i, it: D.items[i], n: 1, q, l7: u(7), l14: u(14), l30: u(30), l90: u(90), rate, old, cover: vinsCover(q, rate), need, lost, proj: price == null ? 0 : sell * price, lostS: price == null ? 0 : lost * price,
      st: vinsStatusOf(q, rate) });
  });
  return { ok, why: ok ? (D.hasStock ? '' : 'The saved stock was not read.') : (P[want.find(n => !P[n].ok)] || {}).why, P, rows, unknown, tot: vinsFcSum(rows), vel };
}
/** The forecast's rows added up → { q, rate, need, lost, proj, lostS, l7…, n, short (rows that run short), cover, st: { out: n, … } } */
function vinsFcSum(rows) {
  const t = { n: rows.length, q: 0, rate: 0, need: 0, lost: 0, proj: 0, lostS: 0, l7: 0, l14: 0, l30: 0, l90: 0, short: 0, st: Object.fromEntries(VINS_STOCKS.map(x => [x[0], 0])) };
  rows.forEach(r => {
    ['q', 'rate', 'need', 'lost', 'proj', 'lostS', 'l7', 'l14', 'l30'].forEach(k => { t[k] += r[k] || 0; });
    t.l90 = t.l90 == null || r.l90 == null ? null : t.l90 + r.l90;
    t.short += r.lost > 0.5 ? 1 : 0;
    t.st[r.st]++;
  });
  t.cover = vinsCover(t.q, t.rate);
  return t;
}
/** …per group (a colour, a size, a parent): each group's own sum, the biggest lost sales first. */
function vinsFcGroup(rows, keyFn) {
  const map = new Map();
  rows.forEach(r => { const k = keyFn(r.it); if (k == null) return; const g = map.get(k); if (g) g.push(r); else map.set(k, [r]); });
  return [...map].map(([key, list]) => { const t = vinsFcSum(list); return Object.assign(t, { key, out: t.st.out, st: vinsStatusOf(t.q, t.rate), sts: t.st }); }).sort((a, b) => b.lostS - a.lostS || b.need - a.need);
}

/* ==================================================================================================================
 * THE ONE SENTENCE of a section: the biggest mover, how much, against what, and why (from the same figures, never a guess).
 * ================================================================================================================== */
/** Why a group moved: sizes out of stock · its ad spend cut or raised · the one product that makes most of the move. At most two. */
function vinsReason(D, ctx, fc, pred, down, names) {
  const out = [], own = [], sizes = new Set();
  let nOut = 0, sum = 0, sp = 0, spP = 0;
  D.items.forEach((it, i) => {
    if (!ctx.mask[i] || !pred(it)) return;
    const a = ctx.now.by.get(i), b = ctx.was ? ctx.was.by.get(i) : null, d = (a ? a[1] : 0) - (b ? b[1] : 0);
    if (a) sp += a[4]; if (b) spP += b[4];
    if (d) { own.push([d, i]); sum += d; }
  });
  if (fc && down) fc.rows.forEach(r => { if (r.st === 'out' && pred(r.it) && ctx.mask[r.i]) { nOut++; sizes.add(r.it.size); } });
  if (nOut) out.push(sizes.size === 1 && !sizes.has('Unknown') ? 'the ' + [...sizes][0] + ' is out of stock' : sizes.size > 1 ? sizes.size + ' sizes out of stock' : nOut + ' product' + (nOut === 1 ? '' : 's') + ' out of stock');
  own.sort((a, b) => (down ? a[0] - b[0] : b[0] - a[0]));
  if (own.length > 1 && sum && (sum < 0) === down && own[0][0] / sum >= 0.5) out.push('most of it is the ' + (names || (i => vinsName(D.items[i])))(own[0][1]));
  const ad = ctx.adOk && ctx.adPOk && spP >= 50 ? sp / spP - 1 : null;
  if (ad != null && (down ? ad <= -0.3 : ad >= 0.3)) out.push('its ad spend is ' + (down ? 'down ' : 'up ') + vinsPc(Math.abs(ad)));
  return out.slice(0, 2);
}
const vinsBasisTxt = w => (w.none || !w.cmpOk ? '' : w.rate ? 'daily rate' : 'total');
/** The basis every table and chart names: "vs Nov'26 · daily rate"; no comparison: '' */
const vinsBasis = w => (w.cmpOk ? 'vs ' + w.prevShort + ' · ' + vinsBasisTxt(w) : w.none ? 'no comparison' : 'no comparison: ' + (w.why || '').replace(/\.$/, ''));
/** rows: vinsTab's; o: { word: 'colour', m, dim, fc } → { key, dir, text } */
function vinsSay(D, ctx, rows, o) {
  const w = ctx.w, m = o.m || 's', name = k => vinsKeyName(D, o.dim, k), met = vinsMetName(m).toLowerCase(), real = rows.filter(r => r.key != null && r.key !== 'Unknown');
  const T = rows.reduce((a, r) => a + r.s, 0), able = real.filter(r => vinsOk(r.d) && Math.abs(r.d) > 1e-9 && (!VINS_IS_RATIO(m) || r.s >= T * 0.01));
  if (m === 'o') return { key: null, text: VINS_NO_ORDERS };
  const top = real[0];
  if (!top || (!(top.v > 0) && !able.length)) return { key: null, text: 'Nothing to show for this choice in ' + w.short + '.' };
  if (!able.length) return { key: top.key, dir: 0, text: VINS_IS_RATIO(m) ? name(top.key) + ' sells most, with ' + vinsMetName(m) + ' at ' + vinsMetTxt(m, top.v) + '.'
    : name(top.key) + ' is the biggest ' + o.word + ': ' + vinsPc(top.share) + ' of ' + met + (w.none ? ' (no comparison chosen)' : ctx.was ? ', and nothing moved' : '') + '.' };
  const x = able.reduce((a, r) => (Math.abs(r.d) > Math.abs(a.d) ? r : a)), down = x.d < 0;
  const why = m === 's' || m === 'u' || m === 'org' ? vinsReason(D, ctx, o.fc, it => VINS_KEYS[o.dim](it) === x.key, down) : [];
  const by = vinsOk(x.ch) ? (down ? 'down ' : 'up ') + vinsPc(Math.abs(x.ch)) : 'new: ' + vinsMetTxt(m, x.v) + ' against nothing';
  return { key: x.key, dir: down ? -1 : 1, text: name(x.key) + ' is ' + by + ' vs ' + w.prevShort + ' on ' + vinsBasisTxt(w) + (m === 's' ? '' : ' (' + (VINS_IS_RATIO(m) ? vinsMetName(m) : met) + ')')
    + ' — the biggest ' + (down ? 'drop' : 'rise') + (VINS_IS_RATIO(m) ? '' : ' (' + vinsDiff(m, x.d) + ')') + (why.length ? '; ' + why.join('; ') : '') + '.' };
}
/** The stock's sentence: what is out, what it costs in 30 days, and where most of it is. */
function vinsSayStock(D, fc, names) {
  const t = fc.tot;
  if (!fc.rows.length) return fc.why || 'No stock record for this choice.';
  if (t.lost < 0.5) return 'No product runs short in the next 30 days at this pace.';
  const cats = vinsFcGroup(fc.rows, it => it.cat), c = cats[0], top = fc.rows.slice().sort((a, b) => b.lostS - a.lostS)[0];
  return vinsCount(t.st.out) + ' product' + (t.st.out === 1 ? ' is' : 's are') + ' out of stock; ' + vinsUsd(t.lostS) + ' of sales are at risk in the next 30 days'
    + (cats.length > 1 && c.lostS > 0 ? ', most in ' + c.key + ' (' + vinsUsd(c.lostS) + ')' : '') + '. First to restock: ' + (names || (i => vinsName(D.items[i])))(top.i) + '.';
}
