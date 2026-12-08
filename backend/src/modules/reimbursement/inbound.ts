/* reimbInbound: FBA inbound shipments and what Amazon received of each SKU (batch 14, 8 Dec 2026).
 *
 * Amazon's Fulfillment Inbound API v0 — the same two reads the ERP's InvSync.gs (INV_STEPS.ship) makes with these logins:
 *   getShipments                   GET /fba/inbound/v0/shipments?…&QueryType=DATE_RANGE&ShipmentStatusList=<all>&LastUpdatedAfter…
 *                                  then QueryType=NEXT_TOKEN for the next pages
 *   getShipmentItemsByShipmentId   GET /fba/inbound/v0/shipments/{id}/items?MarketplaceId=…, then
 *   getShipmentItems               GET /fba/inbound/v0/shipmentItems?…&QueryType=NEXT_TOKEN for its next pages
 * All three are READS on the read-only list (core/amazon/writes.ts). Paced as the ERP paces them (0.6 s between pages of
 * shipments, 0.3 s between item calls); a 429 is asked again (spRetry_).
 * (The ERP keeps its own copy, but only of shipments still on their way and without what was received: no use here.)
 *
 * A brand's first copy lists the shipments changed in the last 18 months; each night after, those changed in the last 30
 * days, which REPLACE their old entry (by shipment ID); shipments created over 18 months ago are dropped. Any failure for a
 * brand (a list page, one shipment's items) → that brand keeps its last good copy (cache.ts).
 *
 * THE SHAPE: one shipment per entry, as the page's own rbInboundShipments builds it from an upload:
 *   { brand, shipmentId, name, status, createdAt, deliveredAt, closedAt, carrier, tracking, fc, items: [{ sku, fnsku, asin,
 *     title, shipped, received }] }
 *   name        ShipmentName, else the ID (as the upload)          status   ShipmentStatus, as Amazon writes it (CLOSED …)
 *   createdAt   v0 gives no dates: read from Amazon's default name "… (MM/DD/YYYY HH:MM)…" (the ERP's own rule,
 *               InvSync.gs invShipDateFromName_), as 'YYYY-MM-DD'; null when the name has none
 *   deliveredAt, closedAt  null (v0 has neither): the page then starts the clock at the first check-in in the ledger
 *   carrier '', tracking []   people type them on the page      fc   DestinationFulfillmentCenterId
 *   items       SellerSKU, FulfillmentNetworkSKU, QuantityShipped, QuantityReceived (null when Amazon leaves it out);
 *               asin and title from sellora.catalog by SKU, through core's catalog store (no Amazon call) */
import type { Brand } from '../../core/amazon/types.ts';
import type { JobResult } from '../../core/jobs/runner.ts';
import { buildCache } from './cache.ts';
import type { InboundShipment } from './parse.ts';
import { HORIZON_DAYS, INBOUND_RECENT_DAYS, dayOf, daysBefore, msgOf, type J, type ReimbDeps } from './plumbing.ts';
import type { BuildOptions } from './reports.ts';

/** Every status Amazon has (InvSync.gs's ALL): the page knows each one (reimb-ship.js RBSH_GROUPS, "Cancelled shipment"). */
export const ALL_STATUSES = 'WORKING,READY_TO_SHIP,SHIPPED,RECEIVING,IN_TRANSIT,DELIVERED,CHECKED_IN,CANCELLED,DELETED,CLOSED,ERROR';
export const LIST_PAUSE_MS = 600;
export const ITEM_PAUSE_MS = 300;

/** InvSync.gs invShipDateFromName_'s date, as 'YYYY-MM-DD'; null when the name has none. */
export function createdFromName(name: unknown): string | null {
  const m = String(name || '').match(/\((\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?\)/);
  return m ? `${m[3]}-${('0' + m[1]).slice(-2)}-${('0' + m[2]).slice(-2)}` : null;
}

const num = (v: unknown) => { const f = parseFloat(String(v)); return isNaN(f) ? 0 : f; };

async function readBrand(d: ReimbDeps, brand: Brand, old: { rows: InboundShipment[] } | null, o: BuildOptions) {
  const mp = d.sp.marketplaceId_(brand), now = d.now();
  const full = !!o.full || !old || !old.rows.length;
  const after = daysBefore(now, full ? HORIZON_DAYS : INBOUND_RECENT_DAYS);
  const info: Record<string, unknown> = { window: full ? 'full (18 months)' : `changed in the last ${INBOUND_RECENT_DAYS} days`, from: dayOf(after) };

  // 1. the shipments changed in the window, page by page
  const list: J[] = [];
  let next: string | null = null, pages = 0;
  const seen = new Set<string>();
  do {
    const path: string = next
      ? '/fba/inbound/v0/shipments?MarketplaceId=' + mp + '&QueryType=NEXT_TOKEN&NextToken=' + encodeURIComponent(next)
      : '/fba/inbound/v0/shipments?MarketplaceId=' + mp + '&QueryType=DATE_RANGE&ShipmentStatusList=' + ALL_STATUSES
        + '&LastUpdatedAfter=' + encodeURIComponent(after.toISOString()) + '&LastUpdatedBefore=' + encodeURIComponent(now.toISOString());
    let p: J;
    try { p = (await d.sp.spRetry_<J>(brand, path, 'get'))?.payload || {}; }
    catch (e) { return { ok: false, rows: [], why: 'getShipments: ' + msgOf(e).slice(0, 300), info }; }
    pages++;
    for (const s of p.ShipmentData || []) if (s?.ShipmentId) list.push(s);
    const nt: string | null = p.NextToken || null;
    next = nt && !seen.has(nt) ? nt : null;
    if (next) { seen.add(next); await d.sleep(LIST_PAUSE_MS); }
  } while (next && pages < 200);
  info.pages = pages;
  info.shipments = list.length;

  // 2. the catalog: SKU → ASIN, title (and FNSKU when Amazon gives none)
  const cat = new Map<string, { asin: string; title: string; fnsku: string }>();
  if (d.catalog) {
    try {
      for (const r of await d.catalog.rows(brand)) cat.set(String(r.sku || '').trim(), { asin: r.asin || '', title: r.title || '', fnsku: r.fnsku || '' });
      info.catalogSkus = cat.size;
    } catch (e) { info.catalog = 'not read: ' + msgOf(e).slice(0, 200); d.log.warn({ brand, error: msgOf(e) }, 'reimbInbound: the catalog could not be read (ASIN and title left blank)'); }
  } else info.catalog = 'none (no database)';

  // 3. each shipment's items, page by page
  const fresh: InboundShipment[] = [];
  let itemCalls = 0, items = 0;
  for (const s of list) {
    const id = String(s.ShipmentId);
    const its: J[] = [];
    let nx: string | null = null, g = 0;
    const sn = new Set<string>();
    do {
      const ip: string = nx
        ? '/fba/inbound/v0/shipmentItems?MarketplaceId=' + mp + '&QueryType=NEXT_TOKEN&NextToken=' + encodeURIComponent(nx)
        : '/fba/inbound/v0/shipments/' + encodeURIComponent(id) + '/items?MarketplaceId=' + mp;
      let pr: J;
      try { pr = (await d.sp.spRetry_<J>(brand, ip, 'get'))?.payload || {}; }
      catch (e) { info.itemCalls = itemCalls; return { ok: false, rows: [], why: `the items of ${id}: ` + msgOf(e).slice(0, 300), info }; }
      itemCalls++;
      for (const it of pr.ItemData || []) its.push(it);
      const t2: string | null = pr.NextToken || null;
      nx = t2 && !sn.has(t2) ? t2 : null;
      if (nx) sn.add(nx);
      await d.sleep(ITEM_PAUSE_MS);
    } while (nx && ++g < 50);
    const name = String(s.ShipmentName || '') || id;
    fresh.push({
      brand, shipmentId: id, name, status: String(s.ShipmentStatus || '').toUpperCase(), createdAt: createdFromName(name),
      deliveredAt: null, closedAt: null, carrier: '', tracking: [], fc: String(s.DestinationFulfillmentCenterId || ''),
      items: its.map(it => {
        const sku = String(it.SellerSKU || '').trim(), c = cat.get(sku);
        return { sku, fnsku: String(it.FulfillmentNetworkSKU || '') || c?.fnsku || '', asin: c?.asin || '', title: c?.title || '',
          shipped: num(it.QuantityShipped), received: it.QuantityReceived == null || it.QuantityReceived === '' ? null : num(it.QuantityReceived) };
      }),
    });
    items += its.length;
  }
  Object.assign(info, { itemCalls, items });

  // 4. merge: a fresh entry replaces the old one; created over 18 months ago → dropped
  const keepFrom = dayOf(daysBefore(now, HORIZON_DAYS));
  const merged = new Map<string, InboundShipment>();
  if (!full) for (const x of old!.rows) merged.set(x.shipmentId, x);
  for (const x of fresh) merged.set(x.shipmentId, x);
  const rows = [...merged.values()].filter(x => !x.createdAt || x.createdAt >= keepFrom);
  d.log.info({ cache: 'reimbInbound', brand, ...info, rows: rows.length }, 'reimbursement shipments read');
  return { ok: true, rows, info };
}

/** reimbInbound: both brands' shipments. */
export function buildInbound(d: ReimbDeps, o: BuildOptions = {}): Promise<JobResult> {
  return buildCache<InboundShipment>(d, 'reimbInbound', (brand, old) => readBrand(d, brand, old, o), o);
}
