# Today's Sellora backend (Apps Script) — a copy, for reference

These are **copies** of the Apps Script files that run Sellora today, taken from `ridhi-apps/Pricing-API` at the
commit named in `../../frontend/SYNCED-FROM.txt`. **Nothing here is live.** The live code is the Apps Script project that
Umesh pushes from ridhi-apps; that project is shared by Sellora **and the ERP**.

What this folder is for:
1. **Porting.** When a module moves to the new backend (`backend/src/modules/<module>`), its old code is read from here.
2. **Sellora's own Apps Script project (later, optional).** If we give Sellora its own project before the Node backend is
   ready, it starts from these files.

## Rules
- **No `.clasp.json` here, on purpose.** The one in ridhi-apps points at the live project shared with the ERP;
  `clasp push` replaces that whole project. Never push from this folder to it.
- **Before porting a file, compare it with the live code.** The repository copy of `Code.gs` is known to differ from the
  live one: ask Umesh for a `clasp pull` of the live project first.
- **No keys in files.** Keys live in Script Properties (today) and in the server's secret store (new backend).

## What is here
- **Sellora's files (40):** Ads (`AdsApi`, `AdsDecide`, `AdsEntities`, `WideTest`, `WeeklyPpc`, `SearchTerms`,
  `V2Ads`, `V2Merge`, `V2Nightly`, `V2Orders`, `V2Test`), Listing (`Listing*`, `AplusModules`, `FixStatus`,
  `KeywordScout`, `MarketBasket`, `SkuPictures`), Sales (`Sales*`, `AmazonMatch`, `BrandAnalytics`, `Returns`),
  Research (`Research`, `Lookups`), Inventory (`InventoryAge`), and the plumbing (`Code` — the router, `SpApi`,
  `Nightly`, `Notifications`, `Setup`, `appsscript.json`).
- **`shared-with-erp/` (7):** ERP files that Sellora's code calls into. Sellora needs only these functions from them:

  | File | Functions Sellora uses | Called from |
  |---|---|---|
  | `MailPo.gs` | `json_` (the JSON answer helper) | Code, ListingAI, ListingCreate, ListingFeed, SalesAI |
  | `FriBooks.gs` | `bookOpen_` (opens the inventory / orders workbooks) | InventoryAge, Research, SalesAnalysis, SalesLive, SkuPictures, V2Orders, V2Test, WeeklyPpc |
  | `InvSync.gs` | `invReadSet_` | SalesLive |
  | `Shopify.gs` | `setShopBrand_`, `shopifyToken_`, `shopifyStore_`, `shopifyGet_`, `shopifyNextPageInfo_`, `shopifyDaily_`, `shopifyOrders_` | Code, Nightly, SalesLive, SearchTerms, WeeklyPpc |
  | `ShopifySkuSales.gs` | `shopifySkuSales_`, `shopifyStock_`, `shopifySkuList_` | Code, Nightly |
  | `ShopifyCache.gs` | `shopCacheNow_` | Code |
  | `OrderAudits.gs` | `weeklyAudit` | Nightly |

- **Not copied (ERP only):** `CreatorOrders`, `CreatorProbe`, `Mcf`, `McfTrack`, `ReplSnap`, `SbMirror`, `SupaJob`.
  `Code.gs` still routes a few ERP requests to them (creator orders, MCF, PO mail, the inventory app); in a
  Sellora-only project those routes are removed from the router.
