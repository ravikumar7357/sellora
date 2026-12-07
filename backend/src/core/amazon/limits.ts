/* SP-API RATE LIMITS per operation: requests per second (rate) and how many may go at once after a quiet spell (burst).
 * Amazon's published defaults for the operations Pricing-API calls today. They are per selling account (so per brand)
 * and Amazon can change them: CHECK EACH ONE against Amazon's docs (and the x-amzn-RateLimit-Limit header it answers
 * with) when the route that uses it is ported. An operation not listed gets DEFAULT_LIMIT, which is deliberately slow. */

export interface Limit { rate: number; burst: number }

export const DEFAULT_LIMIT: Limit = { rate: 0.5, burst: 1 };

export const SP_LIMITS: Record<string, Limit> = {
  // Catalog Items 2022-04-01 (Lookups.gs, Research.gs, ListingImages.gs, ListingFix.gs ?lfix=cat)
  getCatalogItem: { rate: 2, burst: 2 },
  searchCatalogItems: { rate: 2, burst: 2 },
  // Product Pricing / Fees (Lookups.gs)
  getItemOffers: { rate: 0.5, burst: 1 },
  getMyFeesEstimateForASIN: { rate: 1, burst: 2 },
  // Listings Items 2021-08-01 (ListingFix.gs, ListingImages.gs, ListingCreate.gs)
  getListingsItem: { rate: 5, burst: 10 },
  patchListingsItem: { rate: 5, burst: 5 },
  putListingsItem: { rate: 5, burst: 10 },
  // Product Type Definitions (ListingFix.gs ?lfix=schema)
  getDefinitionsProductType: { rate: 5, burst: 10 },
  // Reports 2021-06-30 (ListingHealth.gs, InventoryAge.gs, BrandAnalytics.gs, WeeklyPpc.gs traffic, MarketBasket.gs)
  createReport: { rate: 0.0167, burst: 15 },
  getReport: { rate: 2, burst: 15 },
  getReportDocument: { rate: 0.0167, burst: 15 },
  // Feeds 2021-06-30 (ListingFeed.gs)
  createFeedDocument: { rate: 0.5, burst: 15 },
  createFeed: { rate: 0.0083, burst: 15 },
  getFeed: { rate: 2, burst: 15 },
  // Sales (SalesLive.gs)
  getOrderMetrics: { rate: 0.5, burst: 15 },
  // FBA Inventory (Nightly.gs stock)
  getInventorySummaries: { rate: 2, burst: 2 },
  // A+ Content (ListingHealth.gs / ListingMatch.gs)
  searchContentDocuments: { rate: 10, burst: 10 },
  getContentDocument: { rate: 10, burst: 10 },
  listContentDocumentAsinRelations: { rate: 10, burst: 10 },
  searchContentPublishRecords: { rate: 10, burst: 10 },
};

export const limitOf = (operation: string): Limit => SP_LIMITS[operation] ?? DEFAULT_LIMIT;
