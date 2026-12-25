/* ================= SALES · PARENT PERFORMANCE — WEEK BY WEEK, THE SUMMARY STRIP, DEALS, CHANGE EFFECTS: THE MATHS (21 Dec 2026, Vansh) =================
 * No screen and no network: Variation Insights' model (vinsBuild → D) and this page's sums (sales/plr-calc.js) in, plain figures out.
 * The screen is sales/plr-wbw.js; the change log's panel is sales/plr-chlog.js. Tests: tests/plr-wbw-test.js.
 *
 *   wbwCube(D, g, brands, parentOf, health)   every parent and size × every period of one grain (week / month / quarter), the nine
 *                                             figures [u, s, im, c, sp, ao, as, ss, pv] in one Float64Array: built ONCE, then every
 *                                             metric, number of periods, threshold and comparison is read from it (no new request)
 *   wbwPeriods(D, g, key, n)                  the n periods shown, oldest first, ending at key (the latest complete one by default)
 *   wbwRow(cube, ref, P, metric, o)           one row's cells: value, colour against the comparison, the reason when "—"; and its Avg
 *   wbwTotalRef(cube, fams)                   the TOTAL of some parents (those the filters left), as one row for wbwRow / wbwEventCell
 *   wbwVal(metric, acc)                       one metric from summed figures (a period, an average, an event, a whole brand)
 *   wbwColour(v, base, t, cost)               '' | 'up' | 'dn': green / red at ±t %, reversed for a cost (Ad spend, ACoS, TACoS, CPC)
 *   wbwEvents(P, list)                        the sale events inside the periods shown, each after its period
 *   wbwStrip / wbwWowRows                     the account summary (latest period vs the comparison) and the WOW table (one row a period)
 *   wbwDealsOf(plan, hda, parent, asins, from, to)   the Deal Calendar's deals touching the dates (read only)
 *   plrChEffect(change, o)                    a change's 7 (or 14) days before vs after: sales, sessions, CVR; "waiting (n days left)"
 * A figure a source does not hold is null, with its reason (wbwWhy): never 0 as if real. */

/* The metrics of the switch above the grid. cost: up is bad (red). fam: which data it needs (ad · sess). kidOnly: size rows only. */
const WBW_METRICS = [
  { k: 's', t: 'Sales $', f: 'money' },
  { k: 'u', t: 'Units', f: 'int' },
  { k: 'sp', t: 'Ad spend $', f: 'money', cost: 1, fam: 'ad' },
  { k: 'ss', t: 'Sessions', f: 'int', fam: 'sess' },
  { k: 'cvr', t: 'CVR %', f: 'pct', fam: 'sess' },
  { k: 'tacos', t: 'TACoS %', f: 'pct', cost: 1, fam: 'ad' },
  { k: 'acos', t: 'ACoS %', f: 'pct', cost: 1, fam: 'ad' },
  { k: 'op', t: 'Organic vs Paid', f: 'op', cost: 1, fam: 'ad' },
  { k: 'as', t: 'Ad sales $', f: 'money', fam: 'ad' },
  { k: 'os', t: 'Organic sales $', f: 'money', fam: 'ad' },
  { k: 'spShare', t: 'Share of total ad spend %', f: 'pct', fam: 'ad' },
  { k: 'spPar', t: 'Share of parent\'s ad spend %', f: 'pct', fam: 'ad', kidOnly: 1 },
];
const WBW_NS = [6, 12, 24, 52];                 // periods shown
const WBW_TS = [5, 10, 15, 20];                 // the colour threshold, %
const WBW_DEF = { m: 's', n: 12, t: 10 };
const WBW_GRAINS = ['week', 'month', 'quarter'];
const wbwMetric = k => WBW_METRICS.find(x => x.k === k) || WBW_METRICS[0];

/* ---------- the cube: built once per data version, grain and brand choice ---------- */
function wbwCube(D, g, brands, parentOf, health) {
  const G = D && D.grans && D.grans[g];
  if (!G) return null;
  const NF = PLR_NF, P = G.keys.length, nI = D.items.length, f = G.f, br = (brands || D.brands).filter(b => D.brands.includes(b));
  const iv = new Float64Array(nI * P * NF), has = new Uint8Array(nI);
  const cols = VINS_MET.map(k => f[k]);
  for (let r = 0; r < f.n; r++) {
    const i = f.i[r], o = (i * P + f.p[r]) * NF;
    for (let k = 0; k < NF; k++) iv[o + k] += cols[k][r];
    has[i] = 1;
  }
  const of = typeof parentOf === 'function' ? parentOf : (b, a) => a;
  const fam = new Map();
  const famOf = (b, parent) => { const key = b + '|' + parent; let x = fam.get(key); if (!x) { x = { key, brand: b, parent, kids: new Map() }; fam.set(key, x); } return x; };
  D.items.forEach(it => {
    if (!br.includes(it.b) || !has[it.i]) return;
    famOf(it.b, it.noAsin ? it.asin : of(it.b, it.asin) || it.asin).kids.set(it.asin, { item: it.i, asin: it.asin, sku: it.sku, color: it.color, size: it.size, cat: it.cat });
  });
  // a listed size with no figure still counts in "N sizes" (Listing Health knows it), as the table
  br.forEach(b => ((health || {})[b] || []).forEach(h => {
    const a = String(h.asin || '').trim().toUpperCase();
    if (!a) return;
    const x = fam.get(b + '|' + (String(h.parent || '').trim().toUpperCase() || a));
    if (x && !x.kids.has(a)) {
      const i = plrIdx(D).get(b + '|' + a);
      x.kids.set(a, i !== undefined ? { item: i, asin: a, sku: D.items[i].sku, color: D.items[i].color, size: D.items[i].size, cat: D.items[i].cat } : { item: -1, asin: a, sku: h.sku || '', color: '', size: '', cat: '' });
    }
  }));
  const fams = [...fam.values()].map((x, j) => {
    const kids = [...x.kids.values()];
    const cats = {}; kids.forEach(k => { if (k.cat) cats[k.cat] = (cats[k.cat] || 0) + 1; });
    return { j, key: x.key, brand: x.brand, parent: x.parent, kids, cat: Object.keys(cats).sort((a, b) => cats[b] - cats[a])[0] || '' };
  });
  const fv = new Float64Array(fams.length * P * NF);
  fams.forEach(x => x.kids.forEach(k => {
    if (k.item < 0) return;
    const a = k.item * P * NF, o = x.j * P * NF;
    for (let q = 0; q < P * NF; q++) fv[o + q] += iv[a + q];
  }));
  // the brand choice's totals per period, and each brand's own (the strip and the WOW table)
  const bv = {};
  br.forEach(b => { bv[b] = new Float64Array(P * NF); });
  D.items.forEach(it => {
    if (!bv[it.b] || !has[it.i]) return;
    const a = it.i * P * NF, into = bv[it.b];
    for (let q = 0; q < P * NF; q++) into[q] += iv[a + q];
  });
  const T = new Float64Array(P);
  for (let p = 0; p < P; p++) T[p] = br.reduce((t, b) => t + bv[b][p * NF + 4], 0);
  return { D, g, G, P, NF, brands: br, iv, fv, bv, T, fams, pos: new Map(G.keys.map((k, p) => [k, p])) };
}
// One row's nine figures at period p (a view, not a copy): ref = { fam: j }, { item: i } or wbwTotalRef's { tot }
function wbwVec(cube, ref, p) {
  if (p < 0 || (ref.item != null && ref.item < 0)) return null;
  if (ref.tot) return ref.tot.v.subarray(p * cube.NF, (p + 1) * cube.NF);
  const NF = cube.NF, o = ((ref.fam != null ? ref.fam : ref.item) * cube.P + p) * NF;
  return (ref.fam != null ? cube.fv : cube.iv).subarray(o, o + NF);
}
/** The TOTAL of some parents: their figures added up period by period. Its ad figures and sessions are known only where every brand among
 *  them holds them (never a sum with a part missing). */
function wbwTotalRef(cube, fams) {
  const n = cube.P * cube.NF, v = new Float64Array(n);
  fams.forEach(x => { const o = x.j * n; for (let q = 0; q < n; q++) v[q] += cube.fv[o + q]; });
  return { tot: { v, brands: [...new Set(fams.map(x => x.brand))], items: fams.flatMap(x => x.kids.map(c => c.item).filter(i => i >= 0)) } };
}
// The brands a row's figures come from, and whether it is a size (only a size has a share of its parent's ad spend)
const wbwRefBrands = (cube, ref) => (ref.tot ? ref.tot.brands : [cube.fams[ref.fam != null ? ref.fam : ref.famJ].brand]);
const wbwIsKid = ref => ref.item != null;
const wbwAdOk = (cube, b, p) => !!(p >= 0 && cube.G.adBy[b] && cube.G.adBy[b][p]);
const wbwSsOk = (cube, b, p) => !!(p >= 0 && cube.G.sessBy[b] && cube.G.sessBy[b][p]);
// Is the brand choice's ad spend known at p (every brand)?
const wbwTOk = (cube, p) => cube.brands.every(b => wbwAdOk(cube, b, p));

/* ---------- adding figures up: a period, an average, an event, a whole brand ---------- */
const wbwAcc = () => ({ all: new Float64Array(PLR_NF), ad: new Float64Array(PLR_NF), ss: new Float64Array(PLR_NF), n: { all: 0, ad: 0, ss: 0 }, T: 0, par: 0, tOk: true });
function wbwAdd(a, v, ad, ss, T, par) {
  if (!v) return a;
  for (let k = 0; k < PLR_NF; k++) a.all[k] += v[k];
  a.n.all++;
  if (ad) { for (let k = 0; k < PLR_NF; k++) a.ad[k] += v[k]; a.n.ad++; if (T == null) a.tOk = false; else a.T += T; a.par += par || 0; }
  if (ss) { for (let k = 0; k < PLR_NF; k++) a.ss[k] += v[k]; a.n.ss++; }
  return a;
}
/** One metric from summed figures: a sum is the average per period summed (n = 1 for a single period); a ratio is worked out from
 *  the sums of the periods that hold both figures. null = not known. */
function wbwVal(k, a) {
  if (!a) return null;
  const A = a.all, d = a.ad, s = a.ss, n = a.n;
  switch (k) {
    case 's': return n.all ? A[1] / n.all : null;
    case 'u': return n.all ? A[0] / n.all : null;
    case 'sp': return n.ad ? d[4] / n.ad : null;
    case 'as': return n.ad ? d[6] / n.ad : null;
    case 'os': return n.ad ? (d[1] - d[6]) / n.ad : null;
    case 'ss': return n.ss ? s[7] / n.ss : null;
    case 'c': return n.ad ? d[3] / n.ad : null;
    case 'ao': return n.ad ? d[5] / n.ad : null;
    case 'cvr': return n.ss && s[7] > 0 ? s[0] / s[7] : null;
    case 'tacos': return n.ad && d[1] > 0 ? d[4] / d[1] : null;
    case 'acos': return n.ad && d[6] > 0 ? d[4] / d[6] : null;
    case 'op': return n.ad && d[1] > 0 ? Math.min(1, Math.max(0, d[6] / d[1])) : null;     // the ads' share; organic = 1 − it
    case 'spShare': return n.ad && a.tOk && a.T > 0 ? d[4] / a.T : null;
    case 'spPar': return n.ad && a.par > 0 ? d[4] / a.par : null;
    case 'cpc': return n.ad && d[3] > 0 ? d[4] / d[3] : null;
    default: return null;
  }
}
/** Green / red against the comparison: a change of at least t % (of the comparison's value); a cost is the other way round. */
function wbwColour(v, base, t, cost) {
  if (!plrOk(v) || !plrOk(base) || base === 0) return '';
  const ch = (v - base) / Math.abs(base), lim = (t > 0 ? t : WBW_DEF.t) / 100;
  if (ch >= lim - 1e-12) return cost ? 'dn' : 'up';
  if (ch <= -lim + 1e-12) return cost ? 'up' : 'dn';
  return '';
}

/* ---------- the periods shown ---------- */
/** n periods of grain g ending at key (the latest complete one when key is ''), oldest first: { ok, keys, pos, spans, labels, why }.
 *  A period older than the figures Sellora keeps is still shown (its column is "—", saying why). */
function wbwPeriods(D, g, key, n) {
  const G = D && D.grans && D.grans[g];
  if (!G) return { ok: false, why: g === 'week' ? 'No weekly figures came back.' : 'Reading the monthly orders…', loading: g !== 'week' };
  const done = plrKeys(D, g);
  if (!done.length) return { ok: false, why: 'No complete ' + g + ' yet.' };
  const end = key && done.some(x => x.key === key) ? key : done[0].key, N = WBW_NS.includes(+n) ? +n : WBW_DEF.n;
  const keys = [];
  for (let j = N - 1; j >= 0; j--) keys.push(vinsShift(g, end, -j));
  const pos = new Map(G.keys.map((k, p) => [k, p]));
  return { ok: true, g, end, n: N, keys, pos: keys.map(k => (pos.has(k) ? pos.get(k) : -1)), spans: keys.map(k => vinsSpan(g, k)), labels: keys.map(k => vinsShort(g, k)), long: keys.map(k => vinsLabel(g, k, true)) };
}
/** The comparison's periods for one shown period: prev (the one before) · yoy (a year back: months and quarters) · avg6 (the 6 weeks
 *  before, PL_EXCLUDE weeks skipped: weeks only) · none. → { keys, avg } or { why } or null (none). */
function wbwBaseKeys(g, key, cmp) {
  if (cmp === 'none') return null;
  if (cmp === 'prev') return { keys: [vinsShift(g, key, -1)], avg: false };
  if (cmp === 'yoy') return g === 'week' ? { why: 'Sellora keeps 26 weeks of weekly figures, so a week a year ago has none.' } : { keys: [vinsShift(g, key, g === 'month' ? -12 : -4)], avg: false };
  if (cmp === 'avg6') {
    if (g !== 'week') return { why: 'The 6-week average is a weekly baseline: pick Week to compare with it.' };
    const keys = [];
    for (let w = vinsAdd(key, -7), guard = 0; keys.length < PLR_M.avgWeeks && guard < 30; w = vinsAdd(w, -7), guard++) if (!plExcludedWeekSafe(w)) keys.push(w);
    return { keys, avg: true };
  }
  return null;
}

/* ---------- why a cell is "—" ---------- */
function wbwWhy(k, o) {
  const m = wbwMetric(k), g = o.g;
  if (o.kidOnly) return 'Shown on the size rows: each size\'s share of its parent\'s ad spend.';
  if (o.missing) return g === 'week' ? 'Sellora keeps 26 weeks of weekly figures: this week is older.' : 'No monthly orders for this ' + g + ' (older than the orders Sellora reads, or still loading).';
  if (m.fam === 'ad' && !o.ad) return o.wait ? 'Amazon is still building the monthly ad report (usually 2–5 minutes).' : g === 'week' ? 'Weekly ad figures are kept for about 13 weeks only.' : 'Amazon keeps about 95 days of ad reports: no ad figures for this ' + g + '.';
  if (m.fam === 'sess' && !o.ss) return g === 'week' ? 'Sessions are kept for 26 weeks only.' : 'A ' + g + ' needs sessions for every one of its weeks (Sellora keeps 26 weeks).';
  if (k === 'cvr') return 'No sessions in this period.';
  if (k === 'acos') return 'No ad sales in this period.';
  if (k === 'tacos' || k === 'op') return 'No sales in this period.';
  if (k === 'spShare') return 'No ad spend for the brand choice in this period' + (o.tOk === false ? ' (a brand has no ad figures).' : '.');
  if (k === 'spPar') return 'The parent spent nothing on ads in this period.';
  return 'No figure.';
}

/* ---------- one row: its cells, its Avg, its colours ---------- */
/** ref: { fam: j } (a parent), { item: i, famJ: j } (a size) or wbwTotalRef (the TOTAL). P: wbwPeriods. o: { cmp, t, adWait(b, key) }.
 *  → { cells: [{ v, cls, why, base }], avg: { v, why } } */
function wbwRow(cube, ref, P, k, o) {
  const opt = o || {}, m = wbwMetric(k), bs = wbwRefBrands(cube, ref);
  const kidOnly = m.kidOnly && !wbwIsKid(ref);
  const parVec = p => (wbwIsKid(ref) ? wbwVec(cube, { fam: ref.famJ }, p) : wbwVec(cube, ref, p));
  const adOk = p => bs.every(b => wbwAdOk(cube, b, p)), ssOk = p => bs.every(b => wbwSsOk(cube, b, p));
  const accOf = keys => {
    const a = wbwAcc();
    keys.forEach(key => {
      const p = cube.pos.has(key) ? cube.pos.get(key) : -1, v = wbwVec(cube, ref, p);
      if (!v) return;
      const pv = parVec(p);
      wbwAdd(a, v, adOk(p), ssOk(p), wbwTOk(cube, p) ? cube.T[p] : null, pv ? pv[4] : 0);
    });
    return a;
  };
  const wait = key => !!(opt.adWait && bs.some(b => opt.adWait(b, key)));
  const cells = P.keys.map((key, j) => {
    const p = P.pos[j], ad = adOk(p), ss = ssOk(p);
    if (kidOnly) return { v: null, cls: '', why: wbwWhy(k, { g: cube.g, kidOnly: true }) };
    const a = accOf([key]), v = wbwVal(k, a);
    const cell = { v, cls: '', why: '' };
    if (v == null) { cell.why = wbwWhy(k, { g: cube.g, missing: p < 0, ad, ss, wait: wait(key), tOk: a.tOk }); return cell; }
    const bk = wbwBaseKeys(cube.g, key, opt.cmp || 'prev');
    if (bk && bk.keys) {
      const base = wbwVal(k, accOf(bk.keys));
      cell.base = base;
      cell.cls = wbwColour(v, base, opt.t, m.cost);
    }
    return cell;
  });
  // the Avg of the periods shown: sums averaged per period that holds them, ratios from the sums
  const all = accOf(P.keys), av = kidOnly ? null : wbwVal(k, all);
  return { cells, avg: { v: av, why: av == null ? (kidOnly ? wbwWhy(k, { g: cube.g, kidOnly: true }) : 'No period shown holds this figure.') : '' } };
}

/* ---------- sale events inside the periods shown ---------- */
/** The events (SALE_EVENTS) that start inside the periods shown: [{ ev, label, after: j (the period it follows), from, to }]. */
function wbwEvents(P, list) {
  if (!P || !P.ok) return [];
  const lo = P.spans[0][0], hi = P.spans[P.spans.length - 1][1];
  return (list || (typeof SALE_EVENTS !== 'undefined' ? SALE_EVENTS : [])).filter(e => e.from >= lo && e.from <= hi).map(e => {
    const j = P.spans.findIndex(s => e.from >= s[0] && e.from <= s[1]);
    return { ev: e, label: e.short + ' ' + wbwDayRange(e.from, e.to), after: j, from: e.from, to: e.to };
  }).filter(x => x.after >= 0).sort((a, b) => a.from < b.from ? -1 : 1);
}
// "6–7 Oct", "27 Nov–1 Dec"
function wbwDayRange(from, to) {
  const m = d => VINS_MON[+d.slice(5, 7) - 1], dd = d => +d.slice(8);
  return from.slice(0, 7) === to.slice(0, 7) ? (from === to ? dd(from) + ' ' + m(from) : dd(from) + '–' + dd(to) + ' ' + m(from)) : dd(from) + ' ' + m(from) + '–' + dd(to) + ' ' + m(to);
}
/** An event's figures per item (plrSum on its days: the daily caches inside their 45 days) → { ok, sum, T, why }. */
function wbwEventSum(D, X, cube, e) {
  const span = plrSpan(D, X, 'custom', '', e.from, e.to);
  if (!span.ok) return { ok: false, why: span.why };
  if (span.src !== 'day') return { ok: false, why: 'An event\'s own days need the per-day figures, which Sellora keeps for the last 45 days.' };
  const sum = plrSum(D, X, span);
  let T = 0;
  sum.by.forEach((c, i) => { if (cube.brands.includes(D.items[i].b)) T += c[4]; });
  return { ok: true, sum, T, tOk: cube.brands.every(b => sum.ad[b]), adWhy: sum.adWhy, sessWhy: 'Amazon gives sessions per week, not per day: an event\'s days have none.' };
}
/** One row's figure over an event's days → { v, why }. */
function wbwEventCell(cube, ref, k, es) {
  const m = wbwMetric(k), kid = wbwIsKid(ref), bs = wbwRefBrands(cube, ref);
  if (!es.ok) return { v: null, why: es.why };
  if (m.kidOnly && !kid) return { v: null, why: wbwWhy(k, { g: cube.g, kidOnly: true }) };
  const famItems = j => cube.fams[j].kids.map(x => x.item).filter(i => i >= 0);
  const items = ref.tot ? ref.tot.items : kid ? [ref.item] : famItems(ref.fam);
  const v = new Float64Array(PLR_NF);
  let par = 0;
  items.forEach(i => { const c = es.sum.by.get(i); if (c) for (let q = 0; q < PLR_NF; q++) v[q] += c[q]; });
  if (kid) famItems(ref.famJ).forEach(i => { const c = es.sum.by.get(i); if (c) par += c[4]; });
  const ad = bs.every(b => es.sum.ad[b]), a = wbwAdd(wbwAcc(), v, ad, false, es.tOk ? es.T : null, par);
  const val = wbwVal(k, a);
  return { v: val, why: val != null ? '' : m.fam === 'ad' && !ad ? es.adWhy || 'No ad figures for these days.' : m.fam === 'sess' ? es.sessWhy : wbwWhy(k, { g: 'day', ad, ss: false, tOk: es.tOk }) };
}

/* ---------- the account summary and the WOW table ---------- */
/* The strip's figures, in the sheet's "WOW Summary" order. cost: up is red. sd: from Sales Dashboard's days (orders). */
const WBW_STRIP = [
  ['ss', 'Sessions', 'int'], ['c', 'Clicks', 'int'], ['sp', 'Ad spend', 'money', 1], ['ao', 'Ad orders', 'int'], ['as', 'Ad sales', 'money'],
  ['cpc', 'CPC', 'money2', 1], ['cvr', 'CVR', 'pct'], ['acos', 'ACoS', 'pct', 1], ['roas', 'ROAS', 'x'], ['cpo', 'Cost per ad order', 'money2', 1],
  ['aovAds', 'AOV ads', 'money2'], ['orders', 'Total orders', 'int'], ['s', 'Total sales', 'money'], ['tacos', 'TACoS', 'pct', 1], ['aov', 'AOV', 'money2'],
  ['orgOrders', 'Organic orders', 'int'], ['orgSales', 'Organic sales', 'money'],
];
/** The orders and sales Sales Dashboard holds for the brands over from..to (its account days: [sales, units, orders]) →
 *  { orders, sales, n (periods counted) } or { why }. */
function wbwSdSum(sd, brands, from, to) {
  if (!sd) return { why: 'Sales Dashboard\'s days are not loaded (orders come from there).' };
  let orders = 0, sales = 0, first = '';
  for (const b of brands) {
    const days = sd[b] || {};
    Object.keys(days).forEach(d => { if (!first || d < first) first = d; });
    for (let d = from; d <= to; d = vinsAdd(d, 1)) { const v = days[d]; if (v) { sales += +v[0] || 0; orders += +v[2] || 0; } }
  }
  if (!first || first > from) return { why: 'Sales Dashboard holds orders from ' + (first || 'no day') + ' only.' };
  return { orders, sales };
}
/** The strip's values from one period's sums (acc: wbwAcc over the brand choice) and Sales Dashboard's orders. */
function wbwStripVals(a, sd) {
  const v = k => wbwVal(k, a), sp = v('sp'), as = v('as'), ao = v('ao'), s = v('s');
  const orders = sd && sd.orders != null ? sd.orders : null, sdSales = sd && sd.sales != null ? sd.sales : null;
  return {
    ss: v('ss'), c: v('c'), sp, ao, as, cpc: v('cpc'), cvr: v('cvr'), acos: v('acos'), roas: plrDiv(as, sp), cpo: plrDiv(sp, ao), aovAds: plrDiv(as, ao),
    orders, s, tacos: v('tacos'), aov: plrDiv(sdSales, orders), orgOrders: orders != null && ao != null ? orders - ao : null, orgSales: s != null && as != null ? s - as : null,
  };
}
/** The brand choice's sums over a list of grid periods (keys of the cube's grain), averaged per period. */
function wbwBrandAcc(cube, keys) {
  const a = wbwAcc();
  keys.forEach(key => {
    const p = cube.pos.has(key) ? cube.pos.get(key) : -1;
    if (p < 0) return;
    const v = new Float64Array(PLR_NF);
    cube.brands.forEach(b => { for (let q = 0; q < PLR_NF; q++) v[q] += cube.bv[b][p * PLR_NF + q]; });
    wbwAdd(a, v, wbwTOk(cube, p), cube.brands.every(b => wbwSsOk(cube, b, p)), cube.T[p], 0);
  });
  return a;
}
/** The WOW table: one row per period shown (newest LAST), an Avg row FIRST; Growth % of ad sales, total sales and organic sales
 *  against the row before. sd: vinsSdOf(brands) or null. */
function wbwWowRows(cube, P, sd) {
  const rows = P.keys.map((key, j) => {
    const a = wbwBrandAcc(cube, [key]), [from, to] = P.spans[j];
    const sdr = a.n.all ? wbwSdSum(sd, cube.brands, from, to) : { why: 'no figures' };
    return { key, label: P.long[j], missing: !a.n.all, v: wbwStripVals(a, sdr.why ? null : sdr), sdWhy: sdr.why || '' };
  });
  rows.forEach((r, j) => {
    const prev = rows[j - 1], g = k => (prev && plrOk(r.v[k]) && plrOk(prev.v[k]) && prev.v[k] !== 0 ? (r.v[k] - prev.v[k]) / Math.abs(prev.v[k]) : null);
    r.growth = { as: g('as'), s: g('s'), orgSales: g('orgSales') };
  });
  const real = rows.filter(r => !r.missing), avg = {};
  WBW_STRIP.forEach(([k]) => { const xs = real.map(r => r.v[k]).filter(plrOk); avg[k] = xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : null; });
  const gAvg = k => { const xs = real.map(r => r.growth[k]).filter(plrOk); return xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : null; };
  return { avg: { label: 'Avg (' + real.length + ' ' + cube.g + (real.length === 1 ? '' : 's') + ')', v: avg, growth: { as: gAvg('as'), s: gAvg('s'), orgSales: gAvg('orgSales') } }, rows };
}
/** The strip: the latest period (span, from plrModel) against the comparison (cmpSpan) for the brand choice.
 *  now / was: plrSum results; sd: vinsSdOf(brands). → [{ k, t, f, cost, v, base, cls, why }] */
function wbwStrip(D, now, was, span, cmpSpan, brands, sd, t) {
  const accOf = (sum, sp) => {
    const a = wbwAcc();
    if (!sum) return a;
    const v = new Float64Array(PLR_NF);
    sum.by.forEach((c, i) => { if (brands.includes(D.items[i].b)) for (let q = 0; q < PLR_NF; q++) v[q] += c[q]; });
    const ad = brands.every(b => sum.ad[b]), ss = brands.every(b => sum.sess[b]);
    wbwAdd(a, v, ad, ss, v[4], 0);
    if (sp && sp.avg) a.n = { all: 1, ad: ad ? 1 : 0, ss: ss ? 1 : 0 };
    return a;
  };
  const sdNow = span && span.ok ? wbwSdSum(sd, brands, span.from, span.to) : { why: '' };
  let sdWas = cmpSpan && cmpSpan.ok ? (cmpSpan.avg ? null : wbwSdSum(sd, brands, cmpSpan.from, cmpSpan.to)) : null;
  if (cmpSpan && cmpSpan.ok && cmpSpan.avg && cmpSpan.weeks) {
    // the 6-week average's orders: the weeks' own orders, averaged
    const per = cmpSpan.weeks.map(w => wbwSdSum(sd, brands, w, vinsAdd(w, 6)));
    sdWas = per.every(x => !x.why) ? { orders: per.reduce((s, x) => s + x.orders, 0) / per.length, sales: per.reduce((s, x) => s + x.sales, 0) / per.length } : per.find(x => x.why);
  }
  const a = accOf(now, span), b = was ? accOf(was, cmpSpan) : null;
  const vNow = wbwStripVals(a, sdNow.why ? null : sdNow), vWas = b ? wbwStripVals(b, sdWas && !sdWas.why ? sdWas : null) : null;
  return WBW_STRIP.map(([k, label, f, cost]) => {
    const v = vNow[k], base = vWas ? vWas[k] : null;
    let why = '';
    if (v == null) why = ['orders', 'aov', 'orgOrders'].includes(k) ? sdNow.why || 'No orders for this period.' : k === 'ss' || k === 'cvr' ? (now && now.sessWhy) || 'No sessions for this period.' : (now && now.adWhy) || 'No ad figures for this period.';
    return { k, t: label, f, cost: !!cost, v, base, cls: wbwColour(v, base, t, !!cost), ch: plrOk(v) && plrOk(base) && base !== 0 ? (v - base) / Math.abs(base) : null, why };
  });
}

/* ---------- the Deal Calendar's deals (read only) ---------- */
const WBW_DEAL = { LIGHTNING: ['LD', 'Lightning Deal'], 'BEST DEAL': ['BD', 'Best Deal'], DEAL: ['7D', '7-day deal'], COUPON: ['Coupon', 'Coupon'], PED: ['PED', 'Prime Exclusive Discount'], 'PRICE DISC': ['Disc', 'Price discount'] };
/** The deals of a parent (the planner's PARENT|week cells, D_PLAN) and of its sizes (the HDA list, D_HDA) whose days touch from..to:
 *  [{ code, name, v, s, e }] (each type once, its dates and discount). */
function wbwDealsOf(plan, hda, parent, asins, from, to) {
  const out = [], seen = new Set(), add = (t, v, s, e) => {
    const T = String(t || '').trim().toUpperCase(), c = WBW_DEAL[T] || [T ? T.slice(0, 6) : 'Deal', T || 'Deal'];
    if (!s || !e || e < from || s > to) return;
    const k = c[0] + '|' + s + '|' + e;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ code: c[0], name: c[1], v: v == null || v === '' ? null : +v, s, e });
  };
  const P = String(parent || '').toUpperCase();
  Object.entries(plan || {}).forEach(([key, x]) => {
    const bar = key.lastIndexOf('|'), p = key.slice(0, bar).toUpperCase(), w = key.slice(bar + 1);
    if (p !== P || !x || !x.t || !/^\d{4}-\d{2}-\d{2}$/.test(w)) return;
    const s = x.s || w, d = Math.max(1, +x.d || 7);
    add(x.t, x.v, s, vinsAdd(s, d - 1));
  });
  const set = new Set((asins || []).map(a => String(a).toUpperCase()));
  (hda || []).forEach(h => {
    if (!h) return;
    const a = String(h.asin || '').toUpperCase(), hp = String(h.parent || '').toUpperCase();
    if (hp === P || set.has(a)) add(h.t || 'PED', h.v, String(h.s || '').slice(0, 10), String(h.e || h.s || '').slice(0, 10));
  });
  return out.sort((x, y) => (x.s < y.s ? -1 : x.s > y.s ? 1 : 0));
}

/* ---------- a change's effect: the days (or weeks) before against after ---------- */
/** change: { asin, parent_asin, brand, change_date }. o: { D, X, cube (week grain), today, days: 7 | 14, items: [item] }.
 *  Sales: the daily caches (45 days), days before = the n days up to the day before, after = the n days from the day after.
 *  Sessions and CVR: Amazon gives sessions per week, so whole weeks: the n/7 weeks ending before the change's week against the n/7
 *  weeks starting after it. → { sales, sessions, cvr: { before, after, d, why }, waiting: days left (0 = over), note } */
function plrChEffect(change, o) {
  const n = o.days === 14 ? 14 : 7, d = change.change_date, yest = vinsAdd(o.today, -1), X = o.X || {}, b = change.brand;
  const out = { days: n, waiting: 0, sales: null, sessions: null, cvr: null };
  const bFrom = vinsAdd(d, -n), bTo = vinsAdd(d, -1), aFrom = vinsAdd(d, 1), aTo = vinsAdd(d, n);
  if (aTo > yest) out.waiting = Math.round((Date.parse(aTo + 'T00:00:00Z') - Date.parse(yest + 'T00:00:00Z')) / 864e5);
  const fig = (before, after, why) => ({ before, after, d: plrOk(before) && plrOk(after) && before !== 0 ? (after - before) / Math.abs(before) : null, why: why || '' });
  const items = (o.items || []).filter(i => i >= 0), byA = new Set(items.map(i => o.D.items[i].asin));
  // sales per day
  const daily = (X.daily || {})[b];
  const daySum = (from, to) => { let s = 0; byA.forEach(a => { const days = (daily || {})[a] || {}; for (let x = from; x <= to; x = vinsAdd(x, 1)) { const v = days[x]; if (v) s += +v[1] || 0; } }); return s; };
  if (!items.length) out.sales = fig(null, null, 'No figures for this ASIN in the sales caches.');
  else if (!daily || !X.dailyFrom || bFrom < X.dailyFrom) out.sales = fig(null, null, 'Sales per day are kept for the last 45 days: ' + bFrom + ' is older.');
  else out.sales = fig(daySum(bFrom, bTo), out.waiting ? null : daySum(aFrom, aTo), out.waiting ? 'waiting (' + out.waiting + ' day' + (out.waiting === 1 ? '' : 's') + ' left)' : '');
  // sessions and CVR per whole week
  const c = o.cube, wk = n / 7, wkChange = vinsSunday(d);
  const before = [], after = [];
  for (let j = wk; j >= 1; j--) before.push(vinsAdd(wkChange, -7 * j));
  for (let j = 1; j <= wk; j++) after.push(vinsAdd(wkChange, 7 * j));
  out.weeks = { before, after };
  const wAcc = keys => {
    const a = { u: 0, ss: 0, ok: true };
    keys.forEach(w => {
      const p = c && c.pos.has(w) ? c.pos.get(w) : -1;
      if (p < 0 || !wbwSsOk(c, b, p)) { a.ok = false; return; }
      items.forEach(i => { const v = wbwVec(c, { item: i }, p); if (v) { a.u += v[0]; a.ss += v[7]; } });
    });
    return a;
  };
  const afterDone = vinsAdd(after[after.length - 1], 6) <= yest, wb = wAcc(before), wa = afterDone ? wAcc(after) : null;
  const wLeft = afterDone ? 0 : Math.round((Date.parse(vinsAdd(after[after.length - 1], 6) + 'T00:00:00Z') - Date.parse(yest + 'T00:00:00Z')) / 864e5);
  const ssWhy = !items.length ? 'No figures for this ASIN.' : !wb.ok ? 'Sessions are kept per week for 26 weeks: the week before is not held.' : '';
  if (ssWhy) { out.sessions = fig(null, null, ssWhy); out.cvr = fig(null, null, ssWhy); }
  else if (!wa) { const w = 'waiting (' + wLeft + ' day' + (wLeft === 1 ? '' : 's') + ' left: sessions come per whole week)'; out.sessions = fig(wb.ss, null, w); out.cvr = fig(plrDiv(wb.u, wb.ss), null, w); }
  else if (!wa.ok) { out.sessions = fig(wb.ss, null, 'No sessions for the week after yet.'); out.cvr = fig(plrDiv(wb.u, wb.ss), null, 'No sessions for the week after yet.'); }
  else { out.sessions = fig(wb.ss, wa.ss); out.cvr = fig(plrDiv(wb.u, wb.ss), plrDiv(wa.u, wa.ss)); }
  out.note = 'Sales: ' + bFrom + ' to ' + bTo + ' against ' + aFrom + ' to ' + aTo + '. Sessions and CVR: whole weeks (Sun–Sat) ' + vinsLabel('week', before[0], true) + (wk > 1 ? ' to ' + vinsLabel('week', before[before.length - 1], true) : '')
    + ' against ' + vinsLabel('week', after[0], true) + (wk > 1 ? ' to ' + vinsLabel('week', after[after.length - 1], true) : '') + ' (Amazon gives sessions per week).';
  return out;
}
/** The items a change is about: every size of a parent, or the one size. fams: the cube's families of the brand. */
function plrChItems(D, cube, change) {
  const b = change.brand, a = String(change.asin || '').toUpperCase();
  const fam = cube && cube.fams.find(x => x.brand === b && x.parent === a);
  if (fam) return fam.kids.map(k => k.item).filter(i => i >= 0);
  const i = plrIdx(D).get(b + '|' + a);
  return i === undefined ? [] : [i];
}
