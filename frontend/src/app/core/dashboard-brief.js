/* ================= CORE · DASHBOARD BRIEF: the figures of Home → Dashboard, "Briefing + Pulse" (19 Dec 2026) =================
 * Screens: none of its own. core/dashboard.js loads the data and draws the page; THIS file only turns figures that Sellora already
 * holds into the page's words and numbers. No network, no screen, no saving — so tests/dashboard-test.js runs every function here
 * on stand-in data.
 * Every number comes from another screen's own sums, never typed in:
 *   sales      the Sales Dashboard's (DASH_CALC.sales in dashboard.js: ensureSales / sdSum, its month projection = complete days +
 *              the last 7 complete days' rate)
 *   ads        PPC & Organic's latest week (DASH_CALC.ads: spend, TACoS, the week before)
 *   inventory  Variation Insights' own model (sales/variation-calc.js vinsBuild: available units per product, the last 30 complete
 *              days' units, days of stock; its restock rule VINS_CFG) + the reserved units of the same stock read (stock:get's rsv)
 *   colours    Sales Analysis' insights (sales/sales-analysis-insights.js saiModel on the colour view, % share): Rising / Falling in pts
 *   listings   the listing cache every Listing screen reads (listing/listing-match.js LM: listings and products per brand, its refresh)
 * A figure that is not there is null, never 0: the page shows "—" with the reason.
 * Main functions: brfCompact, brfRsvBy, brfProducts, brfInv, brfColour, brfPoints, brfUrgent, brfHeadline, brfRing, brfCards. */

const BRF_NUM = new Intl.NumberFormat('en-US');
const BRF_MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// The five points' modules: their tag and the screen a click opens.
const BRF_TAG = { inv: 'Inventory', ads: 'Advertising', sales: 'Sales', list: 'Listing' };
// How urgent a point is: the story names the most urgent one ("The one thing to watch …"); a tie goes to the first point.
const BRF_SEV = { crit: 3, warn: 2, ok: 1, info: 1 };
// The rules a point is judged by (Variation Insights' restock numbers are read from VINS_CFG when it is loaded).
const BRF_CFG = { minL30: 30, coverDays: 30, critDays: 7, tacosUpPts: 2, fallPts: 2, listOldMs: 24 * 3600000 };
const brfE = s => String(s == null ? '' : s).replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
const brfInt = v => BRF_NUM.format(Math.round(Number(v) || 0));
const brfMoney = v => '$' + BRF_NUM.format(Math.round(Number(v) || 0));
const brfBrand = b => (b === 'SP' ? 'Ridhi' : b);
// "$560k", "$56.3k", "$8,450", "$1.21M"
function brfCompact(v) {
  const a = Math.abs(Number(v) || 0), s = v < 0 ? '−' : '';
  const trim = x => x.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
  if (a >= 1e6) return s + '$' + trim((a / 1e6).toFixed(2)) + 'M';
  if (a >= 1e5) return s + '$' + Math.round(a / 1e3) + 'k';
  if (a >= 1e4) return s + '$' + trim((a / 1e3).toFixed(1)) + 'k';
  return s + '$' + BRF_NUM.format(Math.round(a));
}
// A change in words: whole per cent from 10 %, one decimal under it; "+" or "−".
const brfPct = p => (p >= 0 ? '+' : '−') + (Math.abs(p) >= 10 ? Math.round(Math.abs(p)) : Math.abs(p).toFixed(1)) + '%';
// Points of share (Sales Analysis' % metric holds fractions: 0.021 = 2.1 pts).
const brfPts = d => (d >= 0 ? '+' : '−') + Math.abs(d * 100).toFixed(1) + ' pts';
// Units a day as Variation Insights says them ("12", "3.5").
const brfPerDay = l30 => { const d = l30 / 30; return d >= 10 ? String(Math.round(d)) : String(+d.toFixed(1)); };

/* ================= INVENTORY ================= */
/** The reserved units per product, from the same stock read: rsv = { b: { sku: [fcTransfer, 0] } | null } (stock:get; a SKU not
 *  listed holds none; null = the read has no reserved column). Each SKU joins its product exactly as vinsBuild does: the catalogue's
 *  ASIN, else "SKU:<sku>". → { b: { ASIN: units } | null }. */
function brfRsvBy(cat, rsv, brands) {
  const out = {};
  (brands || []).forEach(b => {
    const r = rsv && rsv[b];
    if (!r || typeof r !== 'object') { out[b] = null; return; }
    const m = {};
    Object.entries(r).forEach(([sku, v]) => {
      const c = ((cat || {})[b] || {})[sku];
      const a = String((c && c.asin) || '').trim().toUpperCase() || 'SKU:' + sku;
      m[a] = (m[a] || 0) + (Number(Array.isArray(v) ? v[0] : v) || 0);
    });
    out[b] = m;
  });
  return out;
}
/** Variation Insights' products with known stock, for the brands on view: { name, b, asin, q (available), rsv (null = unknown),
 *  l30 (the last 30 complete days' units, null = unknown), cover (days of stock) }. D = vinsBuild(...). */
function brfProducts(D, rsvBy, brands) {
  if (!D || !D.stock || !D.items) return [];
  const two = (brands || []).length > 1;
  const nameOf = it => (typeof vinsName === 'function' ? vinsName(it) : it.asin) + (two ? ' (' + brfBrand(it.b) + ')' : '');
  const out = [];
  D.stock.forEach((s, i) => {
    const it = D.items[i];
    if (!it || !brands.includes(it.b)) return;
    const rb = rsvBy && rsvBy[it.b];
    out.push({ name: nameOf(it), b: it.b, asin: it.asin, q: s.q, rsv: rb ? rb[it.asin] || 0 : null, l30: s.l30, cover: s.cover });
  });
  return out;
}
/** Variation Insights' restock rule: a product selling at least minL30 in the last 30 days is judged; "low" = under coverDays of
 *  stock at that pace. → { top: the judged product with the fewest days of stock (null: none judged), nLow, judged, n }. */
function brfInv(products, cfg) {
  const c = Object.assign({}, BRF_CFG, cfg || {});
  const judged = (products || []).filter(p => p.l30 != null && p.l30 >= c.minL30 && isFinite(p.cover) && p.cover != null);
  judged.sort((a, b) => a.cover - b.cover || b.l30 - a.l30);
  return { top: judged[0] || null, nLow: judged.filter(p => p.cover < c.coverDays).length, judged: judged.length, n: (products || []).length };
}

/* ================= COLOURS (Sales Analysis) ================= */
/** The fastest-growing and fastest-falling colour, from Sales Analysis' own model per brand (saiModel, colour view, % share).
 *  models = [{ b, m }]. Both brands on view: the biggest move of either, with its brand. → { rise, fall, vs, months } or null. */
function brfColour(models, two) {
  const list = (models || []).filter(x => x && x.m && x.m.cmp);
  if (!list.length) return null;
  const tag = (x, b) => Object.assign({}, x, { b, label: (x.label || x.name) + (two ? ' (' + brfBrand(b) + ')' : '') });
  let rise = null, fall = null;
  list.forEach(({ b, m }) => {
    const r = (m.rise || [])[0], f = (m.fall || [])[0];
    if (r && (!rise || r.d > rise.d)) rise = tag(r, b);
    if (f && (!fall || f.d < fall.d)) fall = tag(f, b);
  });
  const ly = list.every(x => x.m.cmp === 'ly');
  return { rise, fall, vs: ly ? 'vs the same months last year' : 'vs the 3 months before', month: list[0].m.month || '' };
}

/* ================= THE FIVE POINTS ================= */
// One figure in a point: bold, its exact text.
const brfB = t => `<b>${brfE(t)}</b>`;
// "—" with its reason on hover (and for a screen reader).
const brfNa = why => `<span class="dash-na" title="${brfE(why)}" aria-label="not available: ${brfE(why)}">—</span>`;
// The "—" with its reason in words beside it (say: the words, when they are shorter than the tip): a phone has no mouse to read the tip with.
const brfNaSay = (why, say) => `<span class="dash-na" title="${brfE(why)}" aria-hidden="true">—</span> <span class="dash-na-why">${brfE(say || why)}</span>`;
/** The five points, in order. x = { inv, ads, sa, lc } — each { state: 'ok' | 'loading' | 'none', v, why, old } as dashboard.js
 *  hands them over — plus brands (on view) and now (ms). → [{ n, mod, tag, src, state, sev, html, watch, why, old }]. */
function brfPoints(x) {
  const brands = x.brands || ['SP', 'CPC'];
  const out = [];
  const add = (src, mod, fill) => {
    const d = x[src] || { state: 'loading' };
    const p = { n: out.length + 1, mod, tag: BRF_TAG[mod], src, state: d.state, sev: 'info', html: '', watch: '', why: d.why || '', old: !!d.old };
    if (d.state === 'ok') {
      try { Object.assign(p, fill(d.v)); } catch (e) { p.state = 'none'; p.why = 'could not be worked out'; }
    }
    if (p.state === 'none' && !p.html) p.html = brfNaSay(p.why || 'not available', d.say);
    out.push(p);
  };
  // 1 · the top seller with the fewest days of stock
  add('inv', 'inv', v => {
    const t = v.top;
    if (!t) return { html: `No product sells ${brfInt(v.minL30 || BRF_CFG.minL30)} or more a month${v.only ? ' (' + brfE(v.only) + ')' : ''}, so none is judged for stock yet.`, sev: 'ok' };
    const days = Math.round(t.cover);
    const rsv = t.rsv == null ? ` (reserved: ${brfNa('this stock read has no reserved column')})` : ` (${brfInt(t.rsv)} reserved)`;
    const sev = t.cover < BRF_CFG.critDays ? 'crit' : t.cover < (v.coverDays || BRF_CFG.coverDays) ? 'warn' : 'ok';
    // nothing available: "is out of stock", never "about 0 days of stock left"
    if (!(t.q > 0)) return { sev: 'crit', html: `${brfB(t.name)} is ${brfB('out of stock')}${rsv}, sells ${brfB(brfPerDay(t.l30))} a day.`, watch: `${t.name} is out of stock` };
    // some left, under a day's sales: "less than a day", never "about 0 days"
    if (days < 1) return { sev, html: `${brfB(t.name)} has ${brfB(brfInt(t.q))} available${rsv}, sells ${brfB(brfPerDay(t.l30))} a day — ${brfB('less than a day')} of stock.`,
      watch: `${t.name} has less than a day of stock left (${brfInt(t.q)} available)` };
    return { sev, html: `${brfB(t.name)} has ${brfB(brfInt(t.q))} available${rsv}, sells ${brfB(brfPerDay(t.l30))} a day — about ${brfB(brfInt(days))} day${days === 1 ? '' : 's'} of stock.`,
      watch: `${t.name} has only about ${brfInt(days)} day${days === 1 ? '' : 's'} of stock left (${brfInt(t.q)} available)` };
  });
  // 2 · how many top sellers are under 30 days of stock
  add('inv', 'inv', v => {
    const c = v.coverDays || BRF_CFG.coverDays, m = v.minL30 || BRF_CFG.minL30;
    if (!v.nLow) return { sev: 'ok', html: `No product selling ${brfInt(m)}+ a month is under ${c} days of stock${v.judged ? ` (${brfInt(v.judged)} checked)` : ''}.` };
    return { sev: 'warn', html: `${brfB(brfInt(v.nLow))} product${v.nLow === 1 ? '' : 's'} selling ${brfInt(m)}+ a month ${v.nLow === 1 ? 'is' : 'are'} under ${c} days of stock.`,
      watch: `${brfInt(v.nLow)} product${v.nLow === 1 ? ' is' : 's are'} under ${c} days of stock` };
  });
  // 3 · ad spend this week, TACoS and its change vs last week. Early in the week, while this week has no complete day yet (v.wk
  //     'last', DASH_CALC.ads), the last complete week instead: "Last week: $51,622 · TACoS 12%, ▼ 1 pt vs the week before."
  add('ads', 'ads', v => {
    const L = v.last || {};
    const early = v.wk === 'last';
    const vs = early ? 'the week before' : 'last week';
    const run = L.done ? '' : ` (${v.days}/7 days so far)`;
    const lastWk = !early && v.prevSpend != null ? `; last week ${brfMoney(v.prevSpend)}` : '';
    let tac = ' · TACoS ' + (v.tacos == null ? brfNa(early ? 'no sales recorded last week' : 'no sales recorded this week yet') : brfB(v.tacos + '%'));
    let sev = 'ok', watch = '';
    if (v.tacos != null && v.prevTacos != null) {
      const d = v.tacos - v.prevTacos;
      tac += d === 0 ? `, the same as ${vs}` : `, <span class="${d < 0 ? 'is-up' : 'is-dn'}">${d < 0 ? '▼' : '▲'} ${Math.abs(d)} pt${Math.abs(d) === 1 ? '' : 's'}</span> vs ${vs}`;
      if (d >= BRF_CFG.tacosUpPts) { sev = 'warn'; watch = `TACoS rose ${d} pts to ${v.tacos}% ${early ? 'last week' : 'this week'}`; }
    }
    const only = v.only ? ' ' + brfE(v.only) + '.' : '';
    if (early) return { sev, watch, html: `Last week: ${brfB(brfMoney(L.spend))}${tac}. <span class="dash-pt-sub">(ad spend; this week has no complete day yet)</span>${only}` };
    return { sev, watch, html: `Ad spend this week ${brfB(brfMoney(L.spend))}${run}${lastWk}${tac}.${only}` };
  });
  // 4 · the fastest-growing and fastest-falling colour (Sales Analysis, in points of share)
  add('sa', 'sales', v => {
    if (!v.rise && !v.fall) return { sev: 'ok', html: `No colour moved by enough to call (Sales Analysis, ${brfE(v.vs)}).` };
    const part = (x, word) => (x ? `${word} ${brfB(x.label)} <span class="${x.d >= 0 ? 'is-up' : 'is-dn'}">${brfE(brfPts(x.d))}</span>` : '');
    const fall = v.fall;
    const sev = fall && fall.d * 100 <= -BRF_CFG.fallPts ? 'warn' : 'info';
    return { sev, html: [part(v.rise, 'Fastest-growing colour:'), part(v.fall, 'fastest-falling:')].filter(Boolean).join('; ')
      + ` <span class="dash-pt-sub">(share of units, the last 3 complete months ${brfE(v.vs)})</span>.`,
      watch: sev === 'warn' ? `${fall.label} is falling (${brfPts(fall.d)} of units ${v.vs})` : '' };
  });
  // 5 · listings per brand and the refresh
  add('lc', 'list', v => {
    const per = brands.filter(b => v.per && v.per[b]);
    if (!per.length) return { state: 'none', why: v.why || 'the listing cache holds no listings yet' };
    const parts = per.map(b => { const p = v.per[b]; return `${brfE(brfBrand(b))} ${brfB(brfInt(p.skus))} listing${p.skus === 1 ? '' : 's'}${p.asins ? ` (${brfInt(p.asins)} product${p.asins === 1 ? '' : 's'})` : ''}`; });
    const at = Math.min(...per.map(b => v.per[b].upd || 0));
    const old = !at || (x.now || Date.now()) - at > BRF_CFG.listOldMs;
    const when = at ? (typeof lmClock === 'function' ? lmClock(at) : new Date(at).toISOString().slice(0, 16).replace('T', ' ')) : '';
    return { sev: old ? 'warn' : 'ok', html: parts.join(' · ') + (when ? ` · last refreshed <span class="${old ? 'is-old' : ''}">${brfE(when)}</span>` : ' · last refresh not known') + '.',
      watch: old ? `the listing data is older than a day${when ? ' (last refreshed ' + when + ')' : ''}` : '' };
  });
  return out;
}
/** The most urgent point (crit before warn, then the first): its watch words, or null when nothing needs attention. */
function brfUrgent(points) {
  let best = null;
  (points || []).forEach(p => { if (p.state === 'ok' && p.watch && BRF_SEV[p.sev] >= 2 && (!best || BRF_SEV[p.sev] > BRF_SEV[best.sev])) best = p; });
  return best;
}

/* ================= THE HEADLINE AND THE STORY ================= */
/** s = the Sales Dashboard's figures of the view (DASH_CALC.sales); points = brfPoints(...). → { tone: up | level | down | neutral,
 *  head, story } — written from the numbers only. null without sales figures. */
function brfHeadline(s, points) {
  if (!s) return null;
  const so = brfCompact(s.mtd), month = s.month || BRF_MONTH[Number(String(s.today || '').slice(5, 7)) - 1] || 'This month';
  let tone = 'neutral', head;
  const pct = s.ml ? (s.mc - s.ml) / s.ml * 100 : null;
  if (!s.doneDays) head = `${month} has just begun: ${so} so far today.`;
  else if (pct == null) head = `${month} so far: ${so}.`;
  else if (pct >= 2) { tone = 'up'; head = `${month} is going well: ${so} so far, ${brfPct(pct)} vs last year.`; }
  else if (pct > -2) { tone = 'level'; head = `${month} is level with last year: ${so} so far (${brfPct(pct)}).`; }
  else { tone = 'down'; head = `${month} is behind last year: ${so} so far, ${brfPct(pct)} vs last year.`; }
  const bits = [];
  if (s.rate7 > 0 && s.proj > 0) bits.push(`On track for about ${brfCompact(s.proj)} by the end of ${month}${tone === 'down' ? ', unless the pace picks up' : ''}.`);
  else bits.push('No month projection yet: no sales in the last 7 complete days.');
  if (s.doneDays && pct == null) bits.push('No last-year figures to compare with yet.');
  const u = brfUrgent(points);
  const loading = (points || []).some(p => p.state === 'loading');
  if (u) bits.push(`The one thing to watch: ${u.watch}.`);
  else if (points && points.length && !loading) bits.push('Nothing needs you urgently today.');
  return { tone, head, story: bits.join(' '), urgent: u ? u.n : 0 };
}

/* ================= THE RING AND THE THREE SMALL CARDS ================= */
/** Month sales ÷ the month projection. → { pct (whole %, may pass 100), fill (0–1, capped), mtd, proj, chg (vs last year, %, or
 *  null), tone } or { none: why }. */
function brfRing(s) {
  if (!s) return null;
  if (!(s.proj > 0)) return { none: 'no month projection yet: no sales in the last 7 complete days' };
  const r = s.mtd / s.proj;
  const chg = s.ml ? (s.mc - s.ml) / s.ml * 100 : null;
  return { pct: Math.round(r * 100), fill: Math.max(0, Math.min(1, r)), mtd: s.mtd, proj: s.proj, chg, tone: chg == null ? 'neutral' : chg <= -2 ? 'down' : 'up' };
}
/** Yesterday (vs the same weekday last year), Year to date (vs last year, complete days), TACoS (vs last week: down is good).
 *  s = sales figures or null, a = the ads figures or null. Each card: { v, chg, good } with chg null when there is no baseline. */
function brfCards(s, a) {
  const pc = (now, was) => (was ? (now - was) / was * 100 : null);
  return {
    yest: s ? { v: s.yest, chg: pc(s.yest, s.yestLy), day: s.yestLyDay } : null,
    ytd: s ? { v: s.ytd, chg: pc(s.yc, s.yl) } : null,
    tacos: a && !a.empty ? { v: a.tacos, chg: a.tacos != null && a.prevTacos != null ? a.tacos - a.prevTacos : null, good: 'down', wk: a.wk === 'last' ? 'last' : 'this' } : null,
  };
}
