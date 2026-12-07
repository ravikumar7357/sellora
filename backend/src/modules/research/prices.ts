/* Research.gs pricesForAsins_ / priceFromSummary_ and SpApi.gs num_ — ported with batch 7a because ListingCreate.gs
 * lcreateComp_ (?lfix=comp) uses them. The rest of Research.gs is batch 3. Translated line for line.
 *
 * pricesForAsins_(asins): lowest current selling price per ASIN → { asin: price }, 0 when no live offer. The batch
 * Item-Offers POST (reads only: core/amazon/writes.ts lets it through), 20 ASINs a request, 2 s between batches; anything
 * still unpriced is asked one by one (at most 60, 1.8 s apart). Errors are swallowed per call, as in Research.gs; when a
 * `dbg` box is given (?research=, batch 3), the FIRST error is noted in dbg.priceErr as a short human line (priceErrMsg_). */
import type { SpApi } from '../../core/amazon/client.ts';
import type { Brand } from '../../core/amazon/types.ts';

/** SpApi.gs num_. */
export function num_(v: unknown): number { const f = parseFloat(String(v)); return isNaN(f) ? 0 : f; }

interface Money { Amount?: unknown }
interface PriceBlock { LandedPrice?: Money; ListingPrice?: Money }
interface Summary { BuyBoxPrices?: PriceBlock[]; LowestPrices?: PriceBlock[] }

/** Buy-box (else lowest) price out of a Pricing Summary block. 0 if none. */
export function priceFromSummary_(sum: Summary): number {
  const bb = (sum.BuyBoxPrices && sum.BuyBoxPrices[0]) || null;
  let price = bb ? num_((bb.LandedPrice && bb.LandedPrice.Amount) || (bb.ListingPrice && bb.ListingPrice.Amount)) : 0;
  if (!price) {
    const lp = (sum.LowestPrices && sum.LowestPrices[0]) || null;
    if (lp) price = num_((lp.LandedPrice && lp.LandedPrice.Amount) || (lp.ListingPrice && lp.ListingPrice.Amount));
  }
  return price;
}

interface BatchAnswer { responses?: { body?: { payload?: { ASIN?: string; Summary?: Summary } }; request?: { uri?: string } }[] }

export async function pricesForAsins_(sp: SpApi, brand: Brand, asins: string[], sleep: (ms: number) => Promise<void>,
  log?: { info(o: object, msg: string): void }, dbg?: { priceErr: string }): Promise<Record<string, number>> {
  const out: Record<string, number> = {}, mp = sp.marketplaceId_(brand);
  for (let i = 0; i < asins.length; i += 20) {
    const batch = asins.slice(i, i + 20);
    const reqs = batch.map(a => ({ uri: '/products/pricing/v0/items/' + a + '/offers', method: 'GET', MarketplaceId: mp, ItemCondition: 'New' }));
    let r: BatchAnswer;
    try { r = await sp.spRetry_<BatchAnswer>(brand, '/batches/products/pricing/v0/itemOffers', 'post', { requests: reqs }); }
    catch (e) { if (dbg && !dbg.priceErr) dbg.priceErr = priceErrMsg_(e); log?.info({ error: String((e as Error)?.message ?? e).slice(0, 200) }, 'prices batch'); r = {}; }
    (r.responses || []).forEach(resp => {
      const pl = (resp.body && resp.body.payload) || {};
      const uri = (resp.request && resp.request.uri) || '';
      const m = uri.match(/items\/([A-Z0-9]{10})\//);
      const asin = pl.ASIN || (m ? m[1] : '');
      if (asin) out[asin] = priceFromSummary_(pl.Summary || {});
    });
    if (i + 20 < asins.length) await sleep(2000);
  }
  // Per-ASIN fallback for any that stayed unpriced — a separate (0.5/sec) bucket, so pace ~2s.
  const missing = asins.filter(a => !(out[a]! > 0));
  for (let j = 0; j < missing.length && j < 60; j++) {
    try {
      const o = await sp.spRetry_<{ payload?: { Summary?: Summary } }>(brand, '/products/pricing/v0/items/' + missing[j] + '/offers?MarketplaceId=' + mp +
        '&ItemCondition=New', 'get');
      out[missing[j]!] = priceFromSummary_((o.payload && o.payload.Summary) || {});
    } catch (e) { if (dbg && !dbg.priceErr) dbg.priceErr = priceErrMsg_(e); }
    await sleep(1800);
  }
  return out;
}

/** Short, human note for a pricing error — collapse Amazon's raw error dump to one clean line. */
export function priceErrMsg_(e: unknown): string {
  const m = String((e && (e as Error).message) || e || '');
  if (/429|quota/i.test(m)) return 'Amazon rate-limited the pricing calls — a few prices were skipped (try a smaller count for full pricing).';
  if (/\b400\b|invalidinput/i.test(m)) return 'Amazon rejected a pricing request for some items — those prices were skipped.';
  return 'Some prices could not be fetched — those rows show no price.';
}
