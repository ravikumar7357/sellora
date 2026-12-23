/* ================= ADS · BUDGETS: THE MATHS (no page, no store, no Amazon call) =================
 * Advertising › Budgets (ads/budgets.js) and the Overview's Out of budget card draw what this file works out;
 * tests/sellora-budgets-test.js runs it on its own.
 *
 * THE MONTH (budMonth). Ad spend of every ad type, day by day, from the Overview's own store, over the finished days of this
 * month (Amazon's day, US Pacific) that have ad figures: 1st to the last such day.
 *   Expected at month end = spent so far + (the average of the last 7 finished days × the days left, today included).
 * THE PLAN (budPlanOf). One document per brand: { v: 1, months: { '2026-12': { plan, by, at } } }. A month nobody typed a plan for
 * goes on with the last one typed before it (from: that month), and the page says so.
 * OUT OF BUDGET (budCamps). Placement's own rule (ads/placement-decide.js, PLX.BUDGET_USE): a running campaign whose spend a day
 * over the last 7 days is 90% or more of its daily budget. Spend a day = the 7 days' spend ÷ 7, as there.
 *   ent    Amazon's record of the campaigns (adEntities): name, state and today's daily budget
 *   night  the nightly save (adBudgets, backend/src/modules/ads/timers/budgets.ts): spend and budget per campaign per day.
 *          Used while it is fresh (budNightOn); only it knows how many single days a campaign ran at 90% or more
 *   tgt    until then, the last 7 days' target report (tgtRecent), added up per campaign
 * Main functions: budMonth, budPlanOf, budPlanPut, budCamps, budNum. */

const BUD_DAYS = 7;                  // the days behind "spend a day"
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
/* o = { today, brands, use (0.9), ent, night, tgt }. → { rows: [{ key, b, cid, n, budget, day (dollars a day), share (%, null without a
 * budget), out, hot (days at 90% or more), of (days whose budget was saved, 0 = not known) }], running, out, per: { brand: { running,
 * out } }, src: { brand: 'night' | 'tgt' | '' }, from, to (the 7 days), miss: [brands with no figures], trend: [[day, campaigns that
 * reached 90% that day]] (every brand saved, else []) } */
function budCamps(o) {
  const out = { rows: [], running: 0, out: 0, per: {}, src: {}, from: '', to: '', miss: [], trend: [] };
  const trend = {};
  o.brands.forEach(b => {
    const E = o.ent && o.ent.d && o.ent.d[b] && o.ent.d[b].cp, on = budNightOn(o.night, b, o.today), N = on ? o.night.d[b] : null, T = o.tgt && o.tgt.d && o.tgt.d[b];
    const P = out.per[b] = { running: 0, out: 0 };
    out.src[b] = N ? 'night' : T && T.rows ? 'tgt' : '';
    if (!out.src[b] || !(E || N)) { out.src[b] = ''; out.miss.push(b); return; }
    // --- the 7 days' spend per campaign ---
    const to = N ? N.to : T.to || '', from = N ? budShift(to, 1 - BUD_DAYS) : T.from || '';
    if (to && (!out.to || to < out.to)) { out.to = to; out.from = from; }
    const near = N ? N.days.map((d, i) => (d >= from ? i : -1)).filter(i => i >= 0) : [];
    const sp = {};
    if (N) Object.entries(N.cp).forEach(([cid, c]) => { sp[cid] = near.reduce((t, i) => t + (Number((c[3] || [])[i]) || 0), 0); });
    else T.rows.forEach(r => { if (r.cid) sp[r.cid] = (sp[r.cid] || 0) + (Number(r.sp) || 0); });
    // --- the running campaigns: Amazon's record, else what the nightly save knows of them ---
    const camps = E ? Object.entries(E).map(([cid, c]) => [cid, c[0], c[1], c[2]]) : Object.entries(N.cp).map(([cid, c]) => [cid, c[0], c[1], c[2]]);
    camps.forEach(([cid, n, state, bud]) => {
      if (!/enabled/i.test(String(state || ''))) return;
      const budget = Number(bud) > 0 ? Number(bud) : null, day = (sp[cid] || 0) / BUD_DAYS;
      const x = { key: b + ':' + cid, b, cid, n: n || 'Campaign ' + cid, budget, day: budCents(day), share: budget ? day / budget * 100 : null, out: !!budget && day >= o.use * budget, hot: 0, of: 0 };
      const c = N && N.cp[cid];
      if (N) near.forEach(i => {
        // the budget as it stood that night; a day before the first save has none and is not counted
        const was = Number(((c && c[4]) || [])[i]);
        if (!(was > 0)) return;
        x.of++;
        if ((Number(c[3][i]) || 0) >= o.use * was) x.hot++;
      });
      P.running++;
      if (x.out) P.out++;
      out.rows.push(x);
    });
    out.running += P.running;
    out.out += P.out;
    // --- how many reached 90% on each saved day ---
    if (N) N.days.forEach((d, i) => {
      let known = 0, hot = 0;
      Object.values(N.cp).forEach(c => { const was = Number((c[4] || [])[i]); if (was > 0) { known++; if ((Number((c[3] || [])[i]) || 0) >= o.use * was) hot++; } });
      if (known) { const t = trend[d] || (trend[d] = { n: 0, bs: 0 }); t.n += hot; t.bs++; }
    });
  });
  out.trend = Object.entries(trend).filter(([, t]) => t.bs === o.brands.length).map(([d, t]) => [d, t.n]).sort((a, z) => (a[0] < z[0] ? -1 : 1));
  return out;
}
