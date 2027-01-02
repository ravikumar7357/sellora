/* ================= DASHBOARD › OVERVIEW: the sums (2 Jan 2027) =================
 * No page, no network: sales/hov.js draws what these work out from the backend's one answer (GET ?route=hov:months,
 * backend/src/modules/sales/overview.ts). Tests: tests/sellora-hov-test.js.
 *
 * THE ANSWER A (one brand): parents [{ k, t, f (first sale, yyyy-MM), n, g ('mwc'), gone, solo }];
 *   m[ym] = [[parent index, sales, units, orders, children that sold, ad spend | null, ad sales | null]] for every month;
 *   kids[ym] = [[parent index, asin, title, sales, units, orders, ad spend | null, ad sales | null, first sale]] for the month
 *   chosen and the one before; ads[ym] = the ad report types uploaded; orders[ym] = the brand's orders, each once;
 *   amz[ym] = [sales, units, days, last day] from Amazon's Business Reports; from = the first month held; cur, day = the
 *   month and the day the figures run to.
 *
 * NEW AND OLD (Vishesh, 2 Jan 2027): a product's launch month is the month of its FIRST SALE; a parent's is its earliest
 * child's. NEW = launched in the 6 months that end with the month on view (that month and the five before it); everything
 * else is OLD. The orders start in `from`, so a first sale in that month means "then or earlier": always old. The listings
 * the catalog no longer has ("not in the catalog") are old.
 * A KEPT LIST INSTEAD (2 Jan 2027): when the answer carries `launch` = { new: [parent ASINs], groups: { name: [parent ASINs] } }, the list decides:
 * the listed parents are NEW, each named group ("Pillow Inserts") is a group of its own with its own card, everything else is OLD. The first sale
 * is still shown as a date, and no longer decides.
 * A FIGURE THAT IS NOT THERE IS null, never 0: a month with no uploaded ad report has no ad spend, ACoS or TACoS.
 * THE CHANGE against the month before is at the SAME DAILY PACE: each month's figure divided by its days (the days so far,
 * for the month still running), so a month that is half over is not read as a fall. */

const HOV_NEW_MONTHS = 6;
const HOV_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const hovYmOk = s => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(s == null ? '' : s));
// A yyyy-MM moved by n months.
function hovYmAdd(ym, n) {
  const t = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + n;
  return String(Math.floor(t / 12)).padStart(4, '0') + '-' + String((t % 12) + 1).padStart(2, '0');
}
// "2026-12" → "Dec '26"
const hovYmName = ym => (hovYmOk(ym) ? HOV_MON[Number(ym.slice(5, 7)) - 1] + ' \'' + ym.slice(2, 4) : '');
const hovDaysIn = ym => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
// The days a month's figures cover: all of them, or for the month still running the days to `day` (yyyy-MM-dd), that day included.
function hovDays(ym, cur, day) {
  if (ym !== cur) return hovDaysIn(ym);
  const d = String(day || '').slice(0, 7) === ym ? Number(String(day).slice(8, 10)) : 0;
  return d >= 1 ? Math.min(d, hovDaysIn(ym)) : hovDaysIn(ym);
}
const hovNum = v => (typeof v === 'number' && isFinite(v) ? v : null);
const hovR2 = n => Math.round(n * 100) / 100;
// Is a launch month inside the 6 months that end with `month`?
function hovIsNew(first, month, from) {
  if (!hovYmOk(first) || !hovYmOk(month)) return false;
  if (from && first <= from) return false;
  return first > hovYmAdd(month, -HOV_NEW_MONTHS) && first <= month;
}
// The kept list of the answer, ready to look up: { neu: Set, grp: Map(parent → group name), names: [group names] }, or null when there is none.
function hovLaunchOf(A) {
  const L = A && A.launch;
  if (!L || typeof L !== 'object') return null;
  const grp = new Map(), names = [];
  Object.keys(L.groups || {}).forEach(n => { const l = (L.groups[n] || []).filter(a => !grp.has(a)); if (!l.length) return; names.push(n); l.forEach(a => grp.set(a, n)); });
  const neu = new Set((L.new || []).filter(a => !grp.has(a)));
  return neu.size || names.length ? { neu, grp, names } : null;
}
// Which of the page's groups a parent is in: '' (every parent of the brand), 'cpc' (CPC without My Whimsical Corner), 'mwc'.
const hovInGroup = (p, grp) => (grp === 'mwc' ? p.g === 'mwc' : grp === 'cpc' ? p.g !== 'mwc' : true);
// ACoS = ad spend ÷ ad sales; TACoS = ad spend ÷ all sales. null when a part is missing or the divisor is 0.
const hovRatio = (a, b) => (hovNum(a) == null || hovNum(b) == null || b <= 0 ? null : (a / b) * 100);
// One set of figures: [sales, units, orders, ad spend | null, ad sales | null]; add b into a (a null ad figure stays null only while nothing was added).
function hovAdd(a, r) {
  a.s += r[1] || 0; a.u += r[2] || 0; a.o += r[3] || 0; a.kids += r[4] || 0;
  if (r[5] != null) a.sp = (a.sp || 0) + r[5];
  if (r[6] != null) a.as = (a.as || 0) + r[6];
  return a;
}
const hovZero = () => ({ s: 0, u: 0, o: 0, kids: 0, sp: null, as: null });
// The figures as the page shows them: rounded, with the two ratios.
function hovDone(a) {
  const o = { s: hovR2(a.s), u: a.u, o: a.o, kids: a.kids, sp: a.sp == null ? null : hovR2(a.sp), as: a.as == null ? null : hovR2(a.as) };
  o.acos = hovRatio(o.sp, o.as); o.tacos = hovRatio(o.sp, o.s);
  return o;
}
/* The change of one figure against the month before, at the same daily pace: { pct, diff } — diff is this month's figure
 * less what the month before would have made in as many days. null when a side is missing; pct null when there was nothing before. */
function hovPace(now, was, daysNow, daysWas) {
  if (hovNum(now) == null || hovNum(was) == null || !(daysNow > 0) || !(daysWas > 0)) return null;
  const same = (was / daysWas) * daysNow;
  return { pct: same > 0 ? ((now - same) / same) * 100 : null, diff: hovR2(now - same) };
}
// Two ratios (ACoS, TACoS) compared: points.
const hovPts = (now, was) => (hovNum(now) == null || hovNum(was) == null ? null : now - was);

/* Everything the page draws for one month and one group.
 * o: { month, grp ('' | 'cpc' | 'mwc') }. Answers { month, prev, days, daysPrev, partial, adNow, adPrev (does the month have an
 * ad report), rows (one per parent with a sale or an ad in the month or the one before), total, cards: { new, old } each
 * { parents, kids (listings in the catalog), selling, now, was, share }, bars: the last 12 months' sales a day for new and
 * old, check: our total against Amazon's for the whole brand }. */
function hovView(A, o) {
  const month = o.month, prev = hovYmAdd(month, -1), grp = o.grp || '';
  const P = (A && A.parents) || [], M = (A && A.m) || {}, from = (A && A.from) || '';
  const days = hovDays(month, A && A.cur, A && A.day), daysPrev = hovDaysIn(prev);
  const adNow = !!((A && A.ads) || {})[month], adPrev = !!((A && A.ads) || {})[prev];
  const L = hovLaunchOf(A);
  // each parent's launch group: 'neu', 'old', or 'g:' + the name of a kept group
  const kind = P.map(p => (p.gone ? 'old' : L ? (L.grp.has(p.k) ? 'g:' + L.grp.get(p.k) : L.neu.has(p.k) ? 'neu' : 'old') : hovIsNew(p.f, month, from) ? 'neu' : 'old'));
  const inG = P.map(p => hovInGroup(p, grp)), isNew = kind.map(k => k === 'neu');
  const sum = ym => { const by = new Map(); (M[ym] || []).forEach(r => { if (inG[r[0]]) by.set(r[0], r); }); return by; };
  const now = sum(month), was = sum(prev);
  const rows = [];
  P.forEach((p, i) => {
    if (!inG[i] || (!now.has(i) && !was.has(i))) return;
    const a = hovDone(now.has(i) ? hovAdd(hovZero(), now.get(i)) : Object.assign(hovZero(), adNow ? { sp: 0, as: 0 } : {}));
    const b = was.has(i) ? hovDone(hovAdd(hovZero(), was.get(i))) : null;
    rows.push({ i, k: p.k, t: p.t || '', f: p.f || '', n: p.n || 0, isNew: isNew[i], lg: kind[i].slice(0, 2) === 'g:' ? kind[i].slice(2) : '', gone: !!p.gone, solo: !!p.solo, mwc: p.g === 'mwc', now: a, was: b,
      pace: hovPace(a.s, b ? b.s : 0, days, daysPrev) });
  });
  const part = (ym, pick) => { const t = hovZero(); let any = false; (M[ym] || []).forEach(r => { if (inG[r[0]] && pick(r[0])) { hovAdd(t, r); any = true; } });
    if (!any && ((A && A.ads) || {})[ym]) { t.sp = 0; t.as = 0; } return hovDone(t); };
  const all = () => true, total = part(month, all), totalWas = part(prev, all);
  const card = pick => {
    const a = part(month, pick), b = part(prev, pick);
    let parents = 0, kids = 0, selling = 0;
    P.forEach((p, i) => { if (inG[i] && pick(i) && !p.gone) { parents++; kids += p.n || 0; if (now.has(i) && now.get(i)[1] > 0) selling++; } });
    return { parents, kids, selling, sellingKids: a.kids, now: a, was: b, share: total.s > 0 ? (a.s / total.s) * 100 : null,
      pace: hovPace(a.s, b.s, days, daysPrev) };
  };
  // the last 12 months, sales a day, for the two groups as they are in the month on view
  const bars = [];
  for (let n = 11; n >= 0; n--) {
    const ym = hovYmAdd(month, -n);
    if (from && ym < from) continue;
    const d = hovDays(ym, A && A.cur, A && A.day), a = part(ym, i => isNew[i]), b = part(ym, i => kind[i] === 'old'), x = {};
    (L ? L.names : []).forEach(n => { x[n] = hovR2(part(ym, i => kind[i] === 'g:' + n).s / d); });
    bars.push({ ym, neu: hovR2(a.s / d), old: hovR2(b.s / d), x });
  }
  // our whole brand against Amazon's own month (only when Amazon's days cover the month as far as ours do)
  let check = null;
  const z = ((A && A.amz) || {})[month];
  if (z && z[2] >= days) {
    const ours = hovR2((M[month] || []).reduce((s, r) => s + (r[1] || 0), 0));
    check = { ours, amazon: z[0], pct: z[0] > 0 ? ((ours - z[0]) / z[0]) * 100 : null, days: z[2] };
  }
  return { month, prev, days, daysPrev, partial: !!A && month === A.cur, adNow, adPrev, rows, total, totalWas,
    totalPace: hovPace(total.s, totalWas.s, days, daysPrev), cards: { neu: card(i => isNew[i]), old: card(i => kind[i] === 'old') }, byList: !!L,
    extra: (L ? L.names : []).map(n => Object.assign({ name: n }, card(i => kind[i] === 'g:' + n))).filter(c => c.parents || c.now.s || c.was.s), bars, check,
    orders: ((A && A.orders) || {})[month] == null || grp ? null : A.orders[month] };
}
// A parent's children in the month on view (with the month before beside each), best seller first. With a kept list the
// children carry their parent's mark (asNew: true | false); without one, each child's own first sale decides.
function hovKids(A, month, i, asNew) {
  const K = (A && A.kids) || {}, prev = hovYmAdd(month, -1), from = (A && A.from) || '';
  const was = new Map(); (K[prev] || []).forEach(k => { if (k[0] === i) was.set(k[1], k); });
  const out = [], seen = new Set();
  const row = (k, b) => ({ a: k[1], t: k[2] || (b && b[2]) || '', f: k[8] || '', isNew: asNew == null ? hovIsNew(k[8], month, from) : !!asNew,
    now: hovDone(hovAdd(hovZero(), [0, k[3], k[4], k[5], 0, k[6], k[7]])), was: b ? hovDone(hovAdd(hovZero(), [0, b[3], b[4], b[5], 0, b[6], b[7]])) : null });
  (K[month] || []).forEach(k => { if (k[0] === i) { seen.add(k[1]); out.push(row(k, was.get(k[1]))); } });
  was.forEach((b, a) => { if (!seen.has(a)) out.push(row([i, a, b[2], 0, 0, 0, ((A && A.ads) || {})[month] ? 0 : null, ((A && A.ads) || {})[month] ? 0 : null, b[8]], b)); });
  return out.sort((x, y) => y.now.s - x.now.s || (x.a < y.a ? -1 : 1));
}
// The table's sort: by a figure of the month on view, blanks last whichever way.
function hovSort(rows, k, d) {
  const val = r => (k === 't' ? r.t.toLowerCase() : k === 'f' ? r.f : k === 'pace' ? (r.pace && r.pace.pct) : r.now[k]);
  return rows.slice().sort((a, b) => {
    const x = val(a), y = val(b), ex = x == null || x === '', ey = y == null || y === '';
    if (ex || ey) return ex === ey ? 0 : ex ? 1 : -1;
    return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y))) * d || (a.k < b.k ? -1 : 1);
  });
}
