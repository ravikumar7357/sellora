/* SELLORA'S OWN AMAZON CATALOG (12 Dec, the hybrid plan) — CATALOG_SOURCE=amazon. New Sellora builds each brand's catalog
 * from Amazon itself and keeps sellora.catalog exactly as the ERP's cat set is kept, so the readers (bookOpen_ Catalog tab,
 * skuParents, skuAsins, the stock's catalog columns) never know the difference. No ERP_SYNC, no replrows bridge.
 *
 * THE RULES ARE InvSync.gs's (ridhi-apps Pricing-API/InvSync.gs, INV_STEPS.cat; translated, not redesigned):
 *   listings     GET_MERCHANT_LISTINGS_ALL_DATA → [seller-sku|sku, asin1|asin, item-name, open-date]; rows with no SKU dropped
 *                Amazon's own resale SKUs ("amzn…": AMZN.GR.… Grade & Resell) are dropped too (16 Dec, Vishesh): they share
 *                an ASIN with our real SKU and, sorting first, became "the SKU" of that ASIN (Market Basket). Old Sellora's
 *                catalog never had them; InvSync.gs drops "amzn…" SKUs from its stock set the same way
 *   FNSKU        GET_FBA_MYI_UNSUPPRESSED_INVENTORY_DATA → sku|seller-sku → fnsku. If it fails (FATAL, 45 minutes …) the
 *                FNSKUs already held are kept ("FNSKU report unavailable — old FNSKUs kept", details.fnErr)
 *   look-ups     only listings Amazon gave an ASIN for and whose old row is missing or has no ImageURL or no ParentASIN:
 *                /catalog/2022-04-01/items, 8 ASINs a call, includedData=summaries,images,relationships,productTypes,
 *                attributes, 0.4 s apart. A failed call is skipped (those ASINs get nothing), as InvSync.gs does
 *   one row      [SKU, ASIN, FNSKU (the report's, else the old one), ParentASIN, Title, Brand, ImageURL, Color, Size,
 *                Sub Category, UpdatedAt = now, Listing Type, Parent Title]. A value Sellora already holds ALWAYS wins
 *                over Amazon's (keep()): ParentASIN, Title (Amazon's name, else the report's item-name), Brand, ImageURL,
 *                Color, Size, Sub Category (browse classification, else the product type). Listing Type = New when the
 *                open-date is 90 days old or less, Old when older, '' with no date. Parent Title is only ever the old one.
 *   order        by SKU
 *   when         once a day, from 06:00 Asia/Kolkata (INV.catSlot); a build still waiting for Amazon goes on every hour
 *   guard        a brand with no catalog rows yet is NOT built: the hand-typed values only exist in the copy from the ERP
 *                (InvSync.gs: "Copy Catalog + Settings from the sheets first"). Copy it once with CATALOG_SOURCE=erp-sync
 *                or repl, then switch.
 *
 * "THE OLD ROW" is the row in sellora.catalog — the ERP's rows WITH the app's hand edits (catedit) on top, as the ERP copy
 * stored them. So the hand edits held on switch day are kept (an old value always wins); NEW hand edits made in the ERP app
 * after the switch do not reach Sellora (catedit is step 5, after switch day — core/erp/README.md).
 *
 * WHAT IS DIFFERENT, ON PURPOSE (listed in core/erp/README.md):
 *   - keep old: a listings report with no listings for a brand that has rows changes nothing (kept_old);
 *   - a change key (AMAZON_CATALOG_STATE): a build equal to the last one written (UpdatedAt left out) is not written again,
 *     so UpdatedAt is the time the catalog last CHANGED, not the last build;
 *   - both reports are asked at once (InvSync.gs asked the FNSKU report after the listings report was in);
 *   - a FATAL / CANCELLED report names Amazon's reason when Amazon gives one (its report document).
 * Every Amazon call is a read on the read-only list (core/amazon/writes.ts). The download links carry Amazon's signature:
 * never logged, never kept. */
import { createHash } from 'node:crypto';
import type { Brand } from '../amazon/types.ts';
import type { SpApi } from '../amazon/client.ts';
import type { PropertyStore } from '../gas/properties.ts';
import { getJson, setJson } from '../gas/properties.ts';
import { formatDate, ungzip } from '../gas/utilities.ts';
import { urlFetch, type FetchLike } from '../gas/url-fetch.ts';
import { catalogArray, type CatalogLine, type CatalogTable } from '../db/catalog.ts';
import { catalogForTable, type PartRun, type PartRunner } from '../jobs/erp-copy.ts';
import { catalogLines } from './inventory.ts';

export const AMAZON_CATALOG_STATE = 'AMAZON_CATALOG_STATE';
export const LISTINGS_REPORT = 'GET_MERCHANT_LISTINGS_ALL_DATA';
export const FNSKU_REPORT = 'GET_FBA_MYI_UNSUPPRESSED_INVENTORY_DATA';
export const IST = 'Asia/Kolkata';
/** INV.catSlot: the catalog is built once a day from this hour (Asia/Kolkata). */
export const CAT_SLOT = 6;
/** INV.catNewDays: a listing opened this many days ago or less is "New". */
export const CAT_NEW_DAYS = 90;
export const LOOKUP_BATCH = 8;
export const LOOKUP_PAUSE_MS = 400;
export const POLL_MS = 15_000;
export const REPORT_MAX_MS = 45 * 60_000;
/** The hourly job's work per brand (the job's lease is 50 minutes for every part of both brands). */
export const CAT_RUN_BUDGET_MS = 15 * 60_000;
const DAY = 86_400_000;

type Log = { info(o: object, msg: string): void; warn(o: object, msg: string): void };
/* Amazon's answers, read as InvSync.gs reads them. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type J = any;

export interface AmazonReadDeps {
  sp: Pick<SpApi, 'spRetry_' | 'marketplaceId_'>;
  fetch: FetchLike;
  sleep: (ms: number) => Promise<void>;
  props: PropertyStore;
  /** The brand's Amazon login NAMES that are not set (core/config/env.ts missingFor) — [] when it can be used. */
  loginMissing?: (b: Brand) => string[];
  log?: Log;
}

export interface CatalogAmazonDeps extends AmazonReadDeps {
  catalog: CatalogTable;
}

/* ---------------- shared by catalog + stock ---------------- */

const msg = (e: unknown) => String(e instanceof Error ? e.message : e);

/** A brand whose Amazon login is not set: that part fails, naming the settings (names only, never a value). */
export function checkLogin(d: AmazonReadDeps, b: Brand): void {
  const miss = d.loginMissing?.(b) ?? [];
  if (miss.length) throw new Error(`the Amazon login for ${b} is not set: ${miss.join(', ')} (the droplet's environment)`);
}

/** The start of today's slot at `h` o'clock, Asia/Kolkata (invScheduleDue_ slotMs). */
export function slotMs(nowMs: number, h: number): number {
  const today = formatDate(new Date(nowMs), IST, 'yyyy-MM-dd');
  return Date.parse(today + 'T' + ('0' + h).slice(-2) + ':00:00+05:30');
}

/** invScheduleDue_: a slot of today has started and the last build is older than it. */
export function slotDue(nowMs: number, lastMs: number, slots: number[]): boolean {
  const hour = Number(formatDate(new Date(nowMs), IST, 'H'));
  return slots.some(h => hour >= h && lastMs < slotMs(nowMs, h));
}

/** A report asked for and not read yet: its id, when it was asked, and its document once Amazon has made it. */
export interface PendingReport { id: string; at: number; doc?: string }

/** invReport_: ask once (the id is kept in `holder[key]`, then `save`d), then poll every 15 s until `until`. The text; null
 *  when Amazon is still making it at `until` (asked again next run, the same report); throws when it ends FATAL /
 *  CANCELLED (with Amazon's reason when its report document gives one) or is not ready after 45 minutes. */
export async function reportText(d: AmazonReadDeps, b: Brand, holder: Partial<Record<string, PendingReport>>, key: string,
  reportType: string, now: () => number, until: number, save: () => Promise<void>): Promise<string | null> {
  const R = '/reports/2021-06-30/';
  let r = holder[key];
  if (!r) {
    const c = await d.sp.spRetry_<J>(b, R + 'reports', 'post', { reportType, marketplaceIds: [d.sp.marketplaceId_(b)] });
    if (!c?.reportId) throw new Error(reportType + ': createReport answered no reportId');
    r = holder[key] = { id: String(c.reportId), at: now() };
    await save();
  }
  while (!r.doc) {
    if (now() >= until) {
      if (now() - r.at > REPORT_MAX_MS) { delete holder[key]; await save(); throw new Error(reportType + ' not ready after 45 minutes'); }
      return null;
    }
    await d.sleep(POLL_MS);
    const g = await d.sp.spRetry_<J>(b, R + 'reports/' + r.id, 'get');
    if (g?.processingStatus === 'DONE') { r.doc = String(g.reportDocumentId); await save(); break; }
    if (g?.processingStatus === 'FATAL' || g?.processingStatus === 'CANCELLED') {
      delete holder[key]; await save();
      const why = g.reportDocumentId ? await download(d, b, String(g.reportDocumentId)).then(t => t.replace(/\s+/g, ' ').trim().slice(0, 300), () => '') : '';
      throw new Error(reportType + ' ended ' + g.processingStatus + (why ? ': ' + why : ''));
    }
  }
  return download(d, b, r.doc);
}

/** getReportDocument, then the file (unzipped when Amazon says GZIP). The link is never logged. */
async function download(d: AmazonReadDeps, b: Brand, docId: string): Promise<string> {
  const doc = await d.sp.spRetry_<J>(b, '/reports/2021-06-30/documents/' + docId, 'get');
  if (!doc?.url) throw new Error('getReportDocument answered no download link');
  const resp = await urlFetch(String(doc.url), { muteHttpExceptions: true, timeoutMs: 300_000 }, d.fetch);
  if (resp.getResponseCode() >= 300) throw new Error('the report download answered ' + resp.getResponseCode());
  let blob = resp.getBlob();
  if (doc.compressionAlgorithm === 'GZIP') blob = ungzip(blob);
  return blob.getDataAsString('UTF-8');
}

/** invTsv_: tab-separated text → one object per line, the header names trimmed and lower case. */
export function invTsv(text: string): Record<string, string | undefined>[] {
  const lines = String(text || '').split(/\r?\n/);
  if (lines.length < 2) return [];
  const h = lines[0]!.split('\t').map(x => x.trim().toLowerCase()), out: Record<string, string | undefined>[] = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const c = lines[i]!.split('\t'), o: Record<string, string | undefined> = {};
    for (let j = 0; j < h.length; j++) o[h[j]!] = c[j];
    out.push(o);
  }
  return out;
}

/** invPick_: the first of these names with a value, else ''. */
export function invPick(o: Record<string, string | undefined>, names: string[]): string {
  for (const n of names) if (o[n] !== undefined && o[n] !== '') return o[n]!;
  return '';
}

/* ---------------- the catalog ---------------- */

/** A listing: [SKU, ASIN, item-name, open-date]. */
type Listing = [string, string, string, string];
/** What the catalogue look-up gives an ASIN: [itemName, brand, image, parent, color, size, category]. */
type Info = [string, string, string, string, string, string, string];

/** Amazon's own resale SKUs (AMZN.GR.… Grade & Resell): "amzn…", the same rule as InvSync.gs's stock set. Not
 *  "Amazon.Found.…": old Sellora's catalog has those (they carry sales of their own). */
export const isAmazonSku = (sku: string) => String(sku).trim().toLowerCase().indexOf('amzn') === 0;

export function parseListings(text: string): Listing[] {
  return invTsv(text).map(r => [invPick(r, ['seller-sku', 'sku']), invPick(r, ['asin1', 'asin']), invPick(r, ['item-name']),
    String(invPick(r, ['open-date']) || '')] as Listing).filter(r => r[0] && !isAmazonSku(r[0]));
}

export function parseFnskus(text: string): Record<string, string> {
  const fn: Record<string, string> = {};
  invTsv(text).forEach(r => { const s = invPick(r, ['sku', 'seller-sku']); if (s) fn[s] = invPick(r, ['fnsku']); });
  return fn;
}

/** One catalogue item → Info (InvSync.gs: the MAIN image else the first; the first parent ASIN; the browse classification
 *  else the product type). */
export function itemInfo(it: J): Info {
  const sum = (it.summaries || [])[0] || {}, ig = (it.images || [])[0];
  let img = '', parent = '';
  if (ig) { (ig.images || []).some((x: J) => { if (x.variant === 'MAIN') { img = x.link; return true; } return false; }); if (!img && (ig.images || []).length) img = ig.images[0].link; }
  (it.relationships || []).forEach((g: J) => { (g.relationships || []).forEach((r: J) => { if (!parent && (r.parentAsins || []).length) parent = r.parentAsins[0]; }); });
  const cat = (sum.browseClassification && sum.browseClassification.displayName) || ((it.productTypes || [])[0] || {}).productType || '';
  return [sum.itemName || '', sum.brand || '', img, parent, sum.color || '', sum.size || '', cat];
}

/** The old row as InvSync.gs's prev[sku]: the 13 columns, '' for nothing. */
const oldRow = (l: CatalogLine): string[] => catalogArray(l).map(v => (v == null ? '' : String(v)));

/** InvSync.gs keep(): a value already held always wins over Amazon's. */
const keep = (old: unknown, api: unknown) => { const m = String(old == null ? '' : old).trim(); return m ? m : String(api == null ? '' : api).trim(); };

/** The ASINs to look up: Amazon gave one, and the old row is missing or has no ImageURL or no ParentASIN. */
export function lookupsNeeded(listings: Listing[], prev: Record<string, string[]>): string[] {
  const need: Record<string, 1> = {};
  listings.forEach(l => { const p = prev[l[0]]; if (l[1] && (!p || !p[6] || !p[3])) need[l[1]] = 1; });
  return Object.keys(need);
}

/** INV_STEPS.cat's rows: one per listing, by SKU. */
export function catalogRows(listings: Listing[], fn: Record<string, string> | null, info: Record<string, Info>, prev: Record<string, string[]>, nowMs: number): unknown[][] {
  return listings.map(l => {
    const p = prev[l[0]] || [], inf = info[l[1]] || [], m = l[3].match(/(\d{4})-(\d{2})-(\d{2})/);
    let type = '';
    if (m) type = (nowMs - Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!)) / DAY <= CAT_NEW_DAYS ? 'New' : 'Old';
    const f = fn ? (fn[l[0]] || '') : (p[2] || '');
    return [l[0], l[1], f || p[2] || '', keep(p[3], inf[3]), keep(p[4], inf[0] || l[2]), keep(p[5], inf[1]), keep(p[6], inf[2]),
      keep(p[7], inf[4]), keep(p[8], inf[5]), keep(p[9], inf[6]), nowMs, type, p[12] || ''];
  }).sort((x, y) => (x[0]! < y[0]! ? -1 : 1));
}

/** The change key of a build: every column but UpdatedAt. */
export function catalogKey(lines: CatalogLine[]): string {
  return createHash('sha1').update(JSON.stringify(lines.map(l => ({ ...l, updated_at: null }))), 'utf8').digest('hex');
}

interface BrandState {
  /** when the last build finished (ms) */
  last?: number;
  /** the change key of what was last written */
  key?: string;
  /** a build in progress: the two reports, the look-ups still to do and what they gave so far */
  r?: Partial<Record<'listings' | 'fnsku', PendingReport>>;
  pending?: string[];
  info?: Record<string, Info>;
}
type State = Partial<Record<Brand, BrandState>>;

export interface CatalogBuild { state: 'built'; lines: CatalogLine[]; dropped: number; details: Record<string, unknown> }

/** One build of a brand's catalog (no write). 'waiting' = Amazon is still making a report, or the look-ups ran out of
 *  time: everything so far is kept in `st` and goes on next run. */
async function build(d: CatalogAmazonDeps, b: Brand, st: BrandState, prevLines: CatalogLine[], now: () => number, until: number,
  save: () => Promise<void>): Promise<CatalogBuild | { state: 'waiting'; why: string }> {
  const r = (st.r ??= {});
  // both reports asked before waiting on either (reads; Amazon makes them side by side)
  for (const [k, type] of [['listings', LISTINGS_REPORT], ['fnsku', FNSKU_REPORT]] as const) {
    if (r[k]) continue;
    try { await reportText(d, b, r, k, type, now, 0, save); } catch (e) { if (k === 'listings') throw e; }
  }
  const t1 = await reportText(d, b, r, 'listings', LISTINGS_REPORT, now, until, save);
  if (t1 === null) return { state: 'waiting', why: 'Amazon is preparing the listings report…' };
  const listings = parseListings(t1);
  let fn: Record<string, string> | null = null, fnErr = '';
  try {
    const t2 = await reportText(d, b, r, 'fnsku', FNSKU_REPORT, now, until, save);
    if (t2 === null) return { state: 'waiting', why: 'Amazon is preparing the FNSKU report…' };
    fn = parseFnskus(t2);
  } catch (e) { fn = null; fnErr = msg(e).slice(0, 200); }

  const prev: Record<string, string[]> = {};
  prevLines.forEach(l => { prev[l.sku] = oldRow(l); });
  if (!st.pending) { st.pending = lookupsNeeded(listings, prev); st.info = {}; await save(); }
  const info = (st.info ??= {});
  const mp = d.sp.marketplaceId_(b);
  let calls = 0;
  while (st.pending.length && now() < until) {
    const batch = st.pending.splice(0, LOOKUP_BATCH);
    let res: J | null = null;
    try {
      res = await d.sp.spRetry_<J>(b, '/catalog/2022-04-01/items?marketplaceIds=' + mp
        + '&identifiersType=ASIN&includedData=summaries,images,relationships,productTypes,attributes&identifiers=' + batch.join(','), 'get');
    } catch { res = null; }   // a failed call: those ASINs get nothing (InvSync.gs)
    calls++;
    ((res && res.items) || []).forEach((it: J) => { info[it.asin] = itemInfo(it); });
    await d.sleep(LOOKUP_PAUSE_MS);
  }
  if (st.pending.length) { await save(); return { state: 'waiting', why: `catalogue details, ${st.pending.length} ASINs left` }; }

  const rows = catalogRows(listings, fn, info, prev, now());
  const { rows: lines, dropped } = catalogForTable(catalogLines(rows, {}));
  const details: Record<string, unknown> = { listings: listings.length, lookups: Object.keys(info).length, lookupCalls: calls };
  if (fnErr) details.fnErr = 'FNSKU report unavailable — old FNSKUs kept: ' + fnErr;
  return { state: 'built', lines, dropped, details };
}

/** The brand's catalog built now, nothing written and nothing kept (the compare on the droplet: `sellora erp-copy --compare`).
 *  Waits for Amazon's reports up to `waitMs`. */
export async function catalogDryRun(d: CatalogAmazonDeps, b: Brand, now: () => number, waitMs: number): Promise<CatalogBuild | { state: 'waiting'; why: string }> {
  checkLogin(d, b);
  return build(d, b, {}, await d.catalog.rows(b), now, now() + waitMs, async () => undefined);
}

export function catalogFromAmazon(d: CatalogAmazonDeps): PartRunner {
  return async (b: Brand, run): Promise<PartRun> => {
    const now = run.now, t0 = now();
    const state = await getJson<State>(d.props, AMAZON_CATALOG_STATE, {});
    const st: BrandState = (state[b] ??= {});
    const save = () => setJson(d.props, AMAZON_CATALOG_STATE, state);
    const res: PartRun = { rows: 0, changed: false, details: {} };
    const det = res.details!;
    const busy = !!(st.r || st.pending);
    if (!run.full && !busy && !slotDue(t0, st.last ?? 0, [CAT_SLOT])) {
      det.same = `built ${st.last ? new Date(st.last).toISOString() : 'never'}; next build after ${CAT_SLOT}:00 Asia/Kolkata`;
      return res;
    }
    checkLogin(d, b);
    const prevLines = await d.catalog.rows(b);
    if (!prevLines.length) {
      throw new Error(`Sellora has no catalog rows for ${b} yet: copy it once with CATALOG_SOURCE=erp-sync (or repl) first — the hand-typed values are only there`);
    }
    let got;
    try {
      got = await build(d, b, st, prevLines, now, Math.min(t0 + CAT_RUN_BUDGET_MS, run.deadline ?? Infinity), save);
    } catch (e) {
      delete st.r; delete st.pending; delete st.info; await save();   // a failed build starts again from the reports
      throw e;
    }
    if (got.state === 'waiting') { det.inProgress = got.why + ' (goes on next hour)'; return res; }
    delete st.r; delete st.pending; delete st.info;
    st.last = now();
    Object.assign(det, got.details);
    if (!got.lines.length) {
      res.keptOld = true; det.keptOld = 'Amazon listed no listings for this brand: the old catalog is kept';
      await save();
      return res;
    }
    const key = catalogKey(got.lines);
    if (!run.full && st.key === key && prevLines.length === got.lines.length) {
      det.same = 'the build is the same as the catalog held';
      await save();
      return res;
    }
    res.rows = await d.catalog.replaceAll(b, got.lines);
    res.changed = true;
    if (got.dropped) det.dropped = got.dropped;
    st.key = key;
    await save();
    d.log?.info({ brand: b, rows: res.rows, ...got.details }, 'catalog from amazon: written');
    return res;
  };
}
