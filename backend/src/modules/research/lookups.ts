/* THE ?asin= LOOKUP (By Amazon Link) — Lookups.gs asinFromUrl_, fetchCatalog_, fetchOffers_, fetchFees_ and the answer Code.gs
 * builds at the end of doGet (lines 322–342). Translated line for line (batch 3, 7 Dec 2026). Reads only: the catalogue
 * item GET, the offers GET and the fee-estimate POST are on the read-only list (core/amazon/writes.ts).
 *
 *   GET ?asin=<ASIN or any Amazon link>[&price=]   → catalogue + offers + Amazon's FBA fee estimate at that price
 *
 * Always Ridhi's (SP) keys: Code.gs does not call setBrand_ here (plumbing.ts BRAND). */
import { num_ } from './prices.ts';
import { marketplaceId_, spRetry_, type J, type ResearchDeps } from './plumbing.ts';

/**
 * ASIN out of any Amazon URL form (/dp/ASIN, /gp/product/ASIN, /product/ASIN, ?asin=ASIN), or a bare ASIN. Returns ''
 * when nothing looks like an ASIN.
 */
export function asinFromUrl_(v: unknown): string {
  const s = String(v || '').trim();
  if (!s) return '';
  if (/^[A-Z0-9]{10}$/i.test(s)) return s.toUpperCase();                      // bare ASIN
  const m = s.match(/\/(?:dp|gp\/product|product|gp\/aw\/d)\/([A-Z0-9]{10})/i)   // the usual link shapes
       || s.match(/[?&](?:asin|ASIN)=([A-Z0-9]{10})/)
       || s.match(/\/([A-Z0-9]{10})(?:[/?]|$)/);                              // last-resort path segment
  return m ? m[1]!.toUpperCase() : '';
}

export interface CatalogFacts { title: string; brand: string; category: string; weight: number; dims: { l: number; w: number; h: number; unit: string } | null }

/**
 * Catalog details for an ASIN → {title, brand, category, weight, dims}. Non-fatal: blanks on failure. `dims` = {l, w, h,
 * unit} — the PACKAGE size Amazon has on file (falls back to item size). Weight prefers item, dims prefer package.
 */
export async function fetchCatalog_(d: ResearchDeps, asin: string): Promise<CatalogFacts> {
  const out: CatalogFacts = { title: '', brand: '', category: '', weight: 0, dims: null };
  try {
    const r = await spRetry_<J>(d, '/catalog/2022-04-01/items/' + asin + '?marketplaceIds=' + marketplaceId_(d) +
      '&includedData=summaries,attributes,dimensions', 'get');
    const s: J = (r.summaries && r.summaries[0]) || {};
    out.title = s.itemName || '';
    out.brand = s.brandName || s.brand || '';
    out.category = (s.browseClassification && s.browseClassification.displayName) || '';
    const dm: J = (r.dimensions && r.dimensions[0]) || {};
    const w: J = (dm.item && dm.item.weight) || (dm.package && dm.package.weight) || null;
    if (w && w.value) out.weight = num_(w.value);
    // Package size preferred (matches the FBA tier / the app's "Package size" fields); else item size.
    const box: J = dm.package || dm.item || {};
    const l: J = box.length && num_(box.length.value), wd: J = box.width && num_(box.width.value),
      h: J = box.height && num_(box.height.value);
    if (l > 0 && wd > 0 && h > 0) {
      const u = (box.length && box.length.unit) || (box.width && box.width.unit) || '';
      out.dims = { l: l, w: wd, h: h, unit: String(u || '').toLowerCase() };
    }
  } catch (e) { d.log.info({ error: String((e as Error)?.message ?? e).slice(0, 300) }, 'catalog ' + asin); }
  return out;
}

export interface Offers { buyBox: number; lowest: number; offers: number }

/** Live offers for an ASIN → {buyBox, lowest, offers}. 0s when the ASIN has no live offer. THROWS on an Amazon error. */
export async function fetchOffers_(d: ResearchDeps, asin: string): Promise<Offers> {
  const out: Offers = { buyBox: 0, lowest: 0, offers: 0 };
  const r = await spRetry_<J>(d, '/products/pricing/v0/items/' + asin + '/offers?MarketplaceId=' + marketplaceId_(d) +
    '&ItemCondition=New', 'get');
  const sum: J = (r.payload && r.payload.Summary) || {};
  out.offers = num_(sum.TotalOfferCount);
  const bb: J = (sum.BuyBoxPrices && sum.BuyBoxPrices[0]) || null;
  if (bb) out.buyBox = num_((bb.LandedPrice && bb.LandedPrice.Amount) || (bb.ListingPrice && bb.ListingPrice.Amount));
  // LowestPrices carries several fulfilment channels — take the cheapest landed price of any of them.
  ((sum.LowestPrices) || []).forEach((lp: J) => {
    const amt = num_((lp.LandedPrice && lp.LandedPrice.Amount) || (lp.ListingPrice && lp.ListingPrice.Amount));
    if (amt > 0 && (out.lowest === 0 || amt < out.lowest)) out.lowest = amt;
  });
  return out;
}

export interface Fees { referral: number; fba: number; total: number }

/**
 * Amazon's fee estimate for selling THIS asin at `price`, fulfilled by FBA → {referral, fba, total}. Works for any ASIN.
 * A read: Amazon only quotes (core/amazon/writes.ts lists it). THROWS 'fees <Status> — <message>' when not SUCCESS.
 */
export async function fetchFees_(d: ResearchDeps, asin: string, price: number): Promise<Fees> {
  const out: Fees = { referral: 0, fba: 0, total: 0 };
  const body = {
    FeesEstimateRequest: {
      MarketplaceId: marketplaceId_(d),
      IsAmazonFulfilled: true,
      Identifier: asin + '-' + d.now(),
      PriceToEstimateFees: { ListingPrice: { CurrencyCode: 'USD', Amount: price } },
    },
  };
  const r = await spRetry_<J>(d, '/products/fees/v0/items/' + asin + '/feesEstimate', 'post', body);
  const res: J = (r.payload && r.payload.FeesEstimateResult) || {};
  if (res.Status && String(res.Status).toUpperCase() !== 'SUCCESS') {
    throw new Error('fees ' + res.Status + (res.Error ? ' — ' + (res.Error.Message || '') : ''));
  }
  const est: J = res.FeesEstimate || {};
  out.total = num_(est.TotalFeesEstimate && est.TotalFeesEstimate.Amount);
  (est.FeeDetailList || []).forEach((f: J) => {
    const t = String(f.FeeType || '').toLowerCase();
    const amt = num_(f.FeeAmount && f.FeeAmount.Amount);
    if (t.indexOf('referral') >= 0) out.referral += amt;
    else if (t.indexOf('fba') >= 0 || t.indexOf('fulfillment') >= 0) out.fba += amt;
  });
  return out;
}

/** Code.gs doGet's last branch (the default route). An Amazon error from offers or fees is thrown: the door answers
 *  { ok:false, error: <message cut to 300> }, as Code.gs's catch. */
export async function asinLookup_(d: ResearchDeps, p: { asin?: unknown; price?: unknown }): Promise<J> {
  const asin = asinFromUrl_(p.asin || '');
  if (!asin) return { ok: false, error: 'No ASIN found in "' + (p.asin || '') + '".' };

  const cat = await fetchCatalog_(d, asin);
  const off = await fetchOffers_(d, asin);
  const price = Number(p.price) > 0 ? Number(p.price) : (off.buyBox || off.lowest);
  if (!price) {
    return { ok: false, asin: asin, title: cat.title, brand: cat.brand,
      category: cat.category, weight: cat.weight, dims: cat.dims, offers: off.offers,
      error: 'This ASIN has no live offer (out of stock / not buyable). Pass a price to override.' };
  }
  const fees = await fetchFees_(d, asin, price);

  return {
    ok: true, asin: asin,
    title: cat.title, brand: cat.brand, category: cat.category, weight: cat.weight, dims: cat.dims,
    buyBox: off.buyBox, lowest: off.lowest, offers: off.offers,
    price: price, feePrice: price,
    referral: fees.referral, fba: fees.fba, feeTotal: fees.total,
  };
}
