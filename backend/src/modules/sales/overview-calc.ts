/* DASHBOARD › OVERVIEW — the sums (NEW, 2 Jan 2027, Vishesh; no Apps Script original).
 *
 * One brand's months, by parent and by child ASIN, worked out from what Sellora already keeps. No database, no Amazon: this
 * file only adds up, so its tests need no stand-in.
 *
 *   sales, units, orders   cache monthAsin (timers/months.ts): the Orders per SKU and month, from January 2025
 *   ad spend, ad sales     cache monthAds (uploads.ts): the Ads console's "Advertised product" reports somebody uploaded.
 *                          A MONTH WITH NO REPORT HAS NO AD FIGURE: null, never 0 (the page says "no report yet")
 *                          — unless Sellora's own nightly read covers it: cache adsAsinDay holds Sponsored Products per
 *                          ASIN and day for the last 45 days (30-day ad sales). A month with no uploaded report whose days
 *                          are ALL inside it (the month still running: its days so far) takes its ad figures from there,
 *                          type 'auto'. An uploaded report always wins. A month only partly inside it stays null
 *                          — unless the job `admonths` kept it while it was whole: cache adsAsinMonth (ads/timers/ad-months.ts),
 *                          type 'kept'. Order: the uploaded report, then the days themselves, then the kept month
 *   the parent             the catalog's ParentASIN (core/db/catalog.ts), looked up by SKU, then by ASIN
 *   Amazon's own totals    caches matchBiz (Business Reports) and matchAds (Campaign Manager), per day: added up per month
 *                          so the page can show how far our total is from Amazon's
 *
 * WHICH ROW A PRODUCT IS UNDER
 *   in the catalog with a parent      that parent
 *   in the catalog without a parent   itself (a listing with no variations)
 *   not in the catalog                the one row "Not in the catalog" (HOV_GONE): a listing that was deleted. Its sales stay
 *                                     in every total
 * THE LAUNCH MONTH of a product is the month of its first sale (Vishesh); of a parent, the earliest of its children.
 * The Orders start in `from` (January 2025), so a first sale in that month means "that month or earlier".
 * MY WHIMSICAL CORNER (CPC's account only): a listing whose brand or title says "Whimsical Corner" (the catalog's Brand
 * is blank on most listings, so the title counts too). A parent is MWC when most of its listings are.
 * A KEPT LIST OF NEW PRODUCTS (cache hovLaunch, optional): { new: [parent ASINs], groups: { name: [parent ASINs] } } for the brand. When it is
 * there, the page's New card holds the listed parents, each named group has a card of its own, and everything else is old; the first sale
 * still shows as a date. It is handed on as it is kept (cleaned: hovLaunch_), the page does the sorting.
 * ORDERS of a parent are its children's orders added up: an order with two sizes of one parent counts twice there. The
 * brand's own count of orders (`orders`) counts each order once. */

import type { J as HovJ } from '../listing/plumbing.ts';

export interface HovCatLine { sku: string; asin: string | null; parent_asin: string | null; title: string | null; brand_name: string | null; parent_title?: string | null }

/** The row of listings the catalog no longer has. */
export const HOV_GONE = 'GONE';
/** Placeholders the catalog uses for "no parent" (the same list as Product Performance's pxNoParent). */
export const hovNoParent = (p: unknown): boolean => { const s = String(p ?? '').trim(); return !s || /^(N\/?A|NONE|NULL|-+|0)$/i.test(s); };
export const hovIsMwc = (...texts: unknown[]): boolean => texts.some(t => /whimsical\s+corner/i.test(String(t ?? '')));
const up = (v: unknown) => String(v ?? '').trim().toUpperCase();
const r2 = (n: number) => Math.round(n * 100) / 100;

export const hovYmOk = (s: unknown): boolean => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(s ?? ''));
/** A yyyy-MM moved by n months. */
export function hovYmAdd(ym: string, n: number): string {
  const t = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + n;
  return String(Math.floor(t / 12)).padStart(4, '0') + '-' + String((t % 12) + 1).padStart(2, '0');
}

export interface HovIn {
  brand: 'SP' | 'CPC';
  /** The month whose children are listed (with the month before it). */
  month: string;
  /** monthAsin.d[brand] */
  sales: HovJ | null;
  /** monthAds.d[brand] */
  ads: HovJ | null;
  catalog: HovCatLine[];
  /** matchBiz.d[brand] and matchAds.d[brand]: Amazon's own days */
  biz: HovJ | null;
  mAds: HovJ | null;
  from: string;
  /** adsAsinDay.d[brand]: { asin: { 'yyyy-MM-dd': [impressions, clicks, spend, orders, sales] } }, its first day, and the month still running. */
  adDays?: HovJ | null;
  adFrom?: string;
  cur?: string;
  /** hovLaunch.d[brand]: the kept list of new products and named groups, or nothing. */
  launch?: HovJ | null;
  /** adsAsinMonth.d[brand]: { 'yyyy-MM': { rows: [[asin, spend, ad sales, …]] } } — the finished months kept for good. */
  adKept?: HovJ | null;
}

/** The last day of a yyyy-MM. */
export const hovLastDay = (ym: string): string => ym + '-' + String(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0');

/** The kept list, cleaned: upper-case parent ASINs, at most 6 named groups of at most 40 letters, a parent in one place only (a named group wins). null = no list. */
export function hovLaunch_(raw: HovJ | null | undefined): { new: string[]; groups: Record<string, string[]> } | null {
  if (!raw || typeof raw !== 'object') return null;
  const list = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : []).map(up).filter(a => /^[A-Z0-9]{10}$/.test(a)))].slice(0, 2000);
  const groups: Record<string, string[]> = {}, taken = new Set<string>();
  for (const name of Object.keys(raw.groups && typeof raw.groups === 'object' ? raw.groups : {}).slice(0, 6)) {
    const n = String(name).trim().slice(0, 40), l = list(raw.groups[name]).filter(a => !taken.has(a));
    if (!n || !l.length) continue;
    groups[n] = l; l.forEach(a => taken.add(a));
  }
  const neu = list(raw.new).filter(a => !taken.has(a));
  return neu.length || Object.keys(groups).length ? { new: neu, groups } : null;
}

/** Amazon's days added up per month: [sales, units, days, last day]. */
export function hovBizMonths(biz: HovJ | null): HovJ {
  const out: HovJ = {};
  for (const day of Object.keys(biz || {})) {
    const v = biz![day]; if (!Array.isArray(v)) continue;
    const m = out[day.slice(0, 7)] || (out[day.slice(0, 7)] = [0, 0, 0, '']);
    m[0] += Number(v[0]) || 0; m[1] += Number(v[1]) || 0; m[2] += 1; if (day > m[3]) m[3] = day;
  }
  for (const k of Object.keys(out)) out[k][0] = r2(out[k][0]);
  return out;
}
/** Campaign Manager's cost per month: [Products, Brands, Display, days]. */
export function hovAdMonths(mAds: HovJ | null): HovJ {
  const out: HovJ = {};
  for (const day of Object.keys(mAds || {})) {
    const v = mAds![day]; if (!v || typeof v !== 'object') continue;
    const m = out[day.slice(0, 7)] || (out[day.slice(0, 7)] = [0, 0, 0, 0]);
    ['sp', 'sb', 'sd'].forEach((k, i) => { m[i] += Number((v[k] || [])[2]) || 0; });
    m[3] += 1;
  }
  for (const k of Object.keys(out)) for (let i = 0; i < 3; i++) out[k][i] = r2(out[k][i]);
  return out;
}

/** One child in one month: sales, units, orders, and the parent it is under. */
interface Cell { s: number; u: number; o: number; p: string }

export function hovBuild(x: HovIn): HovJ {
  const B = x.sales || {}, skus: [string, string][] = B.skus || [], M: HovJ = B.m || {}, AO: HovJ = B.ao || {};
  const prev = hovYmAdd(x.month, -1);
  // the catalog, by SKU and by ASIN
  const bySku = new Map<string, HovCatLine>(), byAsin = new Map<string, HovCatLine>(), kidsOf = new Map<string, number>(), mwcOf = new Map<string, number>();
  for (const c of x.catalog) {
    bySku.set(String(c.sku), c);
    const a = up(c.asin); if (a && !byAsin.has(a)) byAsin.set(a, c);
  }
  const parentKey = (c: HovCatLine | undefined, asin: string): string => !c ? HOV_GONE : hovNoParent(c.parent_asin) ? (asin || 'SKU:' + c.sku) : up(c.parent_asin);
  for (const c of x.catalog) {
    const k = parentKey(c, up(c.asin));
    kidsOf.set(k, (kidsOf.get(k) || 0) + 1);
    if (x.brand === 'CPC' && hovIsMwc(c.brand_name, c.title, c.parent_title)) mwcOf.set(k, (mwcOf.get(k) || 0) + 1);
  }
  // every SKU that ever sold: its child key (the ASIN, else the SKU), its parent
  const child: { a: string; p: string; c?: HovCatLine }[] = skus.map(([sku, asin]) => {
    const a = up(asin), c = bySku.get(String(sku)) || (a ? byAsin.get(a) : undefined);
    return { a: a || 'SKU:' + sku, p: parentKey(c, a), c };
  });
  // the uploaded ad reports: per month, per ASIN [spend, ad sales]; and which types the month has
  const adTypes: HovJ = {}, adOf: Record<string, Map<string, [number, number]>> = {};
  const skuAsin = new Map<string, string>(skus.map(([s, a]) => [String(s), up(a)]));
  for (const ym of Object.keys(x.ads || {})) {
    const types = Object.keys(x.ads![ym] || {}).filter(t => Array.isArray(x.ads![ym][t]));
    if (!types.length) continue;
    adTypes[ym] = types.sort();
    const m = (adOf[ym] = new Map());
    for (const t of types) for (const r of x.ads![ym][t]) {
      const a = up(r[0]) || skuAsin.get(String(r[1] ?? '')) || ''; if (!a) continue;
      const v = m.get(a) || [0, 0]; v[0] += Number(r[2]) || 0; v[1] += Number(r[3]) || 0; m.set(a, v);
    }
  }
  // Sellora's own nightly read, for the months with no uploaded report that lie wholly inside it
  let adTo = '';
  const D = x.adDays || {}, adFrom = String(x.adFrom || '');
  for (const a of Object.keys(D)) for (const day of Object.keys(D[a] || {})) if (day > adTo) adTo = day;
  if (adFrom && adTo) {
    const inside = (ym: string) => adFrom <= ym + '-01' && (ym === x.cur ? adTo >= ym + '-01' : adTo >= hovLastDay(ym));
    const auto = new Set<string>();
    for (let ym = adFrom.slice(0, 7); ym <= adTo.slice(0, 7); ym = hovYmAdd(ym, 1)) if (!adTypes[ym] && inside(ym)) auto.add(ym);
    for (const ym of auto) { adTypes[ym] = ['auto']; adOf[ym] = new Map(); }
    if (auto.size) for (const asin of Object.keys(D)) {
      const a = up(asin);
      for (const day of Object.keys(D[asin] || {})) {
        const m = adOf[day.slice(0, 7)]; if (!m || !auto.has(day.slice(0, 7))) continue;
        const r = D[asin][day], v = m.get(a) || [0, 0]; v[0] += Number(r[2]) || 0; v[1] += Number(r[4]) || 0; m.set(a, v);
      }
    }
  }
  // the months kept for good, where nothing fresher holds them
  for (const ym of Object.keys(x.adKept || {})) {
    const rows = (x.adKept![ym] || {}).rows;
    if (adTypes[ym] || !hovYmOk(ym) || !Array.isArray(rows)) continue;
    adTypes[ym] = ['kept'];
    const m = (adOf[ym] = new Map());
    for (const r of rows) { const a = up(r[0]); if (!a) continue; const v = m.get(a) || [0, 0]; v[0] += Number(r[1]) || 0; v[1] += Number(r[2]) || 0; m.set(a, v); }
  }
  // month → child key → [sales, units, orders of its SKUs]
  const months = Object.keys(M).filter(hovYmOk).sort();
  const firstA = new Map<string, string>(), firstP = new Map<string, string>(), byMonth: Record<string, Map<string, Cell>> = {};
  for (const ym of months) {
    const cm = (byMonth[ym] = new Map());
    for (const r of M[ym] as number[][]) {
      const ch = child[r[0]!]; if (!ch) continue;
      const v = cm.get(ch.a) || { s: 0, u: 0, o: 0, p: ch.p };
      v.s += Number(r[1]) || 0; v.u += Number(r[2]) || 0; v.o += Number(r[3]) || 0; cm.set(ch.a, v);
      if ((Number(r[1]) || 0) > 0 || (Number(r[2]) || 0) > 0) {
        if (!firstA.has(ch.a)) firstA.set(ch.a, ym);
        if (!firstP.has(ch.p)) firstP.set(ch.p, ym);
      }
    }
    // orders per ASIN, each order once (the report's own count), where it has one
    for (const [a, v] of cm) { const o = AO[a]?.[ym]; if (o != null) v.o = Number(o) || 0; }
  }
  const parentOfChild = new Map<string, string>(); child.forEach(c => parentOfChild.set(c.a, c.p));
  const catOfChild = new Map<string, HovCatLine | undefined>(); child.forEach(c => { if (!catOfChild.get(c.a)) catOfChild.set(c.a, c.c); });
  // the parents that ever sold, in the order of their sales in the chosen month
  const pKeys = [...new Set(child.map(c => c.p))], pIx = new Map<string, number>();
  const tot = (ym: string, p: string) => { let s = 0; for (const [a, v] of byMonth[ym] || []) if (parentOfChild.get(a) === p) s += v.s; return s; };
  const now = new Map(pKeys.map(p => [p, tot(x.month, p)]));
  pKeys.sort((a, b) => (now.get(b)! - now.get(a)!) || (a < b ? -1 : 1));
  pKeys.forEach((p, i) => pIx.set(p, i));
  const titleOf = (p: string): string => {
    if (p === HOV_GONE) return 'Not in the catalog (deleted listings)';
    for (const c of x.catalog) if (up(c.parent_asin) === p && c.parent_title) return String(c.parent_title);
    const own = byAsin.get(p); if (own?.title) return String(own.title);
    for (const c of x.catalog) if (up(c.parent_asin) === p && c.title) return '~ ' + String(c.title);
    return '';
  };
  const parents = pKeys.map(p => {
    const n = kidsOf.get(p) || 0, o: HovJ = { k: p, t: titleOf(p), f: firstP.get(p) || '', n };
    if (p === HOV_GONE) o.gone = 1;
    else if (n && (mwcOf.get(p) || 0) * 2 > n) o.g = 'mwc';
    if (p !== HOV_GONE && byAsin.has(p) && hovNoParent(byAsin.get(p)!.parent_asin)) o.solo = 1;
    return o;
  });
  // per month: one row per parent [parent index, sales, units, orders, children that sold, ad spend | null, ad sales | null]
  const m: HovJ = {};
  for (const ym of months) {
    const rows = new Map<number, (number | null)[]>(), ad = adOf[ym];
    for (const v of byMonth[ym]!.values()) {
      const i = pIx.get(v.p)!, r = rows.get(i) || [i, 0, 0, 0, 0, ad ? 0 : null, ad ? 0 : null];
      (r[1] as number) += v.s; (r[2] as number) += v.u; (r[3] as number) += v.o;
      if (v.s > 0 || v.u > 0) (r[4] as number) += 1;
      rows.set(i, r);
    }
    if (ad) for (const [a, v] of ad) {          // ads on a product with no sale that month still cost money
      const p = parentOfChild.get(a) ?? parentKey(byAsin.get(a), a);
      let i = pIx.get(p);
      if (i == null) { i = parents.length; pIx.set(p, i); parents.push({ k: p, t: titleOf(p), f: '', n: kidsOf.get(p) || 0, ...(p === HOV_GONE ? { gone: 1 } : {}) }); }
      const r = rows.get(i) || [i, 0, 0, 0, 0, 0, 0];
      (r[5] as number) += v[0]; (r[6] as number) += v[1]; rows.set(i, r);
    }
    m[ym] = [...rows.values()].sort((a, b) => (a[0] as number) - (b[0] as number))
      .map(r => [r[0], r2(r[1] as number), r[2], r[3], r[4], r[5] == null ? null : r2(r[5]), r[6] == null ? null : r2(r[6])]);
  }
  // the children, for the chosen month and the one before: [parent index, asin, title, sales, units, orders, spend | null, ad sales | null, first sale]
  const kids: HovJ = {};
  for (const ym of [prev, x.month]) {
    if (!byMonth[ym] && !adOf[ym]) continue;
    const ad = adOf[ym], seen = new Set<string>(), list: unknown[][] = [];
    for (const [a, v] of byMonth[ym] || []) {
      seen.add(a); const s = ad ? ad.get(a) || [0, 0] : null;
      list.push([pIx.get(v.p), a, String(catOfChild.get(a)?.title || ''), r2(v.s), v.u, v.o, s ? r2(s[0]) : null, s ? r2(s[1]) : null, firstA.get(a) || '']);
    }
    if (ad) for (const [a, s] of ad) if (!seen.has(a)) {
      const p = parentOfChild.get(a) ?? parentKey(byAsin.get(a), a);
      list.push([pIx.get(p), a, String(byAsin.get(a)?.title || ''), 0, 0, 0, r2(s[0]), r2(s[1]), firstA.get(a) || '']);
    }
    kids[ym] = list.sort((a, b) => (a[0] as number) - (b[0] as number) || (b[3] as number) - (a[3] as number) || (String(a[1]) < String(b[1]) ? -1 : 1));
  }
  return { brand: x.brand, from: x.from, month: x.month, prev, months, parents, m, kids, ads: adTypes, adTo, launch: hovLaunch_(x.launch), orders: B.o || {},
    amz: hovBizMonths(x.biz), amzAds: hovAdMonths(x.mAds) };
}
