/* SP-API RATE LIMITS per operation: requests per second (rate) and how many may go at once after a quiet spell (burst).
 * EVERY SP-API operation the backend calls is here, once, with Amazon's default for one selling account (so per brand) and
 * the page of Amazon's docs it comes from (read on 25 Dec 2026). test/amazon-limits.test.ts reads the code and fails when a
 * call has no entry. Amazon can change them, or give an account others (the x-amzn-RateLimit-Limit header it answers with).
 *
 * WHERE AMAZON'S PAGES DISAGREE, THE LOWER NUMBER IS HERE. An operation's own page says a burst of 10 for getListingsItem,
 * putListingsItem and getDefinitionsProductType; the API's rate limits page (/docs/…-rate-limits) says 5.
 * An operation not listed gets DEFAULT_LIMIT, which is deliberately slow. */

export interface Limit { rate: number; burst: number }

export const DEFAULT_LIMIT: Limit = { rate: 0.5, burst: 1 };

export const SP_LIMITS: Record<string, Limit> = {
  // Catalog Items 2022-04-01
  getCatalogItem: { rate: 2, burst: 2 },                      // https://developer-docs.amazon/sp-api/docs/catalog-items-api-rate-limits
  searchCatalogItems: { rate: 2, burst: 2 },                  // https://developer-docs.amazon/sp-api/docs/catalog-items-api-rate-limits
  // Product Pricing v0, Product Fees v0
  getItemOffers: { rate: 0.5, burst: 1 },                     // https://developer-docs.amazon/sp-api/reference/getitemoffers
  getItemOffersBatch: { rate: 0.1, burst: 1 },                // https://developer-docs.amazon/sp-api/reference/getitemoffersbatch
  getMyFeesEstimateForASIN: { rate: 1, burst: 2 },            // https://developer-docs.amazon/sp-api/reference/getmyfeesestimateforasin
  // Listings Items 2021-08-01
  searchListingsItems: { rate: 5, burst: 5 },                 // https://developer-docs.amazon/sp-api/docs/listings-items-api-rate-limits
  getListingsItem: { rate: 5, burst: 5 },                     // https://developer-docs.amazon/sp-api/docs/listings-items-api-rate-limits
  patchListingsItem: { rate: 5, burst: 5 },                   // https://developer-docs.amazon/sp-api/docs/listings-items-api-rate-limits
  putListingsItem: { rate: 5, burst: 5 },                     // https://developer-docs.amazon/sp-api/docs/listings-items-api-rate-limits
  // Product Type Definitions 2020-09-01
  getDefinitionsProductType: { rate: 5, burst: 5 },           // https://developer-docs.amazon/sp-api/docs/product-type-definitions-api-rate-limits
  // Reports 2021-06-30
  createReport: { rate: 0.0167, burst: 15 },                  // https://developer-docs.amazon/sp-api/reference/createreport
  getReport: { rate: 2, burst: 15 },                          // https://developer-docs.amazon/sp-api/reference/getreport
  getReportDocument: { rate: 0.0167, burst: 15 },             // https://developer-docs.amazon/sp-api/reference/getreportdocument
  // Feeds 2021-06-30. The same page: a JSON_LISTINGS_FEED (the feed the backend sends) also has its own limit, 5 feeds per
  // account per 5 minutes. A rate and a burst per operation cannot say that: look at it before AMAZON_LIMITER=on
  // where AMAZON_WRITES=1 (a feed is a change: with AMAZON_WRITES=0 none is sent).
  createFeedDocument: { rate: 0.5, burst: 15 },               // https://developer-docs.amazon/sp-api/docs/feeds-api-rate-limits
  createFeed: { rate: 0.0083, burst: 15 },                    // https://developer-docs.amazon/sp-api/docs/feeds-api-rate-limits
  getFeed: { rate: 2, burst: 15 },                            // https://developer-docs.amazon/sp-api/docs/feeds-api-rate-limits
  getFeedDocument: { rate: 0.0222, burst: 10 },               // https://developer-docs.amazon/sp-api/docs/feeds-api-rate-limits
  // Sales v1
  getOrderMetrics: { rate: 0.5, burst: 15 },                  // https://developer-docs.amazon/sp-api/reference/getordermetrics
  // FBA Inventory v1
  getInventorySummaries: { rate: 2, burst: 2 },               // https://developer-docs.amazon/sp-api/reference/getinventorysummaries
  // Fulfillment Inbound v0
  getShipments: { rate: 2, burst: 30 },                       // https://developer-docs.amazon/sp-api/docs/fulfillment-inbound-api-rate-limits
  getShipmentItemsByShipmentId: { rate: 2, burst: 30 },       // https://developer-docs.amazon/sp-api/docs/fulfillment-inbound-api-rate-limits
  getShipmentItems: { rate: 2, burst: 30 },                   // https://developer-docs.amazon/sp-api/docs/fulfillment-inbound-api-rate-limits
  // Amazon Warehousing and Distribution (AWD) 2024-05-09
  listInventory: { rate: 2, burst: 2 },                       // https://developer-docs.amazon/sp-api/reference/listinventory
  listInboundShipments: { rate: 1, burst: 1 },                // https://developer-docs.amazon/sp-api/reference/listinboundshipments
  getInboundShipment: { rate: 2, burst: 2 },                  // https://developer-docs.amazon/sp-api/reference/getinboundshipment
  // A+ Content 2020-11-01 (its rate limits page has higher rates, 15 to 20, and no burst: the lower ones are kept)
  searchContentDocuments: { rate: 10, burst: 10 },            // https://developer-docs.amazon/sp-api/reference/searchcontentdocuments
  getContentDocument: { rate: 10, burst: 10 },                // https://developer-docs.amazon/sp-api/reference/getcontentdocument
  listContentDocumentAsinRelations: { rate: 10, burst: 10 },  // https://developer-docs.amazon/sp-api/reference/listcontentdocumentasinrelations
  searchContentPublishRecords: { rate: 10, burst: 10 },       // https://developer-docs.amazon/sp-api/reference/searchcontentpublishrecords
};

export const limitOf = (operation: string): Limit => SP_LIMITS[operation] ?? DEFAULT_LIMIT;
