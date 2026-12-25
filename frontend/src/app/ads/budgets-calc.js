/* ================= ADS · BUDGETS: THE MATHS (no page, no store, no Amazon call) =================
 * Advertising › Budgets (ads/budgets.js) and the Overview's Out of budget card draw what this file works out;
 * tests/sellora-budgets-test.js runs it on its own.
 *
 * THE MONTH (budMonth). Ad spend of every ad type, day by day, from the Overview's own store, over the finished days of this
 * month (Amazon's day, US Pacific) that have ad figures: 1st to the last such day.
 *   Expected at month end = spent so far + (the average of the last 7 finished days × the days left, today included).
 * THE PLAN (budPlanOf). One document per brand: { v: 1, months: { '2026-12': { plan, by, at } } }. A month nobody typed a plan for
 * goes on with the last one typed before it (from: that month), and the page says so.
 * OUT OF BUDGET (budCamps, since 26 Dec 2026). A running campaign that used 90% (PLX.BUDGET_USE) or more of THAT DAY'S OWN budget on both
 * of the last two days. (Before: the last 7 days' average against today's budget, so a budget cut yesterday made last week's spend look
 * many times too high.) Overview, Budgets, Placement, Today and the nightly list all go by this one answer.
 *   A day's own budget is the one saved that night. The save comes a few hours after the day is over, so a budget changed in those hours
 *     would be taken for the day's: the higher of that night's and the night before's counts (budOwn).
 *   NOT KNOWN (few): a day with spend and no saved budget (the first nights, a missed one, a new campaign). Never called out of budget.
 *   CUT: the budget now is lower than one saved in the last BUD_CUT_DAYS days, or a day in them spent more than Amazon lets this budget
 *     spend (budOver), so it was higher then. Listed apart, whatever it uses: somebody lowered it on purpose.
 *   RAISED (up): the budget now is higher than the last day's own. Off the list at once; judged again after two days with the new one.
 *   ent    Amazon's record of the campaigns (adEntities): name, state and today's daily budget
 *   night  the nightly save (adBudgets, backend/src/modules/ads/timers/budgets.ts): spend and budget per campaign per day.
 *          Used while it is fresh (budNightOn). Without it nothing can be called out of budget
 *   tgt    until then, the last 7 days' target report (tgtRecent), added up per campaign: spend a day, and a cut that shows in it
 * Main functions: budMonth, budPlanOf, budPlanPut, budCamps, budNum, budEnds. */

const BUD_DAYS = 7;                  // the days behind "spend a day"
const BUD_CUT_DAYS = 14;             // a budget lowered in this many days is "just cut": the days Sellora waits after any other change (PLX.COOLDOWN)
// More than a day can cost on this budget: Amazon lets a day go to twice the daily budget, and a last click or two may come on top.
const budOver = (sp, budget) => sp > 2 * budget + 5;
const budShift = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const budYm = day => String(day || '').slice(0, 7);
const budLen = ym => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();       // days in the month
const budYmShift = (ym, n) => { const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const budCents = v => Math.round(v * 100) / 100;

/* ---------- the plan ---------- */
// What was typed: null = blank, NaN = not a figure ("$30,000" and "30k" are 30000).
function budNum(t) {
  const s = String(t == null ? '' : t).replace(/[$,\s]/g, '');
  if (!s) return null;
  const m = /^(\d+(?:\.\d+)?)(k?)$/i.exec(s), n = m ? Number(m[1]) * (m[2] ? 1000 : 1) : NaN;
  return n > 0 && n < 1e8 ? budCents(n) : NaN;
}
// One brand's plan for a month: { plan, from: the month it was typed for, by, at }, or null when none was typed up to then.
function budPlanOf(doc, ym) {
  const M = (doc && doc.months) || {};
  const from = Object.keys(M).filter(k => /^\d{4}-\d{2}$/.test(k) && k <= ym && Number((M[k] || {}).plan) > 0).sort().pop();
  return from ? { plan: Number(M[from].plan), from, by: String(M[from].by || ''), at: Number(M[from].at) || 0 } : null;
}
// The document with one brand's months changed (put = { '2026-12': 30000 or null }); every other month and field stays as it was.
function budPlanPut(doc, put, by, at) {
  const out = Object.assign({}, doc || {}, { v: 1, months: Object.assign({}, (doc && doc.months) || {}), up: at, by });
  Object.entries(put).forEach(([ym, plan]) => { if (plan == null) delete out.months[ym]; else out.months[ym] = { plan, by, at }; });
  return out;
}

/* ---------- the month ---------- */
/* o = { today, adFrom, adTo (the days that have ad figures), brands, spend: (brand, day) → dollars, plans: { SP: doc, CPC: doc } }.
 * → { ym, len, first, last (the last finished day with figures; '' = none this month yet), done (days in), left (days to go, today
 *   included), known (are there figures at all), late (the 1st day with figures when the month's start is missing), spent, day (the
 *   7-day average), expect, plan (every brand's added up, null = none), plans: { brand: budPlanOf }, none: [brands with no plan],
 *   use (spent ÷ plan %), gone (days in ÷ days %), over (expected − plan), per: { brand: { spent, day, expect } }, days: [[day, dollars]] } */
function budMonth(o) {
  const ym = budYm(o.today), len = budLen(ym), first = ym + '-01', yest = budShift(o.today, -1);
  const to = o.adTo && o.adTo < yest ? o.adTo : o.adTo ? yest : '';
  const M = { ym, len, first, last: to >= first ? to : '', known: !!to, late: o.adFrom && o.adFrom > first && to ? o.adFrom : '', per: {}, days: [], plans: {}, none: [] };
  M.done = M.last ? Number(M.last.slice(8)) : 0;
  M.left = len - M.done;
  const sum = (b, a, z) => { let t = 0; for (let d = a; d <= z; d = budShift(d, 1)) t += Number(o.spend(b, d)) || 0; return t; };
  // the last 7 finished days, or as many as there are figures for
  const from7 = to ? [budShift(to, 1 - BUD_DAYS), o.adFrom || ''].sort().pop() : '';
  const n7 = to ? Math.round((Date.parse(to) - Date.parse(from7)) / 864e5) + 1 : 0;
  M.dayFrom = from7;
  M.dayTo = to;
  o.brands.forEach(b => {
    const spent = M.last ? sum(b, first, M.last) : 0, day = n7 > 0 ? sum(b, from7, to) / n7 : 0;
    M.per[b] = { spent: budCents(spent), day: budCents(day), expect: budCents(spent + day * M.left) };
    M.plans[b] = budPlanOf((o.plans || {})[b], ym);
    if (!M.plans[b]) M.none.push(b);
  });
  const add = k => budCents(o.brands.reduce((t, b) => t + M.per[b][k], 0));
  M.spent = add('spent');
  M.day = add('day');
  M.expect = add('expect');
  if (M.last) for (let d = first; d <= M.last; d = budShift(d, 1)) M.days.push([d, budCents(o.brands.reduce((t, b) => t + (Number(o.spend(b, d)) || 0), 0))]);
  const set = o.brands.filter(b => M.plans[b]);
  M.plan = set.length ? budCents(set.reduce((t, b) => t + M.plans[b].plan, 0)) : null;
  // compared only when every brand on screen has a plan: half a plan against the whole spend would say nothing true
  const whole = M.plan != null && !M.none.length;
  M.use = whole && M.known ? M.spent / M.plan * 100 : null;
  M.gone = M.done / len * 100;
  M.over = whole && M.known ? budCents(M.expect - M.plan) : null;
  return M;
}

/* ---------- the campaigns ---------- */
// Is one brand's nightly save fresh enough to be read? It reaches at least two days ago (a day is saved the evening after it).
const budNightOn = (night, b, today) => { const N = night && night.d && night.d[b]; return !!(N && N.cp && N.days && N.days.length && N.to >= budShift(today, -2)); };
// The budget a saved day ran on, or null when it is not known: no save that night, or more spent than that budget allows. c: one campaign's save.
function budOwn(c, i) {
  const at = k => Number((c[4] || [])[k]) || 0, own = Math.max(at(i), at(i - 1));
  return at(i) > 0 && !budOver(Number((c[3] || [])[i]) || 0, own) ? own : null;
}
/* o = { today, brands, use (0.9), ent, night, tgt }. → { rows: [{ key, b, cid, n, budget (now), day (dollars a day, 7 days), out, few, cut
 * (null, or { v: the higher budget and the day it was saved } or { sp: what a day spent }, day), up, two: [[day, spent, own budget or null] ×2]
 * ([] without the nightly save), share (%: of its own budget on the last two days, the lower of the two, so "out" is a share of 90% or more;
 * without the nightly save spend a day ÷ budget now; null = not known), hot (days at 90% or more of the last 7), of (days whose budget is
 * known) }], running, out, cut, few, wait: [brands whose last two days have no saved budgets: none of theirs can be called out of budget],
 * per: { brand: { running, out } }, src: { brand: 'night' | 'tgt' | '' }, from, to (the 7 days), miss: [brands with no figures], trend:
 * [[day, running campaigns that reached 90% that day, the cut ones left out]] (every brand saved, else []) } */
function budCamps(o) {
  const out = { rows: [], running: 0, out: 0, cut: 0, few: 0, wait: [], per: {}, src: {}, from: '', to: '', miss: [], trend: [] };
  const trend = {}, hit = share => share >= o.use * 100 - 1e-9;          // 90% exactly is out of budget
  o.brands.forEach(b => {
    const E = o.ent && o.ent.d && o.ent.d[b] && o.ent.d[b].cp, on = budNightOn(o.night, b, o.today), N = on ? o.night.d[b] : null, T = o.tgt && o.tgt.d && o.tgt.d[b];
    const P = out.per[b] = { running: 0, out: 0 };
    out.src[b] = N ? 'night' : T && T.rows ? 'tgt' : '';
    if (!out.src[b] || !(E || N)) { out.src[b] = ''; out.miss.push(b); return; }
    // --- the 7 days' spend per campaign ---
    const to = N ? N.to : T.to || '', from = N ? budShift(to, 1 - BUD_DAYS) : T.from || '';
    if (to && (!out.to || to < out.to)) { out.to = to; out.from = from; }
    const since = n => (N ? N.days.map((d, i) => (d >= budShift(to, 1 - n) ? i : -1)).filter(i => i >= 0) : []);
    const near = since(BUD_DAYS), back = since(BUD_CUT_DAYS), two = since(2);
    const sp = {};
    if (N) Object.entries(N.cp).forEach(([cid, c]) => { sp[cid] = near.reduce((t, i) => t + (Number((c[3] || [])[i]) || 0), 0); });
    else T.rows.forEach(r => { if (r.cid) sp[r.cid] = (sp[r.cid] || 0) + (Number(r.sp) || 0); });
    if (!N || two.length < 2 || two.some(i => !Object.values(N.cp).some(c => (c[4] || [])[i] > 0))) out.wait.push(b);
    // --- the running campaigns: Amazon's record, else what the nightly save knows of them ---
    const camps = E ? Object.entries(E).map(([cid, c]) => [cid, c[0], c[1], c[2]]) : Object.entries(N.cp).map(([cid, c]) => [cid, c[0], c[1], c[2]]);
    // which of the two knows today's budget? the one read last (both write "2026-12-25 18:04"): the save comes an hour before Amazon's record is read again
    const at = [N, E && o.ent.d[b]].map(p => (/^\d{4}-\d\d-\d\d \d\d:\d\d/.exec((p && p.at) || '') || [''])[0]), late = !!at[1] && at[0] > at[1], last = two[two.length - 1];
    const run = [];
    camps.forEach(([cid, n, state, bud]) => {
      if (!/enabled/i.test(String(state || ''))) return;
      const c = (N && N.cp[cid]) || [], spent = i => Number((c[3] || [])[i]) || 0, saved = i => Number((c[4] || [])[i]) || 0;
      const now = late && saved(last) ? saved(last) : Number(bud), budget = now > 0 ? now : null, day = (sp[cid] || 0) / BUD_DAYS;
      const x = { key: b + ':' + cid, b, cid, n: n || 'Campaign ' + cid, budget, day: budCents(day), share: null, out: false, few: false, cut: null, up: false, two: [], hot: 0, of: 0 };
      if (budget) {
        // --- was the budget cut? the last night it was higher, else the last day that spent more than it allows ---
        const hi = back.filter(i => saved(i) > budget).pop(), over = N ? back.filter(i => budOver(spent(i), budget)).pop() : undefined;
        if (hi !== undefined) x.cut = { v: saved(hi), day: N.days[hi] };
        else if (over !== undefined) x.cut = { sp: spent(over), day: N.days[over] };
        else if (!N && budOver(day, budget)) x.cut = { sp: x.day, day: '' };
        // --- the last two days, each against its own budget: a day with no spend used none of it, whatever it was ---
        const use = N ? two.map(i => (!spent(i) ? 0 : budOwn(c, i) ? spent(i) / budOwn(c, i) * 100 : null)) : [];
        const known = use.filter(v => v != null), full = known.length > 1 && known.every(hit);
        x.two = N ? two.map(i => [N.days[i], spent(i), budOwn(c, i)]) : [];
        x.share = N ? (known.length ? Math.min(...known) : null) : x.cut ? null : day / budget * 100;
        const more = !!budOwn(c, last) && budget > budOwn(c, last);
        x.up = full && more && !x.cut;
        x.few = !x.cut && !more && (N ? known.length < 2 && known.every(hit) : day > 0);
        x.out = full && !more && !x.cut;
      }
      near.forEach(i => { const own = budOwn(c, i); if (own) { x.of++; if (hit(spent(i) / own * 100)) x.hot++; } });
      P.running++;
      if (x.out) P.out++;
      if (x.cut) out.cut++;
      if (x.few) out.few++;
      if (!x.cut && c.length) run.push(c);
      out.rows.push(x);
    });
    out.running += P.running;
    out.out += P.out;
    // --- how many reached 90% on each saved day ---
    if (N) N.days.forEach((d, i) => {
      const own = run.map(c => [Number((c[3] || [])[i]) || 0, budOwn(c, i)]).filter(v => v[1]);
      if (own.length) { const t = trend[d] || (trend[d] = { n: 0, bs: 0 }); t.n += own.filter(v => hit(v[0] / v[1] * 100)).length; t.bs++; }
    });
  });
  out.trend = Object.entries(trend).filter(([, t]) => t.bs === o.brands.length).map(([d, t]) => [d, t.n]).sort((a, z) => (a[0] < z[0] ? -1 : 1));
  return out;
}
/* Names in a small space, for a page that cuts the first part short: → [[start, end]] of each. The end always shows: 16 letters or more (at most 30, then
 * back to the start of a word), as many as it takes for no two of them to look the same. A name shorter than that is all end. */
function budEnds(names) {
  const all = [...new Set(names)];
  let n = 16;
  while (n < 30 && new Set(all.map(t => t.slice(-n))).size < all.length) n++;
  return names.map(t => {
    const at = t.length - n, word = t.lastIndexOf(' ', at), i = at <= 0 ? 0 : word >= at - 8 && word > 0 ? word : at;
    return [t.slice(0, i), t.slice(i)];
  });
}
