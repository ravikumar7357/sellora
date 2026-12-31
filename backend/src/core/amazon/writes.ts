/* THE ONE SWITCH FOR AMAZON WRITES: AMAZON_WRITES. Every call to SP-API and the Ads API goes through isSpWrite /
 * isAdsWrite before it is sent (core/amazon/client.ts, core/ads/login.ts). A call that CHANGES something at Amazon is
 * refused unless AMAZON_WRITES = 1, with a clear error, and the refusal is logged. Nothing is sent.
 *
 * DENY BY DEFAULT: any method other than GET is a write, EXCEPT the POSTs that only read (listed below, each one checked
 * against every non-GET call in backend/apps-script on 7 Dec 2026) and Amazon's own CHECK of a listing change: the listing
 * PATCH / PUT with mode=VALIDATION_PREVIEW, named in SP_KNOWN_READS (batch 10): exactly that path, and exactly ONE `mode`
 * in the query, equal to VALIDATION_PREVIEW. The same call without it (or with any other mode, or two modes) is a write.
 * So a call nobody has thought about is refused, not sent.
 *
 *   SP-API writes today:  PATCH /listings/… (limg:patch, lfix:patch, lfeed:send) · PUT /listings/… (lcreate:put, lfeed:send)
 *                         POST /feeds/2021-06-30/documents (createFeedDocument) + /feeds (createFeed) (lfeed:send)
 *   Not SP-API, still a write: the feed upload, a PUT of the feed's JSON to the address Amazon hands out
 *                         (createFeedDocument's `url`) — guardAmazonUpload below (lfeed:send).
 *   Ads writes today:     none — every Ads POST in the code asks for a report, lists (/sp/…/list, /portfolios/list), reads the
 *                         change history (/history) or asks for suggested bids and categories (/sp/targets/bid/recommendations,
 *                         /sp/targets/categories/recommendations). */
import { AppError } from '../lib/errors.ts';

/** One listing: /listings/2021-08-01/items/{sellerId}/{sku} (the SKU encoded, as every caller sends it). */
const LISTING_ITEM = /^\/listings\/2021-08-01\/items\/[^/?]+\/[^/?]+(\?|$)/;

/** THE KNOWN READS, by name: Amazon builds or hands back a report, or shows A+ content — nothing on Amazon changes.
 *  Listed (and tested one by one) so a reader never depends on "it happens to be a GET". Batch 7b (7 Dec 2026). */

export const SP_KNOWN_READS: { name: string; method: 'GET' | 'POST' | 'PATCH' | 'PUT'; path: RegExp; mode?: string }[] = [
  { name: 'createReport', method: 'POST', path: /^\/reports\/2021-06-30\/reports(\?|$)/ },
  { name: 'getReport', method: 'GET', path: /^\/reports\/2021-06-30\/reports\/[^/?]+(\?|$)/ },
  { name: 'getReportDocument', method: 'GET', path: /^\/reports\/2021-06-30\/documents\/[^/?]+(\?|$)/ },
  { name: 'searchContentPublishRecords (A+)', method: 'GET', path: /^\/aplus\/2020-11-01\/contentPublishRecords(\?|$)/ },
  // by: lh:aplusdoc (batch 7b); apmTick — one per A+ document a day, includedDataSet=CONTENTS (batch 12b)
  { name: 'getContentDocument (A+)', method: 'GET', path: /^\/aplus\/2020-11-01\/contentDocuments\/[^/?]+(\?|$)/ },
  { name: 'listContentDocumentAsinRelations (A+)', method: 'GET', path: /^\/aplus\/2020-11-01\/contentDocuments\/[^/?]+\/asins(\?|$)/ },
  { name: 'getCatalogItem', method: 'GET', path: /^\/catalog\/2022-04-01\/items\/[^/?]+(\?|$)/ },  // listing:review (batch 7c)
  // batch 3 (research reads: ?asin=, ?children=, ?research=): the catalogue search, the offers and the fee estimate
  // by: Product research (batch 3); kwsTick — the keyword scout's search by product word, with Ridhi's login, up to 3 pages a
  // product type once a week (batch 12c)
  { name: 'searchCatalogItems', method: 'GET', path: /^\/catalog\/2022-04-01\/items(\?|$)/ },        // keywords / up to 20 identifiers
  { name: 'getItemOffers', method: 'GET', path: /^\/products\/pricing\/v0\/items\/[^/?]+\/offers(\?|$)/ },
  { name: 'getMyFeesEstimateForASIN', method: 'POST', path: /^\/products\/fees\/v0\/items\/[^/?]+\/feesEstimate(\?|$)/ },  // Amazon only quotes
  { name: 'getItemOffersBatch', method: 'POST', path: /^\/batches\/products\/pricing\/v0\/itemOffers(\?|$)/ },          // offers for 20 ASINs
  // batch 5 (sales reads: ?live=yoy, ?live=range): the Sales API's order totals by hour / day
  { name: 'getOrderMetrics', method: 'GET', path: /^\/sales\/v1\/orderMetrics(\?|$)/ },
  // batch 10 (limg:patch, lfix:patch, lcreate:put, lfeed:send): one listing read, and Amazon's CHECK of a change — with
  // mode=VALIDATION_PREVIEW Amazon answers what it WOULD do (status, issues) and changes nothing. Only that exact mode.
  { name: 'getListingsItem', method: 'GET', path: LISTING_ITEM },                       // "is this SKU new?" (lcreate, lfeed)
  { name: 'patchListingsItem (mode=VALIDATION_PREVIEW)', method: 'PATCH', path: LISTING_ITEM, mode: 'VALIDATION_PREVIEW' },
  { name: 'putListingsItem (mode=VALIDATION_PREVIEW)', method: 'PUT', path: LISTING_ITEM, mode: 'VALIDATION_PREVIEW' },
  // batch 14 (the reimbursement caches, Vishesh): FBA inbound shipments and their items — Fulfillment Inbound v0, the same
  // reads the ERP's InvSync.gs makes. Listing only: the v0 writes are other paths (PUT /fba/inbound/v0/shipments/{id}, POST
  // /fba/inbound/v0/plans …), still refused.
  { name: 'getShipments', method: 'GET', path: /^\/fba\/inbound\/v0\/shipments(\?|$)/ },
  { name: 'getShipmentItemsByShipmentId', method: 'GET', path: /^\/fba\/inbound\/v0\/shipments\/[^/?]+\/items(\?|$)/ },
  { name: 'getShipmentItems', method: 'GET', path: /^\/fba\/inbound\/v0\/shipmentItems(\?|$)/ },   // the next page of a shipment's items
  // batch 12a-3 (lmTick, Vishesh): up to 20 of a seller's listings by SKU — /listings/2021-08-01/items/{sellerId}?identifiers=…
  // (one listing, …/items/{sellerId}/{sku}, is getListingsItem above; its PATCH / PUT / DELETE stay writes)
  { name: 'searchListingsItems', method: 'GET', path: /^\/listings\/2021-08-01\/items\/[^/?]+(\?|$)/ },
  // batch 12a-5 (lmTick's daily A+ read, Vishesh): every A+ document of a seller, page by page. Only the GET: a POST on the
  // same path is createContentDocument, and stays a write
  { name: 'searchContentDocuments (A+)', method: 'GET', path: /^\/aplus\/2020-11-01\/contentDocuments(\?|$)/ },
  // the hourly copy, STOCK_SOURCE=amazon (core/erp/stock-amazon.ts, 12 Dec): InvSync.gs's inv + ship steps. FBA stock with
  // details, and AWD (Amazon Warehousing and Distribution) stock and inbound shipments — GET only; the AWD POST / PUT paths
  // (createInbound, updateInbound, confirmInbound …) stay writes. (The FBA inbound v0 reads are batch 14's, above.)
  { name: 'getInventorySummaries', method: 'GET', path: /^\/fba\/inventory\/v1\/summaries(\?|$)/ },
  { name: 'listInventory (AWD)', method: 'GET', path: /^\/awd\/2024-05-09\/inventory(\?|$)/ },
  { name: 'listInboundShipments (AWD)', method: 'GET', path: /^\/awd\/2024-05-09\/inboundShipments(\?|$)/ },
  { name: 'getInboundShipment (AWD)', method: 'GET', path: /^\/awd\/2024-05-09\/inboundShipments\/[^/?]+(\?|$)/ },
];

/** True when the call's query has exactly ONE `mode`, written exactly `mode=<want>` (no encoding: `mode=VALIDATION%5FPREVIEW`
 *  is not taken). Any other pair that decodes to the name `mode`, a name that cannot be decoded, or a `#` anywhere (the part
 *  after it is never sent to Amazon) → false: the call counts as a write. */
function onlyMode(path: string, want: string): boolean {
  const i = path.indexOf('?');
  if (i < 0 || path.includes('#')) return false;
  let modes = 0, exact = false;
  for (const kv of path.slice(i + 1).split('&')) {
    const j = kv.indexOf('='), name = j < 0 ? kv : kv.slice(0, j), value = j < 0 ? null : kv.slice(j + 1);
    let decoded: string;
    try { decoded = decodeURIComponent(name.replace(/\+/g, ' ')); } catch { return false; }
    if (decoded !== 'mode' && name !== 'mode') continue;
    modes++;
    exact = name === 'mode' && value === want;
  }
  return modes === 1 && exact;
}

/** The known read this call is, if it is one. */
export function knownRead(method: string, path: string): string | null {
  const m = method.toUpperCase();
  return SP_KNOWN_READS.find(r => r.method === m && r.path.test(path) && (!r.mode || onlyMode(path, r.mode)))?.name ?? null;
}

/** The report types a ported route asks createReport for (createReport is a read whatever the type: Amazon only builds a
 *  file). Listed by name so a test can show each one is sent with AMAZON_WRITES=0. */
export const SP_REPORT_TYPES_READ: { type: string; by: string }[] = [
  { type: 'GET_MERCHANT_LISTINGS_ALL_DATA', by: 'lh:create (batch 7b); lmTick: the All Listings report (batch 12a-2)' },
  { type: 'GET_BRAND_ANALYTICS_SEARCH_QUERY_PERFORMANCE_REPORT', by: 'listing:sqpAsk (batch 7c); liveSnapshotJob: liveAmzTick_ sqp (batch 11b-4)' },
  { type: 'GET_BRAND_ANALYTICS_SEARCH_TERMS_REPORT', by: 'baCreate_ type terms (batch 7c helper)' },
  { type: 'GET_BRAND_ANALYTICS_MARKET_BASKET_REPORT', by: 'listing:basketAsk (batch 7c); liveSnapshotJob: liveAmzTick_ bask (batch 11b-4)' },
  { type: 'GET_FBA_INVENTORY_PLANNING_DATA', by: 'age:create (batch 4); liveSnapshotJob: liveAmzTick_ age (batch 11b-4); lmTick: the FBA stock report (batch 12a-2)' },
  { type: 'GET_SALES_AND_TRAFFIC_REPORT', by: 'traffic:create (batch 6); the nightly sessions step (batch 13a); matchTick: Business Reports by date, matchBiz (batch 13c); liveSnapshotJob: liveAmzTick_ tr / trLy (batch 11b-4)' },
  { type: 'GET_FBA_REIMBURSEMENTS_DATA', by: 'the reimbPaid job (batch 14)' },
  { type: 'GET_LEDGER_DETAIL_VIEW_DATA', by: 'the reimbLedger job (batch 14)' },
  { type: 'GET_MERCHANTS_LISTINGS_FYP_REPORT', by: 'lmTick: the Suppressed listings report (batch 12a-2)' },
  { type: 'GET_FLAT_FILE_ALL_ORDERS_DATA_BY_ORDER_DATE_GENERAL', by: 'the hourly copy, ORDERS_SOURCE=amazon: Sellora\'s own orders pull (core/erp/orders-amazon.ts, 12 Dec)' },
  // GET_MERCHANT_LISTINGS_ALL_DATA (first line) is also asked by the hourly copy, CATALOG_SOURCE=amazon (core/erp/catalog-amazon.ts)
  { type: 'GET_FBA_MYI_UNSUPPRESSED_INVENTORY_DATA', by: 'the hourly copy, CATALOG_SOURCE=amazon: the FNSKUs of Sellora\'s own catalog (core/erp/catalog-amazon.ts, 12 Dec)' },
];

/** THE KNOWN ADS READS, by name (batch 6, 8 Dec 2026): the Ads API calls the ported ads routes make. isAdsWrite already
 *  lets each one through (a GET, or a POST in ADS_READ_POSTS) and does NOT read this list: it is here so every Ads read
 *  is named and tested one by one, as SP_KNOWN_READS. */
export const ADS_KNOWN_READS: { name: string; method: 'GET' | 'POST'; path: RegExp }[] = [
  { name: 'listProfiles', method: 'GET', path: /^\/v2\/profiles(\?|$)/ },                         // ads:profiles, adsProfileId_
  { name: 'createAsyncReport', method: 'POST', path: /^\/reporting\/reports(\?|$)/ },             // ads:ppcCreate, ads:ppcRange
  { name: 'getAsyncReport', method: 'GET', path: /^\/reporting\/reports\/[^/?]+(\?|$)/ },         // ads:ppcStatus, ads:ppcFetch
  // batch 13a (the nightly's ad on/off letters, SearchTerms.gs adStateOf_): Sponsored Products LISTS — a POST that only lists
  { name: 'listSponsoredProductsProductAds', method: 'POST', path: /^\/sp\/productAds\/list(\?|$)/ },
  { name: 'listSponsoredProductsAdGroups', method: 'POST', path: /^\/sp\/adGroups\/list(\?|$)/ },
  { name: 'listSponsoredProductsCampaigns', method: 'POST', path: /^\/sp\/campaigns\/list(\?|$)/ },
  // batch 13d (entTick, AdsEntities.gs: adEntities — also reads the campaigns and ad groups lists above)
  { name: 'listSponsoredProductsKeywords', method: 'POST', path: /^\/sp\/keywords\/list(\?|$)/ },
  { name: 'listSponsoredProductsTargetingClauses', method: 'POST', path: /^\/sp\/targets\/list(\?|$)/ },
  { name: 'listSponsoredProductsNegativeKeywords', method: 'POST', path: /^\/sp\/negativeKeywords\/list(\?|$)/ },
  { name: 'listSponsoredProductsCampaignNegativeKeywords', method: 'POST', path: /^\/sp\/campaignNegativeKeywords\/list(\?|$)/ },
  { name: 'listSponsoredProductsNegativeTargetingClauses', method: 'POST', path: /^\/sp\/negativeTargets\/list(\?|$)/ },
  { name: 'listSponsoredProductsCampaignNegativeTargetingClauses', method: 'POST', path: /^\/sp\/campaignNegativeTargets\/list(\?|$)/ },
  // UI 5 (Campaigns page, Vishesh, 17 Dec 2026): entTick also reads the portfolio names into adPortfolios. Amazon Ads API v3
  // ListPortfolios: POST /portfolios/list, media type application/vnd.spPortfolio.v3+json — it only lists. Creating or changing
  // a portfolio (POST / PUT /portfolios) stays a write.
  { name: 'listPortfolios', method: 'POST', path: /^\/portfolios\/list(\?|$)/ },
  // the Campaign builder's Full way (Vishesh, 31 Dec 2026): what Amazon would bid for a keyword or an automatic group of an ad group that does not exist yet. "Theme-based bid
  // recommendations", POST /sp/targets/bid/recommendations: the POST carries only the question, and the answer is a list of figures. Creating or changing a target is another path (POST / PUT /sp/targets).
  { name: 'getThemeBasedBidRecommendation', method: 'POST', path: /^\/sp\/targets\/bid\/recommendations(\?|$)/ },
  // … and the categories Amazon suggests for these products, to target: the same kind of question.
  { name: 'getCategoryRecommendationsForASINs', method: 'POST', path: /^\/sp\/targets\/categories\/recommendations(\?|$)/ },
  // the timer changes (Vishesh, 26 Dec 2026): Amazon's own record of what was changed in the ads. Amazon Ads API "Change history",
  // POST /history: the POST carries only the question (which campaigns, from when to when). It has no other method and no other path.
  { name: 'getHistory', method: 'POST', path: /^\/history(\?|$)/ },
];

/** The known Ads read this call is, if it is one. */
export function knownAdsRead(method: string, path: string): string | null {
  const m = method.toUpperCase();
  return ADS_KNOWN_READS.find(r => r.method === m && r.path.test(path))?.name ?? null;
}

/** The Ads v3 report types a ported route asks createAsyncReport for (a read whatever the type: Amazon only builds a file). */
export const ADS_REPORT_TYPES_READ: { type: string; by: string }[] = [
  { type: 'spAdvertisedProduct', by: 'ads:ppcCreate (SUMMARY), ads:ppcRange (DAILY) (batch 6); the nightly adsAsk step: PPC and ad groups (batch 13a); v2 adsAsk/adsGet: PPC with ad units, ppcwu-/ppcwur- (batch 13b); adproducts: agD7, agD14, agD60' },
  { type: 'spSearchTerm', by: 'the nightly adsAsk step: search terms (batch 13a); decTick: stSettled, stRecent (batch 13d); windows: stD14, stD60; periods: stLastWeek, stMonth' },
  { type: 'spTargeting', by: 'the nightly adsAsk step: targeting (batch 13a); decTick: tgtSettled, tgtRecent (batch 13d); windows: tgtD14, tgtD60; periods: tgtLastWeek, tgtMonth' },
  { type: 'spCampaigns', by: 'the nightly adsAsk step: placement (batch 13a); matchTick: Sponsored Products per day, matchAds (batch 13c); decTick: plcSettled, plcRecent (batch 13d); windows: plcD14, plcD60; periods: plcLastWeek, plcMonth; budgets: adBudgets, adCampDays; liveSnapshotJob: liveAdsTick_, liveAdsBackTick_ (batch 11b-2)' },
  { type: 'sbCampaigns', by: 'matchTick: Sponsored Brands per day, matchAds (batch 13c); liveSnapshotJob: liveAdsTick_, liveAdsBackTick_ (batch 11b-2)' },
  { type: 'sdCampaigns', by: 'matchTick: Sponsored Display per day, matchAds (batch 13c); liveSnapshotJob: liveAdsTick_, liveAdsBackTick_ (batch 11b-2)' },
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
  /^\/portfolios\/list(\?|$)/,                                      // ListPortfolios (v3): a POST that only lists (UI 5)
  /^\/history(\?|$)/,                                               // the change history: a POST that only asks (timer changes)
  /^\/sp\/targets\/bid\/recommendations(\?|$)/,                       // suggested bids: a POST that only asks (the Campaign builder)
  /^\/sp\/targets\/categories\/recommendations(\?|$)/,                // suggested categories: the same
];

const pathOnly = (p: string) => { const i = p.indexOf('?'); return i < 0 ? p : p.slice(0, i); };

/** True when this SP-API call would change something at Amazon. */
export function isSpWrite(method: string, path: string): boolean {
  const m = method.toUpperCase(), p = path.startsWith('http') ? new URL(path).pathname + new URL(path).search : path;
  if (knownRead(m, p)) return false;
  if (m === 'GET' || m === 'HEAD') return false;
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

/** THE FEED UPLOAD (lfeed:send, more than 20 rows): the feed's JSON PUT to the address createFeedDocument handed out. It is
 *  not an SP-API call, so guardAmazonWrite never sees it: always a write (it is what Amazon will apply), refused unless
 *  AMAZON_WRITES = 1. The address's query (Amazon's signature) is never logged or shown. */
export function guardAmazonUpload(on: boolean, url: string, log?: WriteGuardLog): void {
  if (on) return;
  log?.warn({ api: 'Feed upload', method: 'PUT', path: pathOnly(url) }, 'Amazon write refused: AMAZON_WRITES is not 1');
  throw new AmazonWritesOffError('Feed upload', 'PUT', url);
}
