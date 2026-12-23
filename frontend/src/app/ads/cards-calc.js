/* ================= ADS · THE NEW CARDS, THE SUMS (23 Dec 2026, step 9 of the Advertising plan) =================
 * Pure: everything comes in, nothing is read or drawn here (tests/ads-cards-test.js runs it without a page). Drawn by
 * ads/ads-cards.js (the Overview's Sales by day, Do first and Ad types, and the two small bars other pages use), ads/campaigns.js,
 * ads/ppc-new.js and ads/small-terms.js.
 *
 * THE ACoS RANGE (crdAcos). 25 to 35% is the good range the Overview already judges campaigns by (ADSX's BAND, handed in): under it
 * is Low (room to grow), over it High. The bar runs from 0 to CRD_TOP; a higher ACoS fills it.
 * SALES THROUGH ADS AND WITHOUT (crdSplit, crdDays). The sales Amazon credits to ads are never more than all sales; what is left came
 * without an ad. A day whose ad figures are not in is "not split yet": never read as a day without ads.
 * AD TYPES (crdTypes). Sponsored Products, Brands and Display apart, from the per-day campaign reports the Overview adds up
 * (matchAds: [impressions, clicks, cost, sales, orders, …], sales as Campaign Manager counts them). A day counts only when every brand
 * in view has it, so the three always add up to the Overview's own figures for the same days.
 * SMALL TERMS (crdSmall). The search terms under 3 clicks with no order, which the backend keeps as a total and as words (dec.ts).
 * AMAZON'S CLOCK (crdClock). Amazon's day follows US Pacific time; its next day starts at 12:30 or 1:30 in the afternoon in India. */

const CRD_TOP = 60;          // the ACoS bars run from 0 to 60%
const CRD_DAYS = 14;         // the days of the Overview's chart (the plan: "about 14 days")
const CRD_TYPES = [['sp', 'Sponsored Products'], ['sb', 'Sponsored Brands'], ['sd', 'Sponsored Display']];
const CRD_ACOS = { in: 'In range', low: 'Low', high: 'High' };

/* ---------- ACoS against its range ---------- */
// { k: 'in' | 'low' | 'high', t: its word, w: where it stands on the bar (0 to 100) }; null when there is no ACoS (no ad sales).
function crdAcos(v, band) {
  if (v == null || !isFinite(v)) return null;
  const k = v > band.high ? 'high' : v < band.low ? 'low' : 'in';
  return { k, t: CRD_ACOS[k], w: Math.max(0, Math.min(100, v / CRD_TOP * 100)) };
}

/* ---------- sales through ads and without ---------- */
// A stretch's sales in its two parts; ad null: the ad figures are not known, so it is not split.
function crdSplit(sales, ad) {
  const s = Math.max(0, Number(sales) || 0);
  if (ad == null) return { sales: s, ad: null, rest: null };
  const a = Math.max(0, Math.min(s, Number(ad) || 0));
  return { sales: s, ad: a, rest: s - a };
}
/** The chart's days, oldest first: the n days up to `to`. day(d) → { sales, spend, adSales } or null when that day's sales are not
 *  held (spend and adSales null: no ad figures for it yet). → { days: [{ d, known, sales, ad, rest, spend }], max }: max is the top of the
 *  chart, over the sales and the ad spend. */
function crdDays(to, n, day) {
  const days = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = sdShift(to, -i), x = day(d);
    days.push(x ? Object.assign({ d, known: true, spend: x.spend == null ? null : x.spend }, crdSplit(x.sales, x.adSales)) : { d, known: false, sales: 0, ad: null, rest: null, spend: null });
  }
  return { days, max: days.reduce((m, x) => Math.max(m, x.sales, x.spend || 0), 0) };
}
// The top of a money axis: 1, 1.5, 2, 3, 4, 5, 6, 8 or 10 times a power of ten, at or over v.
function crdTop(v) {
  if (!(v > 0)) return 100;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map(k => k * p).find(x => x >= v - 1e-9);
}

/* ---------- ad types ---------- */
/** The three ad types added up over from..to. d: matchAds' own { brand: { day: { sp, sb, sd } } }. → { from, to: the first and last day
 *  counted, n: how many, of: the days asked for, sp / sb / sd / all: { i, c, sp, s, o } }, or null when no day is in. */
function crdTypes(d, brands, from, to) {
  if (!d || !brands.length || !from || !to || from > to) return null;
  const zero = () => ({ i: 0, c: 0, sp: 0, s: 0, o: 0 }), out = { from: '', to: '', n: 0, of: 0, sp: zero(), sb: zero(), sd: zero(), all: zero() };
  const add = (t, a) => ['i', 'c', 'sp', 's', 'o'].forEach((k, j) => { t[k] += Number(a[j]) || 0; });
  for (let day = from; day <= to; day = sdShift(day, 1)) {
    out.of++;
    const rows = brands.map(b => (d[b] || {})[day]);
    if (rows.some(x => !x || !x.sp)) continue;        // Sponsored Products is always there on a day that is in
    out.n++;
    if (!out.from) out.from = day;
    out.to = day;
    rows.forEach(x => CRD_TYPES.forEach(([k]) => { if (x[k]) { add(out[k], x[k]); add(out.all, x[k]); } }));
  }
  return out.n ? out : null;
}
// A type's ACoS, and its share of the ad spend (per cent); null when there is nothing to divide by.
const crdTypeAcos = x => (x.s > 0 ? x.sp / x.s * 100 : null);
const crdTypeShare = (x, all) => (all.sp > 0 ? x.sp / all.sp * 100 : null);

/* ---------- small terms ---------- */
/** sets: [{ brand, n (small terms), sp (their spend), ad (the brand's ad spend), grams: [[word, terms, clicks, spend, orders, sales, …]] }].
 *  → { n, sp, ad, words: [{ g, brand, n, sp }] }: the brands' totals, and the single words and pairs that took the most, dearest first. A
 *  word inside a dearer pair that holds nearly all of its money (90% or more) is left out: the pair says it. */
function crdSmall(sets, max) {
  const out = { n: 0, sp: 0, ad: 0, words: [] };
  sets.forEach(x => {
    out.n += Number(x.n) || 0;
    out.sp += Number(x.sp) || 0;
    out.ad += Number(x.ad) || 0;
    (x.grams || []).forEach(g => out.words.push({ g: String(g[0]), brand: x.brand, n: Number(g[1]) || 0, sp: Number(g[3]) || 0 }));
  });
  const inside = (a, b) => a.brand === b.brand && a.g !== b.g && b.g.split(' ').length > a.g.split(' ').length && (' ' + b.g + ' ').includes(' ' + a.g + ' ');
  const all = out.words.sort((p, q) => q.sp - p.sp || q.g.length - p.g.length), top = all.slice(0, 200);
  out.words = all.filter(a => !top.some(b => inside(a, b) && b.sp >= a.sp * 0.9)).slice(0, max);
  return out;
}

/* ---------- Amazon's clock ---------- */
const CRD_TF = {};
const crdPart = (at, tz) => Object.fromEntries((CRD_TF[tz] || (CRD_TF[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })))
  .formatToParts(at).map(p => [p.type, p.value]));
// "Mon 21 Dec", "9:25 pm"
const crdDayOf = p => `${p.weekday} ${p.day} ${p.month}`;
const crdHourOf = p => `${p.hour}:${p.minute} ${String(p.dayPeriod || '').toLowerCase()}`;
/** at: a moment (ms). → { day, time (Amazon's, US Pacific), inDay, inTime (India's), yday: the day the pages call yesterday, next: when
 *  Amazon's next day starts, in India's time ("1:30 pm"), nextDay: on which day there }. */
function crdClock(at) {
  const PT = 'America/Los_Angeles', IN = 'Asia/Kolkata', now = crdPart(at, PT), ind = crdPart(at, IN);
  // the next midnight in US Pacific time: from one quarter of an hour to the next, never more than 25 hours away
  const q = 15 * 60000;
  let t = Math.floor(at / q) * q + q;
  while (crdDayOf(crdPart(t, PT)) === crdDayOf(now)) t += q;
  const nx = crdPart(t, IN);
  return { day: crdDayOf(now), time: crdHourOf(now), inDay: crdDayOf(ind), inTime: crdHourOf(ind), yday: crdDayOf(crdPart(Date.parse(`${now.month} ${now.day}, ${now.year} UTC`) - 864e5, 'UTC')), next: crdHourOf(nx), nextDay: crdDayOf(nx) };
}
