# Module: research — owner Vansh

The Research screens: By Amazon Link, New Product, Product Research, Keywords (DataDive). **Batch 3 (7 Dec 2026): all
four routes are built here and SHADOW.** The pages still call Apps Script (`frontend/config/backend.js` is not switched);
`tools/parity.ts --examples batch-3` compares the two.

| Route | What it answers | Apps Script | Here | Status |
|---|---|---|---|---|
| `asin` (the default: `?asin=<ASIN or link>[&price=]`) | catalogue facts, offers, Amazon's FBA fee estimate at that price | Lookups.gs + Code.gs:322–342 | `lookups.ts` | SHADOW |
| `children` (`?children=<ASIN or link>`) | the variation family: each child's title, colour, size, price, BSR and **your own** 30-day sales | exploreChildren_ (Research.gs) | `children.ts` | SHADOW |
| `research` (`?research=<keywords>&count=&fo=&fi=`) | catalogue keyword search: brand, size, pack, materials, weight, price, BSR, family size, estimated sales | researchProducts_ (Research.gs) | `research.ts` | SHADOW |
| `dd` (`?dd=/v1/…`) | one DataDive read, with the server's `DD_API_KEY` | ddProxy_ (Research.gs) | `datadive.ts` | SHADOW |

Other files:
- `plumbing.ts`: the services these routes use, and `BRAND` (see below).
- `prices.ts` (ported in 7a for `lfix:comp`): `pricesForAsins_`. Batch 3 adds the optional `dbg` box and `priceErrMsg_`.

## Where the data comes from
- **Amazon (reads only):** these calls are on the read-only list in `core/amazon/writes.ts`, each with a test:
  - `getCatalogItem`
  - `searchCatalogItems` (keyword search, and up to 20 ASINs at once)
  - `getItemOffers`
  - `getMyFeesEstimateForASIN` (a POST that only quotes)
  - `getItemOffersBatch` (a POST that only reads)
- **Orders:** `children` reads your own 30-day sales with `sales30ByAsin_` (`listing/sales30.ts`), through `bookOpen_`. That
  is Sellora's hourly copy of the ERP's orders, from both brands, as Research.gs does. With no database settings, the
  family still answers, with `qty30`/`amt30` = `null`.
- **Catalog table:** not read. The family comes from Amazon's catalogue, as in Apps Script.
- **DataDive:** `DD_API_KEY` (a setting on the droplet). It is sent in the `x-api-key` header and never appears in an
  answer or a log.

## Odd behaviour kept (not "fixed")
1. **The brand is ignored.** Code.gs never calls `setBrand_` for these four routes, so they always use **Ridhi's (SP)**
   Amazon keys and marketplace, even with `brand=CPC` (`plumbing.ts` `BRAND`).
2. `asin`:
   - only a `price` above 0 overrides; `price=0` or `price=abc` uses the Buy Box, then the lowest offer;
   - a catalogue error is not fatal (blank title, brand and dims); an offers or fee error ends in Code.gs's catch:
     `{ ok:false, error }`, cut to 300 characters;
   - with no price at all, the answer is `ok:false` but still carries title, brand, dims and the offer count;
   - `?asin=` inside a link is matched case-sensitively (a lowercase ASIN there is not found), unlike the other link forms;
   - `weight` prefers the item, `dims` prefer the package.
3. `children`:
   - stops at 60 children (`truncated: true`);
   - a child whose offers fail gets price 0;
   - the item read failing makes the ASIN its own family;
   - `qty30`/`amt30` are `null` when the child is not one of your products (or has not sold in 30 days);
   - `title` is the title of the ASIN that was pasted, not the parent's;
   - it waits 0.6 s between catalogue batches and 0.7 s after every child's offers, so a 60-child family takes about
     a minute, as before.
4. `research`:
   - `count` is 1–100, default 20 (`count=0` → 20, `count=-5` → 1);
   - at most 6 search pages, 0.6 s apart;
   - a page-1 error answers `Amazon catalog search failed: …`; a later page error keeps what was found and notes it in
     `dbg.pageErr`;
   - pricing errors are swallowed and the first one is noted in `dbg.priceErr`;
   - the material filters are fuzzy and look at outer + inner + title together;
   - `saleQtyEst` is a rough guess from the BSR tier ladder, not a measurement;
   - `dbg` is part of the answer, as before.
5. `dd`:
   - only paths starting with `/v1/` are allowed (the error shows the first 40 characters);
   - the "not set" error still says "(Script Properties)";
   - an empty DataDive answer counts as "non-JSON";
   - DataDive's error text is cut to 300 characters.

## Parity
`tools/parity.ts` has 2 examples per route (`PARITY_SP_ASIN`, `PARITY_CPC_ASIN`). The routes read **live** Amazon data: a
price or BSR that moved between the two asks shows as a difference, so ask again. `research`'s `priceErr` is ignored,
because the second side can be rate-limited by the first side's pricing calls (same keys).

**DataDive:** the first `dd` example (`/v1/niches?pageSize=50`) calls DataDive on both sides. Whether that costs DataDive
credits is **not known yet**, so it runs only with `PARITY_DD=1`. Check the DataDive plan first. The second example is
refused before DataDive is called (free) and always runs.
