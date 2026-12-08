/* THE ONE SWITCH FOR AMAZON WRITES: AMAZON_WRITES. Every call to SP-API and the Ads API goes through isSpWrite /
 * isAdsWrite before it is sent (core/amazon/client.ts, core/ads/login.ts). A call that CHANGES something at Amazon is
 * refused unless AMAZON_WRITES = 1, with a clear error, and the refusal is logged. Nothing is sent.
 *
 * DENY BY DEFAULT: any method other than GET is a write, EXCEPT the POSTs that only read (listed below, each one checked
 * against every non-GET call in backend/apps-script on 7 Dec 2026) and a listing PUT / PATCH with mode=VALIDATION_PREVIEW
 * (Amazon's own check: nothing changes). So a call nobody has thought about is refused, not sent.
 *
 *   SP-API writes today:  PATCH /listings/… (limg:patch, lfix:patch) · PUT /listings/… (lcreate:put)
 *                         POST /feeds/2021-06-30/documents + /feeds (lfeed:send)
 *   Ads writes today:     none — every Ads POST in the code asks for a report or lists (/sp/…/list). */
import { AppError } from '../lib/errors.ts';

/** THE KNOWN READS, by name: Amazon builds or hands back a report, or shows A+ content — nothing on Amazon changes.
 *  Listed (and tested one by one) so a reader never depends on "it happens to be a GET". Batch 7b (7 Dec 2026). */
export const SP_KNOWN_READS: { name: string; method: 'GET' | 'POST'; path: RegExp }[] = [
  { name: 'createReport', method: 'POST', path: /^\/reports\/2021-06-30\/reports(\?|$)/ },
  { name: 'getReport', method: 'GET', path: /^\/reports\/2021-06-30\/reports\/[^/?]+(\?|$)/ },
  { name: 'getReportDocument', method: 'GET', path: /^\/reports\/2021-06-30\/documents\/[^/?]+(\?|$)/ },
  { name: 'searchContentPublishRecords (A+)', method: 'GET', path: /^\/aplus\/2020-11-01\/contentPublishRecords(\?|$)/ },
  { name: 'getContentDocument (A+)', method: 'GET', path: /^\/aplus\/2020-11-01\/contentDocuments\/[^/?]+(\?|$)/ },
  { name: 'listContentDocumentAsinRelations (A+)', method: 'GET', path: /^\/aplus\/2020-11-01\/contentDocuments\/[^/?]+\/asins(\?|$)/ },
  { name: 'getCatalogItem', method: 'GET', path: /^\/catalog\/2022-04-01\/items\/[^/?]+(\?|$)/ },  // listing:review (batch 7c)
  // batch 3 (research reads: ?asin=, ?children=, ?research=): the catalogue search, the offers and the fee estimate
  { name: 'searchCatalogItems', method: 'GET', path: /^\/catalog\/2022-04-01\/items(\?|$)/ },        // keywords / up to 20 identifiers
  { name: 'getItemOffers', method: 'GET', path: /^\/products\/pricing\/v0\/items\/[^/?]+\/offers(\?|$)/ },
  { name: 'getMyFeesEstimateForASIN', method: 'POST', path: /^\/products\/fees\/v0\/items\/[^/?]+\/feesEstimate(\?|$)/ },  // Amazon only quotes
  { name: 'getItemOffersBatch', method: 'POST', path: /^\/batches\/products\/pricing\/v0\/itemOffers(\?|$)/ },          // offers for 20 ASINs
  // batch 5 (sales reads: ?live=yoy, ?live=range): the Sales API's order totals by hour / day
  { name: 'getOrderMetrics', method: 'GET', path: /^\/sales\/v1\/orderMetrics(\?|$)/ },
];

/** The known read this call is, if it is one. */
export function knownRead(method: string, path: string): string | null {
  const m = method.toUpperCase();
  return SP_KNOWN_READS.find(r => r.method === m && r.path.test(path))?.name ?? null;
}

/** The report types a ported route asks createReport for (createReport is a read whatever the type: Amazon only builds a
 *  file). Listed by name so a test can show each one is sent with AMAZON_WRITES=0. */
export const SP_REPORT_TYPES_READ: { type: string; by: string }[] = [
  { type: 'GET_MERCHANT_LISTINGS_ALL_DATA', by: 'lh:create (batch 7b)' },
  { type: 'GET_BRAND_ANALYTICS_SEARCH_QUERY_PERFORMANCE_REPORT', by: 'listing:sqpAsk (batch 7c)' },
  { type: 'GET_BRAND_ANALYTICS_SEARCH_TERMS_REPORT', by: 'baCreate_ type terms (batch 7c helper)' },
  { type: 'GET_BRAND_ANALYTICS_MARKET_BASKET_REPORT', by: 'listing:basketAsk (batch 7c)' },
  { type: 'GET_FBA_INVENTORY_PLANNING_DATA', by: 'age:create (batch 4)' },
  { type: 'GET_SALES_AND_TRAFFIC_REPORT', by: 'traffic:create (batch 6)' },
];

/** THE KNOWN ADS READS, by name (batch 6, 8 Dec 2026): the Ads API calls the ported ads routes make. isAdsWrite already
 *  lets each one through (a GET, or a POST in ADS_READ_POSTS) and does NOT read this list: it is here so every Ads read
 *  is named and tested one by one, as SP_KNOWN_READS. */
export const ADS_KNOWN_READS: { name: string; method: 'GET' | 'POST'; path: RegExp }[] = [
  { name: 'listProfiles', method: 'GET', path: /^\/v2\/profiles(\?|$)/ },                         // ads:profiles, adsProfileId_
  { name: 'createAsyncReport', method: 'POST', path: /^\/reporting\/reports(\?|$)/ },             // ads:ppcCreate, ads:ppcRange
  { name: 'getAsyncReport', method: 'GET', path: /^\/reporting\/reports\/[^/?]+(\?|$)/ },         // ads:ppcStatus, ads:ppcFetch
];

/** The known Ads read this call is, if it is one. */
export function knownAdsRead(method: string, path: string): string | null {
  const m = method.toUpperCase();
  return ADS_KNOWN_READS.find(r => r.method === m && r.path.test(path))?.name ?? null;
}

/** The Ads v3 report types a ported route asks createAsyncReport for (a read whatever the type: Amazon only builds a file). */
export const ADS_REPORT_TYPES_READ: { type: string; by: string }[] = [
  { type: 'spAdvertisedProduct', by: 'ads:ppcCreate (SUMMARY), ads:ppcRange (DAILY) (batch 6)' },
];

const SP_READ_POSTS: RegExp[] = [
  /^\/products\/fees\/v0\/(items|listings)\/[^/]+\/feesEstimate(\?|$)/, // a fee estimate (Lookups.gs, ListingImages.gs)
  /^\/products\/fees\/v0\/feesEstimate(\?|$)/,
  /^\/batches\/products\/pricing\/v0\/(itemOffers|listingOffers)(\?|$)/, // offers for many ASINs (Research.gs)
  /^\/aplus\/2020-11-01\/contentAsinValidations(\?|$)/,              // A+ validation only
];

const ADS_READ_POSTS: RegExp[] = [
  /^\/reporting\/reports(\?|$)/,                                     // v3 report request
  /^\/(sp|sb|sd)\/[A-Za-z]+\/list(\?|$)/,                            // /sp/campaigns/list … (POST that only lists)
  /^\/(sp|sb|sd)\/[A-Za-z]+\/[A-Za-z]+\/list(\?|$)/,
];

const pathOnly = (p: string) => { const i = p.indexOf('?'); return i < 0 ? p : p.slice(0, i); };

/** True when this SP-API call would change something at Amazon. */
export function isSpWrite(method: string, path: string): boolean {
  const m = method.toUpperCase(), p = path.startsWith('http') ? new URL(path).pathname + new URL(path).search : path;
  if (knownRead(m, p)) return false;
  if (m === 'GET' || m === 'HEAD') return false;
  if ((m === 'PUT' || m === 'PATCH') && /^\/listings\//.test(p) && /[?&]mode=VALIDATION_PREVIEW(&|$)/.test(p)) return false;
  if (m === 'POST' && SP_READ_POSTS.some(r => r.test(pathOnly(p)) || r.test(p))) return false;
  return true;
}

/** True when this Ads API call would change something at Amazon (a campaign, a bid, a keyword …). */
export function isAdsWrite(method: string, path: string): boolean {
  const m = method.toUpperCase();
  if (m === 'GET' || m === 'HEAD') return false;
  if (m === 'POST' && ADS_READ_POSTS.some(r => r.test(path))) return false;
  return true;
}

export class AmazonWritesOffError extends AppError {
  constructor(api: string, method: string, path: string) {
    super(`Amazon writes are off on this server (AMAZON_WRITES is not 1): ${api} ${method.toUpperCase()} ${pathOnly(path)} was not sent.`,
      { code: 'amazon_writes_off' });
    this.name = 'AmazonWritesOffError';
  }
}

export interface WriteGuardLog { warn(o: object, msg: string): void }

/** Throws AmazonWritesOffError (and logs it) when a write is asked for and AMAZON_WRITES ≠ 1. */
export function guardAmazonWrite(api: 'SP-API' | 'Ads API', on: boolean, method: string, path: string, log?: WriteGuardLog): void {
  const write = api === 'SP-API' ? isSpWrite(method, path) : isAdsWrite(method, path);
  if (!write || on) return;
  log?.warn({ api, method: method.toUpperCase(), path: pathOnly(path) }, 'Amazon write refused: AMAZON_WRITES is not 1');
  throw new AmazonWritesOffError(api, method, path);
}
