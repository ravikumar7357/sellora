/* BRAND ANALYTICS, SEARCH QUERY PERFORMANCE, MARKET BASKET — translated line for line (batch 7c, 7 Dec 2026):
 *   BrandAnalytics.gs  baPeriodWindow_, baPeriods_, baCreate_, baPoll_, baGet_, baObj_, baShape_   (baCheck_ is not ported:
 *                      ba:check has no caller — retire)
 *   ListingOptimiser.gs (the SQP section) sqpRow_, sqpAllCollect_   (sqpAllAsk_, sqpTest, sqpBusiestAsin_ are editor-only)
 *   MarketBasket.gs    basketAsk_, basketGet_, basketAll_            (basketTest is editor-only)
 *   SkuPictures.gs     skuAsinMap_ — read from sellora.catalog through the CatalogStore (both brands, SP first)
 *
 *   GET ?listing=sqpAsk&brand=&period=&asin=&back=   baCreate_('sqp', period || 'MONTH', asin, back)
 *   GET ?listing=periods&period=&n=                    baPeriods_ (no brand: dates only)
 *   GET ?listing=sqpGet&brand=&id=&asin=              sqpAllCollect_
 *   GET ?listing=basketAsk&brand=&period=&back=       basketAsk_
 *   GET ?listing=basketGet&brand=&id=                 basketGet_
 *   GET ?listing=basketAll&brand=&id=                 basketAll_
 * Every Amazon call here is a READ: createReport (Amazon only builds a file), getReport, getReportDocument
 * (core/amazon/writes.ts SP_KNOWN_READS, SP_REPORT_TYPES_READ). The report file is fetched from the URL Amazon hands out. */
import { urlFetch } from '../../core/gas/url-fetch.ts';
import { formatDate, ungzip, type Blob } from '../../core/gas/utilities.ts';
import type { Brand } from '../../core/amazon/types.ts';
import { num_ } from '../research/prices.ts';
import type { J, ListingDeps } from './plumbing.ts';

const msgOf = (e: unknown) => String((e as Error)?.message || e);

/* ===================== BrandAnalytics.gs ===================== */

/* WHICH WINDOW A BRAND ANALYTICS REPORT COVERS. Amazon builds these per PERIOD (a Sunday-to-Saturday week, a calendar
 * month, a calendar quarter). `back` counts completed periods backwards: 0 is the most recent COMPLETE one. */
export function baPeriodWindow_(nowMs: number, period: unknown, back: unknown): { start: Date; end: Date; label: string } {
  const n = Math.max(0, Number(back) || 0);
  const now = new Date(nowMs);
  const p = String(period || 'WEEK').toUpperCase();

  if (p === 'MONTH') {
    const s0 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - n - 1, 1));
    const e0 = new Date(Date.UTC(s0.getUTCFullYear(), s0.getUTCMonth() + 1, 0));
    return { start: s0, end: e0, label: formatDate(s0, 'UTC', 'MMMM yyyy') };
  }

  if (p === 'QUARTER') {
    let q = Math.floor(now.getUTCMonth() / 3) - n - 1;
    let y = now.getUTCFullYear();
    while (q < 0) { q += 4; y -= 1; }
    return { start: new Date(Date.UTC(y, q * 3, 1)), end: new Date(Date.UTC(y, q * 3 + 3, 0)),
      label: 'Q' + (q + 1) + ' ' + y };
  }

  const d = now.getUTCDay();
  const lastSat = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(),
    now.getUTCDate() - ((d + 1) % 7 || 7) - n * 7));
  const ws = new Date(lastSat.getTime() - 6 * 86400000);
  return { start: ws, end: lastSat,
    label: formatDate(ws, 'UTC', 'd MMM') + ' to ' + formatDate(lastSat, 'UTC', 'd MMM yyyy') };
}

/** The periods that can actually be asked for, with their real dates — built by the SAME function that builds the request. */
export function baPeriods_(nowMs: number, period: unknown, howMany: unknown): J {
  const p = String(period || 'MONTH').toUpperCase();
  const n = Math.min(Math.max(Number(howMany) || 12, 1), 24);
  const out: J[] = [];
  for (let i = 0; i < n; i++) {
    const w = baPeriodWindow_(nowMs, p, i);
    out.push({ back: i, label: w.label,
      from: formatDate(w.start, 'UTC', 'yyyy-MM-dd'),
      to: formatDate(w.end, 'UTC', 'yyyy-MM-dd') });
  }
  return { ok: true, period: p, periods: out };
}

/** Create a Brand Analytics report. type='terms' → Search Terms; otherwise Search Query Performance (own products,
 *  optionally one ASIN). Returns a reportId. */
export async function baCreate_(d: ListingDeps, brand: Brand, type: string, period: unknown, asin: unknown, back: unknown): Promise<J> {
  const per = (String(period || '') || 'WEEK').toUpperCase();
  const w = baPeriodWindow_(d.now(), per, back);
  const isTerms = (type === 'terms');
  const options: J = { reportPeriod: per };
  if (!isTerms && asin) options.asin = String(asin).trim().toUpperCase();
  try {
    const r = await d.sp.sp_<J>(brand, '/reports/2021-06-30/reports', 'post', {
      reportType: isTerms ? 'GET_BRAND_ANALYTICS_SEARCH_TERMS_REPORT'
        : 'GET_BRAND_ANALYTICS_SEARCH_QUERY_PERFORMANCE_REPORT',
      marketplaceIds: [d.sp.marketplaceId_(brand)], reportOptions: options,
      dataStartTime: w.start.toISOString(), dataEndTime: w.end.toISOString(),
    });
    /* BrandAnalytics.gs writes this arrow as "â†’" (the live file's own characters; MarketBasket.gs's basketAsk_ has a real
     * "→"). Kept as Apps Script answers it — found in batch 5, which reuses this for ?ba=create. */
    return { ok: true, reportId: r.reportId, period: per, label: w.label,
      window: w.start.toISOString().slice(0, 10) + ' â†’ ' + w.end.toISOString().slice(0, 10) };
  } catch (e) { return { ok: false, error: msgOf(e).slice(0, 400) }; }
}

/** The report file's text: fetched from Amazon's URL, un-gzipped when Amazon says GZIP (already plain bytes stay as they are). */
async function docText(d: ListingDeps, doc: J): Promise<string> {
  let blob: Blob = (await urlFetch(doc.url, { muteHttpExceptions: true }, d.fetch)).getBlob();
  if (doc.compressionAlgorithm === 'GZIP') {
    try { blob = ungzip(blob.setContentType('application/x-gzip')); } catch { /* the bytes are already plain */ }
  }
  return blob.getDataAsString('UTF-8');
}

/** Poll a report; when DONE, download + parse + shape the rows (and one raw sample row). A failed report brings Amazon's
 *  own reason (its error document). */
export async function baPoll_(d: ListingDeps, brand: Brand, id: unknown): Promise<J> {
  if (!id) return { ok: false, error: 'no report id' };
  let r: J;
  try { r = await d.sp.sp_<J>(brand, '/reports/2021-06-30/reports/' + id, 'get'); }
  catch (e) { return { ok: false, error: msgOf(e).slice(0, 300) }; }
  const st = r.processingStatus;
  if (st === 'FATAL' || st === 'CANCELLED') {
    let why = '';
    try {
      if (r.reportDocumentId) {
        const ed = await d.sp.sp_<J>(brand, '/reports/2021-06-30/documents/' + r.reportDocumentId, 'get');
        why = String((await docText(d, ed)) || '').slice(0, 700);
      } else {
        why = '(Amazon attached no document to the failure, which usually means the report type '
          + 'accepted the request but had NO DATA for that window.)';
      }
    } catch (e) { why = '(could not read the failure document: ' + ((e as Error)?.message || e) + ')'; }
    return { ok: false, status: st, reason: why, error: 'Report ended as ' + st + (why ? ' — ' + why : '') };
  }
  if (st !== 'DONE') return { ok: true, status: 'processing', raw: st };
  let doc: J;
  try { doc = await d.sp.sp_<J>(brand, '/reports/2021-06-30/documents/' + r.reportDocumentId, 'get'); }
  catch (e) { return { ok: false, error: 'document: ' + msgOf(e).slice(0, 200) }; }
  const text = await docText(d, doc);
  let j: J; try { j = JSON.parse(text); } catch { return { ok: false, error: 'could not parse report: ' + String(text).slice(0, 150) }; }
  const arr: J[] = j.dataByAsin || j.dataByDepartmentAndSearchTerm || [];
  return { ok: true, status: 'done', kind: j.dataByAsin ? 'sqp' : 'terms',
    rows: baShape_(j), raw: arr, sample: arr[0] || null, total: arr.length };
}

/** First value in `o` whose KEY matches `re` (case-insensitive). Optionally require a string value. */
export function baGet_(o: J, re: RegExp, wantStr?: boolean): J {
  if (!o || typeof o !== 'object') return null;
  for (const k in o) { if (re.test(k)) { const v = o[k]; if (!wantStr || typeof v === 'string') return v; } }
  return null;
}
/** First sub-object in `o` whose key matches `re` (e.g. impressionData / clickData / purchaseData). */
function baObj_(o: J, re: RegExp): J { const v = baGet_(o, re); return (v && typeof v === 'object') ? v : {}; }

/** Report JSON → flat rows for the UI. Field names differ across report variants, so keys are matched by PATTERN. */
export function baShape_(j: J): J[] {
  const n = (v: unknown) => num_(v);
  if (j.dataByAsin) {
    return (j.dataByAsin as J[]).map(x => {
      const imp = baObj_(x, /impression/i), clk = baObj_(x, /click/i), pur = baObj_(x, /purchase/i);
      return {
        asin: baGet_(x, /^asin$|asin/i, true) || '',
        query: baGet_(x, /search.?query$|^keyword|search.?term|^query$/i, true) ||
               baGet_(x, /query|keyword|term/i, true) || '',
        volume: n(baGet_(x, /volume/i)),
        impressions: n(baGet_(imp, /total.*impression|impression.*count|total.?count/i)),
        impShare: n(baGet_(imp, /share/i)),
        clicks: n(baGet_(clk, /total.*click|click.*count|total.?count/i)),
        purchases: n(baGet_(pur, /total.*purchase|purchase.*count|total.?count/i)),
        purShare: n(baGet_(pur, /share/i)),
      };
    }).sort((a, b) => (b.volume || 0) - (a.volume || 0));
  }
  const rows = ((j.dataByDepartmentAndSearchTerm || []) as J[]).map(x => {
    return { searchTerm: baGet_(x, /search.?term|^query$/i, true) || '', freqRank: n(baGet_(x, /frequency.?rank|freq/i)),
      asin: baGet_(x, /clicked.*asin|^asin/i, true) || '', title: baGet_(x, /clicked.*name|product.?name|title/i, true) || '',
      clickRank: n(baGet_(x, /click.?share.?rank|click.?rank/i)), clickShare: n(baGet_(x, /click.?share/i)),
      convShare: n(baGet_(x, /conversion.?share|conv.?share/i)) };
  }).sort((a, b) => (a.freqRank || 1e9) - (b.freqRank || 1e9));
  return rows.slice(0, 1000);
}

/* ===================== ListingOptimiser.gs — Search Query Performance ===================== */

export const SQP_MAX_Q = 40;          // queries kept per ASIN

/* One SQP row, read EXPLICITLY: total* is the WHOLE MARKET for the query, asin* is what THIS listing got. Both kept. */
function sqpRow_(x: J): J {
  const q = x.searchQueryData || {};
  const im = x.impressionData || {};
  const cl = x.clickData || {};
  const ca = x.cartAddData || {};
  const pu = x.purchaseData || {};
  const n = (v: unknown) => Number(v) || 0;
  return {
    asin: String(x.asin || '').trim().toUpperCase(),
    q: String(q.searchQuery || '').trim().toLowerCase(),
    vol: n(q.searchQueryVolume),
    rank: n(q.searchQueryScore),
    i: n(im.asinImpressionCount),
    iShare: n(im.asinImpressionShare),
    c: n(cl.asinClickCount),
    cShare: n(cl.asinClickShare),
    cart: n(ca.asinCartAddCount),
    o: n(pu.asinPurchaseCount),
    oShare: n(pu.asinPurchaseShare),
    mktI: n(im.totalQueryImpressionCount),
    mktC: n(cl.totalClickCount),
    mktO: n(pu.totalPurchaseCount),
  };
}

/** Collect a finished SQP report into { asin: [query rows] }, best first, capped — and what was dropped is counted. */
export async function sqpAllCollect_(d: ListingDeps, brand: Brand, id: unknown, knownAsin: unknown): Promise<J> {
  const p = await baPoll_(d, brand, id);
  if (!p.ok) return p;
  if (p.status !== 'done') return { ok: true, status: p.status };
  if (p.kind !== 'sqp') return { ok: false, error: 'That report is not Search Query Performance (got ' + p.kind + ').' };

  /* A REPORT ASKED FOR ONE ASIN DOES NOT REPEAT IT ON EVERY ROW: the ASIN the caller asked about is the answer for every row. */
  const known = String(knownAsin || '').trim().toUpperCase();
  const byAsin: Record<string, J[]> = {};
  let noAsin = 0, noQuery = 0, kept = 0;
  ((p.raw || []) as J[]).forEach(x => {
    const r = sqpRow_(x);
    const a = r.asin || known;
    if (!/^[A-Z0-9]{10}$/.test(a)) { noAsin++; return; }
    if (!r.q) { noQuery++; return; }
    r.asin = a;
    (byAsin[a] || (byAsin[a] = [])).push(r);
  });

  let dropped = 0;
  Object.keys(byAsin).forEach(a => {
    const list = byAsin[a]!;
    // What the LISTING did first (orders, then clicks), then the size of the query.
    list.sort((x, y) => (y.o - x.o) || (y.c - x.c) || (y.vol - x.vol));
    if (list.length > SQP_MAX_Q) { dropped += list.length - SQP_MAX_Q; list.length = SQP_MAX_Q; }
    kept += list.length;
  });

  return { ok: true, status: 'done', asins: Object.keys(byAsin).length,
    rows: p.total || 0, kept: kept, dropped: dropped, noAsin: noAsin, noQuery: noQuery,
    sample: p.sample || null, d: byAsin };
}

/* ===================== SkuPictures.gs skuAsinMap_ ===================== */

/** SKU (upper case) → ASIN, both brands' Catalog (SP first; the first ASIN of a SKU wins). Here from sellora.catalog.
 *  A brand that cannot be read is noted and skipped, as Apps Script skips a workbook it cannot open. */
export async function skuAsinMap_(d: ListingDeps): Promise<{ map: Record<string, string>; diag: J[] }> {
  const out: Record<string, string> = {}, diag: J[] = [];
  for (const brand of ['SP', 'CPC'] as const) {
    const note: J = { brand: brand, tab: brand === 'CPC' ? 'CPC Catalog' : 'Catalog', n: 0 };
    diag.push(note);
    try {
      if (!d.catalog) throw new Error('the catalog table is not set up on this backend');
      const rows = await d.catalog.skuAsins(brand, 1e9);
      let noAsin = 0;
      for (const row of rows) {
        const sku = String(row.sku || '').trim().toUpperCase();
        if (!sku) continue;
        const asin = String(row.asin || '').trim().toUpperCase();
        if (!/^[A-Z0-9]{10}$/.test(asin)) { noAsin++; continue; }
        if (!out[sku]) { out[sku] = asin; note.n++; }
      }
      if (noAsin) note.noAsin = noAsin;
    } catch (e) {
      note.error = 'cannot open that workbook: ' + ((e as Error)?.message || e);
    }
  }
  return { map: out, diag: diag };
}

/* ===================== MarketBasket.gs ===================== */

/** Ask for a Market Basket report for one complete period. */
export async function basketAsk_(d: ListingDeps, brand: Brand, period: unknown, back: unknown): Promise<J> {
  const p = (String(period || '') || 'MONTH').toUpperCase();
  const w = baPeriodWindow_(d.now(), p, back);
  try {
    const r = await d.sp.sp_<J>(brand, '/reports/2021-06-30/reports', 'post', {
      reportType: 'GET_BRAND_ANALYTICS_MARKET_BASKET_REPORT',
      marketplaceIds: [d.sp.marketplaceId_(brand)],
      reportOptions: { reportPeriod: p },
      dataStartTime: w.start.toISOString(), dataEndTime: w.end.toISOString(),
    });
    return { ok: true, reportId: r.reportId, period: p,
      window: w.start.toISOString().slice(0, 10) + ' → ' + w.end.toISOString().slice(0, 10) };
  } catch (e) { return { ok: false, error: msgOf(e).slice(0, 400) }; }
}

/** Collect a finished basket report into { asin: [ {withAsin, title, share, mine} ] }. `mine` comes from OUR catalog —
 *  null (not false) when the catalog could not be read: "not mine" and "I could not tell" are different answers. */
export async function basketGet_(d: ListingDeps, brand: Brand, id: unknown): Promise<J> {
  const p = await baPoll_(d, brand, id);
  if (!p.ok) return p;
  if (p.status !== 'done') return { ok: true, status: p.status };

  const mineSet: Record<string, number> = {};
  try {
    const cat = await skuAsinMap_(d);
    Object.keys(cat.map || {}).forEach(sku => { mineSet[cat.map[sku]!] = 1; });
  } catch { /* no catalogue access — every row simply comes back with mine:null */ }
  const known = !!Object.keys(mineSet).length;

  const out: Record<string, J[]> = {};
  let rows = 0, noAsin = 0;
  ((p.raw || []) as J[]).forEach(x => {
    const a = String(baGet_(x, /^asin$/i, true) || baGet_(x, /purchased.*asin|^asin/i, true) || '').toUpperCase();
    const w = String(baGet_(x, /purchased.?with.?asin|combination.*asin|with.?asin/i, true) || '').toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(a) || !/^[A-Z0-9]{10}$/.test(w)) { noAsin++; return; }
    rows++;
    (out[a] || (out[a] = [])).push({
      withAsin: w,
      title: String(baGet_(x, /product.?title|title|name/i, true) || ''),
      share: num_(baGet_(x, /combination.?percent|percentage|share/i)),
      mine: known ? !!mineSet[w] : null,
    });
  });
  Object.keys(out).forEach(a => {
    out[a]!.sort((x, y) => (y.share || 0) - (x.share || 0));
    if (out[a]!.length > 10) out[a]!.length = 10;
  });
  return { ok: true, status: 'done', asins: Object.keys(out).length, rows: rows,
    noAsin: noAsin, total: p.total || 0, sample: p.sample || null, catalogueKnown: known, d: out };
}

/** The whole catalogue in two buckets: BUNDLE CANDIDATES (both products ours) and RANGE GAPS (the partner is someone else's,
 *  ranked by how MANY of our ASINs it pairs with). */
export async function basketAll_(d: ListingDeps, brand: Brand, id: unknown): Promise<J> {
  const g = await basketGet_(d, brand, id);
  if (!g.ok || g.status !== 'done') return g;

  /* SKU beside the ASIN, for our own products only. */
  const skuOf: Record<string, string> = {};
  try {
    const cat = await skuAsinMap_(d);
    Object.keys(cat.map || {}).forEach(sku => {
      const a = cat.map[sku]!;
      if (a && !skuOf[a]) skuOf[a] = sku;
    });
  } catch { /* no catalogue — the ASIN stands on its own */ }

  const pairs: J[] = [], gapBy: Record<string, J> = {}, seenPair: Record<string, J> = {};
  Object.keys(g.d || {}).forEach(a => {
    ((g.d[a] || []) as J[]).forEach(x => {
      if (x.mine) {
        /* A PAIR IS ONE FACT, REPORTED TWICE: keyed on the sorted pair, the higher share kept. */
        const k = [a, x.withAsin].sort().join('|');
        if (seenPair[k]) { seenPair[k].share = Math.max(seenPair[k].share, x.share || 0); return; }
        seenPair[k] = { a: a, b: x.withAsin, aSku: skuOf[a] || '', bSku: skuOf[x.withAsin] || '',
          title: x.title || '', share: x.share || 0 };
        pairs.push(seenPair[k]);
      } else if (x.mine === false) {
        const e = gapBy[x.withAsin] || (gapBy[x.withAsin] = {
          asin: x.withAsin, title: x.title || '', n: 0, best: 0, with: [] });
        e.n++;
        if ((x.share || 0) > e.best) e.best = x.share || 0;
        if (e.with.length < 8) e.with.push({ asin: a, sku: skuOf[a] || '' });
        if (!e.title && x.title) e.title = x.title;
      }
    });
  });

  pairs.sort((p, q) => (q.share || 0) - (p.share || 0));
  const gaps = Object.keys(gapBy).map(k => gapBy[k])
    .sort((p, q) => (q.n - p.n) || (q.best - p.best));

  return { ok: true, status: 'done', asins: g.asins, rows: g.rows, total: g.total,
    catalogueKnown: g.catalogueKnown, mineCount: Object.keys(skuOf).length,
    pairs: pairs.slice(0, 300), gaps: gaps.slice(0, 300), skuOf: skuOf, d: g.d };
}
