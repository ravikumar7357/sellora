/* ================= ADS · RESULTS OF CHANGES, THE SUMS (23 Dec 2026, step 9 of the Advertising plan) =================
 * Did a change help? The 14 days before it against the 14 days after it, on the whole campaign it was made in. Pure: everything comes
 * in, nothing is read or drawn here (tests/ads-cards-test.js runs it without a page). Drawn by ads/results.js on PPC History.
 *
 * THE DAYS come from adCampDays (backend/src/modules/ads/timers/camp-days.ts): every Sponsored Products campaign's spend, clicks,
 * orders and ad sales a day, Amazon's days (US Pacific). The change's own days count on neither side: from the day it was downloaded or
 * applied to the day it was at Amazon. An ad's sales come in for 7 days, so a result waits until the last of the 14 days after is
 * final (RSL.SETTLE days later): it never changes once it is said.
 * THE REST OF THE BRAND is the yardstick, or a December sale would read as a bid that worked: a campaign's ACoS and ad sales are
 * compared with how the brand's other campaigns moved over the same days.
 * WHAT COUNTS (rslJudge): 10% or more, and more than luck (few orders swing widely: the line rises to √(1/orders before + 1/orders
 * after)).
 *   worked   a lower ACoS without losing sales, or more ad sales without a higher ACoS
 *   worse    a higher ACoS without more sales, or fewer ad sales without a lower ACoS
 *   none     neither moved enough, or one paid for the other
 *   few      under RSL.CLICKS clicks before or after: too little to judge
 * Several changes in one campaign close together share one result: nobody can tell them apart, and the row says so.
 * Main functions: rslWhen, rslOf, rslJudge, rslAll. */

const RSL = { DAYS: 14, SETTLE: 8, MOVE: 0.10, CLICKS: 30, SOLD: 3 };
const RSL_KINDS = [['worked', 'Worked'], ['none', 'No clear effect'], ['worse', 'Made worse'], ['few', 'Too few clicks'], ['wait', 'Waiting']];
const rslShift = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const rslGap = (a, z) => Math.round((Date.parse(z) - Date.parse(a)) / 864e5);

/** When a change reached Amazon: { from, to } (Amazon's days: downloaded or applied, and seen there), undone: the day it was taken back
 *  ('' when it stands), cids: the campaigns it was made in. null: it never got there. dayOf(ms) → 'YYYY-MM-DD', US Pacific. */
function rslWhen(x, dayOf) {
  if (!x || !['done', 'applied', 'undone'].includes(x.status)) return null;
  const n = v => (Number(v) > 0 ? Number(v) : 0), at = n(x.appliedAt) || n(x.doneAt) || n(x.exportedAt), start = n(x.appliedAt) || n(x.exportedAt) || at;
  const cids = (x.cid ? [x.cid] : (x.dp && x.dp.cids) || []).map(String);
  if (!at || !cids.length || !x.brand) return null;
  return { from: dayOf(Math.min(start, at)), to: dayOf(at), undone: x.status === 'undone' && n(x.undoneAt) ? dayOf(n(x.undoneAt)) : '', cids };
}

/* ---------- adding up ---------- */
const rslZero = () => ({ sp: 0, c: 0, o: 0, s: 0 });
const rslAcos = t => (t.s > 0 ? t.sp / t.s * 100 : null);
// Some campaigns (cids null: every one) over from..to of a brand's pack.
function rslSum(pack, cids, from, to) {
  const out = rslZero(), a = rslGap(pack.from, from), z = rslGap(pack.from, to);
  (cids || Object.keys(pack.cp)).forEach(cid => ((pack.cp[cid] || [])[1] || []).forEach(d => {
    if (d[0] < a || d[0] > z) return;
    out.sp += d[1]; out.c += d[2]; out.o += d[3]; out.s += d[4];
  }));
  return out;
}

/* ---------- the verdict ---------- */
/** b, a: the campaign before and after; rb, ra: the brand's other campaigns. → { k, why, ds, da: how much its ad sales and ACoS moved
 *  against them (0.1 = 10% more), null when there is nothing to compare }. */
function rslJudge(b, a, rb, ra) {
  if (b.c < RSL.CLICKS || a.c < RSL.CLICKS) return { k: 'few', why: `${b.c < RSL.CLICKS ? 'Under ' + RSL.CLICKS + ' clicks before it' : 'Under ' + RSL.CLICKS + ' clicks after it'}`, ds: null, da: null };
  const other = k => { const x = k === 'acos' ? rslAcos(rb) : rb[k], y = k === 'acos' ? rslAcos(ra) : ra[k]; return x > 0 && y > 0 ? y / x : 1; };
  const say = (k, why, ds, da) => ({ k, why, ds: ds == null ? null : ds, da: da == null ? null : da });
  if (!(b.s > 0) && !(a.s > 0)) {
    // it sold on neither side: only the money moved
    const d = b.sp > 0 ? a.sp / b.sp / other('sp') - 1 : 0;
    return d <= -RSL.MOVE ? say('worked', 'Less money on ads that sold nothing') : d >= RSL.MOVE ? say('worse', 'More money on ads that sold nothing') : say('none', 'No ad sales before or after');
  }
  if (!(b.s > 0)) return a.o >= RSL.SOLD ? say('worked', 'It sells now') : say('none', 'Too few orders to tell');
  if (!(a.s > 0)) return b.o >= RSL.SOLD ? say('worse', 'It stopped selling') : say('none', 'Too few orders to tell');
  const ds = a.s / b.s / other('s') - 1, da = rslAcos(a) / rslAcos(b) / other('acos') - 1;
  const need = Math.max(RSL.MOVE, Math.sqrt(1 / Math.max(1, b.o) + 1 / Math.max(1, a.o)));
  const way = d => (d >= need ? 1 : d <= -need / (1 + need) ? -1 : 0), s = way(ds), c = way(da);
  if (c < 0 && s >= 0) return say('worked', s > 0 ? 'Lower ACoS and more ad sales' : 'Lower ACoS, sales held', ds, da);
  if (s > 0 && c <= 0) return say('worked', 'More ad sales, ACoS held', ds, da);
  if (c > 0 && s <= 0) return say('worse', s < 0 ? 'Higher ACoS and fewer ad sales' : 'Higher ACoS, no more sales', ds, da);
  if (s < 0 && c >= 0) return say('worse', 'Fewer ad sales, ACoS no better', ds, da);
  return say('none', s > 0 ? 'More ad sales, but at a higher ACoS' : s < 0 ? 'Lower ACoS, but fewer ad sales' : 'No move big enough to call', ds, da);
}

/** One change's result. w: rslWhen's; pack: the brand's (undefined: not saved yet).
 *  → { k: a key of RSL_KINDS, or 'off' (no figures saved), 'old' (it was made before the days held), 'undone' (taken back within the 14
 *  days), why, b, a (the campaign's sums), ds, da, days: { b: [from, to], a: [from, to] }, ready: the day the result comes } */
function rslOf(w, pack) {
  const days = { b: [rslShift(w.from, -RSL.DAYS), rslShift(w.from, -1)], a: [rslShift(w.to, 1), rslShift(w.to, RSL.DAYS)] };
  const last = rslShift(days.a[1], RSL.SETTLE), out = { k: 'wait', why: '', days, ready: rslShift(last, 1) };
  if (w.undone && w.undone <= days.a[1]) return Object.assign(out, { k: 'undone', why: 'Taken back before its 14 days were over' });
  if (!pack || !pack.cp) return Object.assign(out, { k: 'off' });
  if (pack.to < last) return out;
  if (days.b[0] < pack.from) return Object.assign(out, { k: 'old', why: 'Made before the days Sellora holds' });
  const b = rslSum(pack, w.cids, ...days.b), a = rslSum(pack, w.cids, ...days.a), all = [rslBrand(pack, days.b), rslBrand(pack, days.a)];
  const rest = (t, x) => ({ sp: t.sp - x.sp, c: t.c - x.c, o: t.o - x.o, s: t.s - x.s });
  return Object.assign(out, rslJudge(b, a, rest(all[0], b), rest(all[1], a)), { b, a });
}
// The whole brand over some days, added up once per pack.
const RSL_SUMS = new WeakMap();
function rslBrand(pack, days) {
  const m = RSL_SUMS.get(pack) || RSL_SUMS.set(pack, new Map()).get(pack), k = days.join();
  return m.get(k) || m.set(k, rslSum(pack, null, ...days)).get(k);
}

/** Every change of a list. items: the review items; packs: { SP, CPC }. → Map(id → its result, with n: how many other changes were made in
 *  the same campaign within the days compared). Changes that never reached Amazon have none. */
function rslAll(items, packs, dayOf) {
  const out = new Map(), at = new Map(), ws = [];
  items.forEach(x => {
    const w = rslWhen(x, dayOf);
    if (!w) return;
    ws.push([x, w]);
    new Set(w.cids).forEach(c => { const k = x.brand + ':' + c; (at.get(k) || at.set(k, []).get(k)).push([x.id, w.to]); });
  });
  // (one campaign: counted in its sorted days; with Amazon's own record on the page a campaign can hold thousands of changes)
  const sorted = new Map(), first = (l, d) => { let a = 0, z = l.length; while (a < z) { const m = (a + z) >> 1; if (l[m] < d) a = m + 1; else z = m; } return a; };
  ws.forEach(([x, w]) => {
    const r = rslOf(w, (packs || {})[x.brand]), [a, z] = [r.days.b[0], r.days.a[1]], near = new Set();
    if (w.cids.length === 1) {
      const k = x.brand + ':' + w.cids[0], l = sorted.get(k) || sorted.set(k, at.get(k).map(y => y[1]).sort()).get(k);
      out.set(x.id, Object.assign(r, { n: first(l, z + '~') - first(l, a) - 1, at: w.to }));      // but itself
      return;
    }
    w.cids.forEach(c => at.get(x.brand + ':' + c).forEach(([id, d]) => { if (id !== x.id && d >= a && d <= z) near.add(id); }));
    out.set(x.id, Object.assign(r, { n: near.size, at: w.to }));
  });
  return out;
}
