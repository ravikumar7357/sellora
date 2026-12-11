/* lmTick's LIGHT PASS (batch 12a-5, Vishesh): ListingMatch.gs lmLight_, lmChanged_, lmUpdateParts_, translated line for
 * line. 09:00–21:00, 15 minutes or more after the last pass, when no full pass and no A+ read is under way: per brand the
 * listings Amazon says changed since the last pass (searchListingsItems with lastUpdatedAfter, the oldest change first,
 * at most LM_LIGHT_MAX), and their catalog entries, written into the part tabs that hold them. The reports are not read
 * again (a full-pass thing): a listing keeps its report facts and its stock. When Amazon will not take that question (400
 * on its first page), the LM_LIGHT_MAX listings read longest ago instead. Amazon: reads only (searchListingsItems,
 * searchCatalogItems). */
import type { Brand } from '../../../core/amazon/types.ts';
import { msgOf } from '../../ads/plumbing.ts';
import { lmHash_ } from '../ai.ts';
import { limgErr_, limgSeller_, limgSp_, type J } from '../plumbing.ts';
import {
  LM_BRANDS, LM_CAT_BATCH, LM_CAT_GAP_MS, LM_LABEL, LM_LIGHT_MAX, LM_LIGHT_OVERLAP_MS, LM_LIST_GAP_MS, LM_PAGE, lmErr_, lmGet_,
  lmIso_, lmNextRun_, lmNow_, lmPut_, type LmCtx,
} from './lm-core.ts';
import { lmCat_, lmCatRead_, lmIsAsin_, lmItem_, lmListingDeps } from './lm-read.ts';
import { lmSup_ } from './lm-write.ts';

/** The report facts and the stock a light pass keeps from the record it replaces. */
const LM_LIGHT_KEEP = ['rs', 'qty', 'price', 'ch', 'rAt', 'fyp', 'fypStale', 'fba', 'fbaStale'];

export async function lmLight_(x: LmCtx, st: J, left: () => number): Promise<void> {
  const d = x.d;
  const meta: J = await lmGet_(x, 'lmMeta');
  if (!meta || !meta.parts) return;                     // no full pass yet: nothing to update
  const startMs = d.now(), n: J = {};
  st.lightFrom = st.lightFrom || {};
  const ld = lmListingDeps(d);
  for (const b of LM_BRANDS) {
    const tabs: string[] = (meta.parts.listings || {})[b] || [], ctabs: string[] = (meta.parts.catalog || {})[b] || [];
    if (!tabs.length || left() < 60000) continue;
    // setBrand_(b): here every call is handed its brand
    let got: J;
    try { got = await lmChanged_(x, b, st.lightFrom[b] || 0, tabs, left); }
    catch (e) { lmErr_(x, st, LM_LABEL[b] + ' light pass: ' + msgOf(e).slice(0, 160)); continue; }
    if (got.err) { lmErr_(x, st, LM_LABEL[b] + ' light pass: ' + got.err); continue; }
    const recs: J = got.recs, skus = Object.keys(recs);
    n[b] = { changed: skus.length, how: got.how };
    if (skus.length) {
      try {
        // catalog entries of those listings (and their parents when the cache knows them)
        const asins: Record<string, number> = {};
        skus.forEach(s => { if (lmIsAsin_(recs[s].asin)) asins[recs[s].asin] = 1; });
        const list = Object.keys(asins), freshC: J = {};
        for (let i = 0; i < list.length && left() > 40000; i += LM_CAT_BATCH) {
          const r = await lmCatRead_(ld, b, list.slice(i, i + LM_CAT_BATCH));
          if (r.code >= 300) { lmErr_(x, st, LM_LABEL[b] + ' light pass: catalog answered ' + r.code + ' — those entries keep their last read'); continue; }
          (r.body.items || []).forEach((it: J) => { const c = lmCat_(it, d.now()); freshC[c.asin] = c; });
          await d.sleep(LM_CAT_GAP_MS);
        }
        await lmUpdateParts_(x, tabs, recs, (old, rec) => {
          // keep the report facts and the stock; take everything Amazon's Listings API said now
          LM_LIGHT_KEEP.forEach(k => { if (old && old[k] !== undefined) rec[k] = old[k]; });
          rec.b = b; rec.sup = lmSup_(rec);
          return rec;
        });
        if (ctabs.length && Object.keys(freshC).length) await lmUpdateParts_(x, ctabs, freshC, (_old, c) => c);
      } catch (e) { lmErr_(x, st, LM_LABEL[b] + ' light pass: ' + msgOf(e).slice(0, 160)); continue; }   // the next light pass asks again from the same time
    }
    // More changed than one light pass reads: the next one carries on from the last listing read (Amazon sorts by change time).
    if (left() > 20000) st.lightFrom[b] = got.until || startMs;
  }
  st.lightAt = d.now();
  const M: J = (await lmGet_(x, 'lmMeta')) || meta;
  M.kind = 'light'; M.lastLight = { startedAt: lmIso_(d.tz, startMs), finishedAt: lmNow_(x), brands: n };
  M.finishedAt = M.lastLight.finishedAt; M.upTo = lmIso_(d.tz, startMs); M.nextRun = lmNextRun_(st, d.now(), d.tz);
  try { await lmPut_(x, 'lmMeta', M); } catch (e) { lmErr_(x, st, 'could not write lmMeta: ' + msgOf(e).slice(0, 120)); }
}

/** The listings changed since `fromMs`: { recs: { sku: record }, how, until } — or the LM_LIGHT_MAX read longest ago. */
export async function lmChanged_(x: LmCtx, b: Brand, fromMs: number, tabs: string[], left: () => number): Promise<J> {
  const d = x.d, ld = lmListingDeps(d);
  const seller = await limgSeller_(ld, b, '');
  let recs: J = {};
  const now = d.now();
  if (fromMs) {
    const since = new Date(fromMs - LM_LIGHT_OVERLAP_MS).toISOString();
    let token = '', pages = 0, last = '';
    do {
      const r = await limgSp_(ld, b, '/listings/2021-08-01/items/' + seller + '?marketplaceIds=' + d.sp.marketplaceId_(b) + '&lastUpdatedAfter=' + encodeURIComponent(since)
        + '&sortBy=lastUpdatedDate&sortOrder=ASC&pageSize=' + LM_PAGE + '&includedData=summaries,attributes,issues' + (token ? '&pageToken=' + encodeURIComponent(token) : ''), 'get');
      if (r.code === 400 && !pages) { recs = null; break; }        // the question is not accepted: oldest-first instead
      if (r.code >= 300) return { err: limgErr_(r, 'Changed listings').error.slice(0, 200) };
      (r.body.items || []).forEach((it: J) => { const y = lmItem_(it, now); recs[y.sku] = y; if (y.upd) last = y.upd; });
      token = (r.body.pagination && r.body.pagination.nextToken) || '';
      pages++;
      await d.sleep(LM_LIST_GAP_MS);
    } while (token && Object.keys(recs).length < LM_LIGHT_MAX && left() > 60000);
    if (recs) return { recs, how: 'changed since ' + since, until: token && last ? Date.parse(last) + LM_LIGHT_OVERLAP_MS : 0 };
  }
  // oldest-first: the LM_LIGHT_MAX listings whose last read is oldest
  const all: [string, number][] = [];
  for (const t of tabs) { const p = await lmGet_(x, t); Object.keys((p && p.items) || {}).forEach(s => { all.push([s, p.items[s].readAt || 0]); }); }
  all.sort((p, q) => p[1] - q[1]);
  const pick = all.slice(0, LM_LIGHT_MAX).map(y => y[0]);
  recs = {};
  for (let i = 0; i < pick.length && left() > 40000; i += LM_PAGE) {
    const batch = pick.slice(i, i + LM_PAGE);
    const q = await limgSp_(ld, b, '/listings/2021-08-01/items/' + seller + '?marketplaceIds=' + d.sp.marketplaceId_(b) + '&identifiers=' + batch.map(encodeURIComponent).join(',')
      + '&identifiersType=SKU&pageSize=' + LM_PAGE + '&includedData=summaries,attributes,issues', 'get');
    if (q.code >= 300) continue;
    (q.body.items || []).forEach((it: J) => { const y = lmItem_(it, now); recs[y.sku] = y; });
    await d.sleep(LM_LIST_GAP_MS);
  }
  return { recs, how: 'oldest ' + pick.length };
}

/** Update records in place: only the parts that hold them are read and written. `take(old, new)` → the record kept. */
export async function lmUpdateParts_(x: LmCtx, tabs: string[], recs: J, take: (old: J, rec: J) => J): Promise<void> {
  const byPart: Record<string, string[]> = {};
  Object.keys(recs).forEach(k => { const i = lmHash_(k) % tabs.length; (byPart[i] = byPart[i] || []).push(k); });
  for (const i of Object.keys(byPart)) {
    const tab = tabs[Number(i)]!;
    const p: J = await lmGet_(x, tab);
    if (!p || !p.items) continue;                       // a part that will not read is left alone, never replaced
    byPart[i]!.forEach(k => { p.items[k] = take(p.items[k], recs[k]); });
    p.at = lmNow_(x);
    await lmPut_(x, tab, p);
  }
}
