/* SELLORA'S OWN AMAZON STOCK (12 Dec, the hybrid plan) — STOCK_SOURCE=amazon. New Sellora builds each brand's stock set
 * from Amazon itself and keeps sellora.erp_stock exactly as the ERP's inv set is kept ({ idx: { cols, at, … }, rows }), so
 * the readers (the live job's MSI part, liveAmzInv_) never know the difference. No ERP_SYNC, no replrows bridge.
 *
 * THE RULES ARE InvSync.gs's (ridhi-apps Pricing-API/InvSync.gs, INV_STEPS.ship + INV_STEPS.inv; translated, not
 * redesigned). One build per brand, in one run:
 *   1. shipments (the ship step — its rows are not stored, only used here):
 *        FBA inbound v0, every status, changed in the last 5 × 30 days; kept: Working, Ready to Ship, Shipped, In Transit,
 *        Checked In. Each shipment's items (QuantityShipped > 0). Ship date from the name "(MM/DD/YYYY HH:MM)" in
 *        Asia/Kolkata, else the day Sellora first saw it (kept in AMAZON_STOCK_STATE, as meta/shipseen_<B>). Mode from
 *        the name: ocean / sea → Sea, air → Air, else AWD. ETA = ship + the mode's transit days; selling month = the ETA's
 *        month (Asia/Kolkata), the next one when the ETA's day is past the cutoff.
 *        AWD inbound (CREATED, SHIPPED): created date, else first seen; ETA = created + sea days; units from the boxes, else
 *        the expected quantity. An AWD error is noted (details.shipAwdErr), not fatal; a failed item read counts as none.
 *   2. FBA inventory summaries with details, page by page in ONE go (Amazon's page token does not last): a page is tried
 *      4 times; an expired token (400) reads the list again from page 1, once; still failing → the part fails and the OLD
 *      stock stays ("FBA inventory page N failed 4 times — old inventory kept.").
 *   3. AWD inventory (empty, with idx.awdErr, when the AWD role is not granted).
 *   4. the catalog columns from sellora.catalog; Yesterday / Today / Last 7 / 14 / 30 / 90 Days / Last 90 Days $ / This
 *      Month from sellora.orders (MCF and Cancelled skipped, Pacific days); the monthly "Rec." columns from the shipments
 *      (a Checked In shipment's units already in inbound_receiving are not counted again); Air / Sea plan (invPlan_).
 *   5. the columns, their names and order EXACTLY as InvSync.gs writes them (STOCK_COLS_HEAD + the "Mon 'yy Rec." months +
 *      STOCK_COLS_TAIL); one row per SKU (no "amzn…" SKU), the best sellers (Last 30 Days) first; the index
 *      { n, count, at, cols, brand, months, fbaSkus, pages, awdErr, ordersAt, checkedInTrimmed }.
 *   when: every 3 hours, at 0, 3, 6 … 21 o'clock Asia/Kolkata (INV.invSlots); --full builds now.
 *   settings: meta/settings in the ERP (air 15, sea 80, awd 7, cutoff 20 when not set) → here the setting
 *   AMAZON_STOCK_SETTINGS, e.g. "air=15,sea=80,awd=7,cutoff=20" (empty = those defaults).
 *
 * WHAT IS DIFFERENT, ON PURPOSE (listed in core/erp/README.md):
 *   - keep old: FBA listing NO SKU for a brand that has stock rows changes nothing (kept_old);
 *   - a change key (AMAZON_STOCK_STATE): a build equal to the last one written is not written again;
 *   - the shipments are read in the same run as the stock (InvSync.gs kept them as their own set): a failed shipments list
 *     fails the part (InvSync.gs would have used the last shipments set);
 *   - the catalog columns come from sellora.catalog, where the ERP's hand edits were already applied to its own SKUs; a
 *     hand edit for a SKU that is not in the catalog adds no row here (InvSync.gs's invCatalogMap_ added one);
 *   - idx.ordersAt is when Sellora last pulled the orders (ORDERS_AMAZON_STATE, else the ERP copy's orders time), else 0.
 * Every Amazon call is a read on the read-only list (core/amazon/writes.ts). */
import { createHash } from 'node:crypto';
import type { Brand } from '../amazon/types.ts';
import type { Services } from '../services.ts';
import { missingFor } from '../config/env.ts';
import { getJson, setJson } from '../gas/properties.ts';
import { formatDate } from '../gas/utilities.ts';
import type { OrdersStore } from '../db/orders.ts';
import type { CatalogLine, CatalogStore } from '../db/catalog.ts';
import { STOCK_BIG_BYTES, type ErpStockStore } from '../db/erp-stock.ts';
import { ERP_COPY_STATE, type PartRun, type PartRunner } from '../jobs/erp-copy.ts';
import { ORDERS_AMAZON_STATE, PT } from './orders-amazon.ts';
import { IST, catalogDryRun, checkLogin, slotDue, type AmazonReadDeps, type CatalogAmazonDeps, type J } from './catalog-amazon.ts';

export const AMAZON_STOCK_STATE = 'AMAZON_STOCK_STATE';
/** INV.invSlots (Asia/Kolkata hours). */
export const INV_SLOTS = [0, 3, 6, 9, 12, 15, 18, 21];
export const SHIP_MONTHS = 5;
/** INV.docBytes: the ERP cut a set into documents of about this many characters (idx.n counts them). */
export const DOC_BYTES = 700_000;
const DAY = 86_400_000;

export const STOCK_COLS_HEAD = ['SKU', 'Image', 'ASIN', 'Parent ASIN', 'Color', 'Size', 'Sub-Category', 'Total Stock', 'warehouse', 'fulfillable', 'Unsellable', 'reserved'] as const;
export const STOCK_COLS_TAIL = ['inbound_working', 'inbound_shipped', 'inbound_receiving', 'reserved_orders', 'AWD Available', 'AWD Transit',
  'Yesterday', 'Today', 'Last 7 Days', 'Last 14 Days', 'Last 30 Days', 'Last 90 Days', 'Last 90 Days $', 'This Month',
  'Air DoS', 'Air Qty', 'Sea DoS', 'Sea Qty'] as const;
const ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SHIP_KEEP: Record<string, string> = { WORKING: 'Working', READY_TO_SHIP: 'Ready to Ship', SHIPPED: 'Shipped', IN_TRANSIT: 'In Transit', CHECKED_IN: 'Checked In' };
const AWD_KEEP: Record<string, string> = { CREATED: 'Created', SHIPPED: 'Shipped' };
const SHIP_ALL = 'WORKING,READY_TO_SHIP,SHIPPED,RECEIVING,IN_TRANSIT,DELIVERED,CHECKED_IN,CANCELLED,DELETED,CLOSED,ERROR';

export interface InvSettings { air: number; sea: number; awd: number; cutoff: number; safety: number; growth: number }

/** invSettings_, from AMAZON_STOCK_SETTINGS ("air=15,sea=80,awd=7,cutoff=20"): a missing, empty or non-number value → the
 *  ERP's default. */
export function stockSettings(text?: string): InvSettings {
  const s: Record<string, string> = {};
  for (const kv of String(text ?? '').split(',')) { const i = kv.indexOf('='); if (i > 0) s[kv.slice(0, i).trim().toLowerCase()] = kv.slice(i + 1).trim(); }
  const n = (k: string, dflt: number) => { const v = Number(s[k]); return Number.isNaN(v) || s[k] === '' || s[k] == null ? dflt : v; };
  return { air: n('air', 15), sea: n('sea', 80), awd: n('awd', 7), cutoff: n('cutoff', 20), safety: n('safety', 30), growth: n('growth', 0) };
}

export interface StockAmazonDeps extends AmazonReadDeps {
  orders: OrdersStore;
  catalog: CatalogStore;
  stock: ErpStockStore;
  settings: InvSettings;
}

const msg = (e: unknown) => String(e instanceof Error ? e.message : e);
const num = (v: unknown) => { const f = parseFloat(String(v)); return Number.isNaN(f) ? 0 : f; };   // SpApi.gs num_
const ymd = (ms: number, tz: string) => formatDate(new Date(ms), tz, 'yyyy-MM-dd');
const addDays = (s: string, n: number) => new Date(Date.parse(s + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

/* ================================ shipments (the ship step) ================================ */

/** invShipDateFromName_: "(MM/DD/YYYY HH:MM)" in the name, read in Asia/Kolkata (the script's time zone); 0 when none. */
export function shipDateFromName(name: unknown): number {
  const m = String(name || '').match(/\((\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?\)/);
  return m ? Date.UTC(+m[3]!, +m[1]! - 1, +m[2]!, +(m[4] || 0), +(m[5] || 0)) - 330 * 60_000 : 0;
}
/** invModeFromName_. */
export function modeFromName(name: unknown): 'Sea' | 'Air' | 'AWD' {
  const n = String(name || '').toLowerCase();
  if (n.indexOf('ocean') !== -1 || /\bsea\b/.test(n)) return 'Sea';
  if (/\bair\b/.test(n)) return 'Air';
  return 'AWD';
}
const transit = (mode: string, s: InvSettings) => (mode === 'Air' ? s.air : mode === 'AWD' ? s.awd : s.sea);
/** invSellMonth_: the ETA's month (Asia/Kolkata); the next one when its day is past the cutoff. */
export function sellMonth(etaMs: number, cutoff: number): string {
  const d = ymd(etaMs, IST).split('-');
  let y = +d[0]!, m = +d[1]!;
  if (+d[2]! > cutoff) { m++; if (m > 12) { m = 1; y++; } }
  return y + '-' + ('0' + m).slice(-2);
}

/** One shipment line (INV_SHIP_COLS): Ship Date, ETA, Selling Month, FBA ID, SKU, Qty, Mode, Status, Transit Days,
 *  Shipment Name, Date From. */
export type ShipLine = [number, number, string, string, string, number, string, string, number, string, string];

export async function readShipments(d: StockAmazonDeps, b: Brand, seen: Record<string, number>, nowMs: number):
  Promise<{ rows: ShipLine[]; shipments: number; awd: number; awdErr: string }> {
  const set = d.settings, mp = d.sp.marketplaceId_(b);
  const list: { id: string; name: string; status: string }[] = [];
  const after = new Date(nowMs - SHIP_MONTHS * 30 * DAY).toISOString(), before = new Date(nowMs).toISOString();
  let next: string | null = null, guard = 0;
  const seenTok: Record<string, 1> = {};
  do {
    const path: string = next
      ? '/fba/inbound/v0/shipments?MarketplaceId=' + mp + '&QueryType=NEXT_TOKEN&NextToken=' + encodeURIComponent(next)
      : '/fba/inbound/v0/shipments?MarketplaceId=' + mp + '&QueryType=DATE_RANGE&ShipmentStatusList=' + SHIP_ALL
        + '&LastUpdatedAfter=' + encodeURIComponent(after) + '&LastUpdatedBefore=' + encodeURIComponent(before);
    const p: J = (await d.sp.spRetry_<J>(b, path, 'get'))?.payload || {};
    (p.ShipmentData || []).forEach((s: J) => {
      const stt = String(s.ShipmentStatus || '').toUpperCase();
      if (SHIP_KEEP[stt]) list.push({ id: s.ShipmentId || '', name: s.ShipmentName || '', status: SHIP_KEEP[stt]! });
    });
    const nt: string | null = p.NextToken || null;
    next = nt && !seenTok[nt] ? nt : null; if (next) seenTok[next] = 1;
    await d.sleep(600);
  } while (next && ++guard < 200);

  const awd: { id: string; status: string; createdAt: string }[] = [];
  let awdErr = '';
  try {
    let tok: string | null = null, g2 = 0;
    do {
      const ap: string = '/awd/2024-05-09/inboundShipments?maxResults=200&sortBy=UPDATED_AT&sortOrder=DESCENDING' + (tok ? '&nextToken=' + encodeURIComponent(tok) : '');
      const ar: J = await d.sp.spRetry_<J>(b, ap, 'get');
      (ar?.shipments || []).forEach((s: J) => { const a = String(s.shipmentStatus || '').toUpperCase(); if (AWD_KEEP[a]) awd.push({ id: s.shipmentId, status: AWD_KEEP[a]!, createdAt: s.createdAt || '' }); });
      tok = ar?.nextToken || null; if (tok) await d.sleep(400);
    } while (tok && ++g2 < 100);
  } catch (e) { awdErr = msg(e).slice(0, 200); }

  const rows: ShipLine[] = [];
  for (const s of list) {
    const items: J[] = [];
    let nx: string | null = null, g = 0;
    const sn: Record<string, 1> = {};
    do {
      const ip: string = nx ? '/fba/inbound/v0/shipmentItems?MarketplaceId=' + mp + '&QueryType=NEXT_TOKEN&NextToken=' + encodeURIComponent(nx)
        : '/fba/inbound/v0/shipments/' + encodeURIComponent(s.id) + '/items?MarketplaceId=' + mp;
      let pr: J;
      try { pr = (await d.sp.spRetry_<J>(b, ip, 'get'))?.payload || {}; } catch { pr = {}; }
      (pr.ItemData || []).forEach((it: J) => { items.push(it); });
      const t2: string | null = pr.NextToken || null;
      nx = t2 && !sn[t2] ? t2 : null; if (nx) sn[nx] = 1;
      await d.sleep(300);
    } while (nx && ++g < 50);
    const mode = modeFromName(s.name), days = transit(mode, set);
    let shipMs = shipDateFromName(s.name), from = 'name';
    if (!shipMs) { shipMs = seen[s.id] || nowMs; seen[s.id] = shipMs; from = 'first seen'; }
    const eta = shipMs + days * DAY, ym = sellMonth(eta, set.cutoff);
    items.forEach(it => {
      const q = num(it.QuantityShipped);
      if (it.SellerSKU && q > 0) rows.push([shipMs, eta, ym, s.id, it.SellerSKU, q, mode, s.status, days, s.name, from]);
    });
  }
  for (const a of awd) {
    let det: J;
    try { det = await d.sp.spRetry_<J>(b, '/awd/2024-05-09/inboundShipments/' + encodeURIComponent(a.id) + '?skuQuantities=SHOW', 'get') || {}; } catch { det = {}; }
    let cMs = Date.parse(det.createdAt || a.createdAt || '') || 0, aFrom = 'created';
    if (!cMs) { cMs = seen[a.id] || nowMs; seen[a.id] = cMs; aFrom = 'first seen'; }
    const aEta = cMs + set.sea * DAY, aYm = sellMonth(aEta, set.cutoff);
    const units: Record<string, number> = {};
    (det.shipmentContainerQuantities || []).forEach((cq: J) => {
      const cnt = cq.count || 0, prods = (cq.distributionPackage && cq.distributionPackage.contents && cq.distributionPackage.contents.products) || [];
      prods.forEach((p: J) => { if (p.sku) units[p.sku] = (units[p.sku] || 0) + cnt * (p.quantity || 0); });
    });
    const sl: J[] = det.shipmentSkuQuantities || [];
    if (sl.length) sl.forEach(q => {
      const qty = units[q.sku] || (q.expectedQuantity && q.expectedQuantity.quantity) || 0;
      if (q.sku && qty > 0) rows.push([cMs, aEta, aYm, a.id, q.sku, qty, 'AWD', a.status, set.sea, a.id, aFrom]);
    });
    else Object.keys(units).forEach(k => { if (units[k]! > 0) rows.push([cMs, aEta, aYm, a.id, k, units[k]!, 'AWD', a.status, set.sea, a.id, aFrom]); });
    await d.sleep(200);
  }
  return { rows, shipments: list.length, awd: awd.length, awdErr };
}

/* ================================ FBA + AWD inventory ================================ */

/** One FBA SKU: [asin, total, fulfillable, unfulfillable, reserved, pendingCustomerOrder, inboundWorking, inboundShipped,
 *  inboundReceiving, researching]. */
export type FbaRow = [string, number, number, number, number, number, number, number, number, number];

export async function readFba(d: StockAmazonDeps, b: Brand): Promise<{ rows: Record<string, FbaRow>; pages: number }> {
  const mp = d.sp.marketplaceId_(b);
  let rows: Record<string, FbaRow> = {}, pages = 0, token: string | null = null, restarted = false;
  for (;;) {
    const path = '/fba/inventory/v1/summaries?details=true&granularityType=Marketplace&granularityId=' + mp + '&marketplaceIds=' + mp
      + (token ? '&nextToken=' + encodeURIComponent(token) : '');
    let res: J = null, lastErr = '';
    for (let a = 0; a < 4 && !res; a++) {
      try { res = await d.sp.spRetry_<J>(b, path, 'get'); } catch (e) { lastErr = msg(e); await d.sleep(3000 * (a + 1)); }
    }
    if (!res && token && / 400 /.test(lastErr) && !restarted) {   // an expired page token → the list again from page 1, once
      rows = {}; pages = 0; token = null; restarted = true;
      continue;
    }
    if (!res) throw new Error('FBA inventory page ' + (pages + 1) + ' failed 4 times — old inventory kept. ' + lastErr.slice(0, 200));
    ((res.payload && res.payload.inventorySummaries) || []).forEach((it: J) => {
      if (!it.sellerSku) return;
      const dd = it.inventoryDetails || {}, rsv = dd.reservedQuantity || {}, unf = dd.unfulfillableQuantity || {}, rsh = dd.researchingQuantity || {};
      rows[it.sellerSku] = [it.asin || '', it.totalQuantity || 0, dd.fulfillableQuantity || 0, unf.totalUnfulfillableQuantity || 0,
        rsv.totalReservedQuantity || 0, rsv.pendingCustomerOrderQuantity || 0, dd.inboundWorkingQuantity || 0, dd.inboundShippedQuantity || 0,
        dd.inboundReceivingQuantity || 0, rsh.totalResearchingQuantity || 0];
    });
    pages++;
    token = (res.pagination && res.pagination.nextToken) || null;
    if (!token) break;
    await d.sleep(1000);
  }
  return { rows, pages };
}

export async function readAwd(d: StockAmazonDeps, b: Brand): Promise<{ awd: Record<string, { avail: number; transit: number }>; awdErr: string }> {
  const awd: Record<string, { avail: number; transit: number }> = {};
  let awdErr = '';
  try {
    let tok: string | null = null, g = 0;
    do {
      const ar: J = await d.sp.spRetry_<J>(b, '/awd/2024-05-09/inventory?details=SHOW&maxResults=200' + (tok ? '&nextToken=' + encodeURIComponent(tok) : ''), 'get');
      (ar?.inventory || []).forEach((it: J) => { if (it.sku) awd[it.sku] = { avail: it.totalOnhandQuantity || 0, transit: it.totalInboundQuantity || 0 }; });
      tok = ar?.nextToken || null; if (tok) await d.sleep(600);
    } while (tok && ++g < 200);
  } catch (e) { awdErr = msg(e).slice(0, 200); }
  return { awd, awdErr };
}

/* ================================ the sales figures ================================ */

export interface Bucket { y: number; t: number; l7: number; l14: number; l30: number; l90: number; l90amt: number; tm: number }

/** invSalesBuckets_, from sellora.orders: per SKU, the units of yesterday, today, the last 7 / 14 / 30 / 90 days (each
 *  counted from today − N INCLUSIVE, so N + 1 Pacific days, as InvSync.gs counts), the 90 days' revenue and this month.
 *  MCF and Cancelled lines skipped; a line with no SKU or no units skipped. */
export async function salesBuckets(orders: OrdersStore, b: Brand, nowMs: number): Promise<Record<string, Bucket>> {
  const today = ymd(nowMs, PT), tMs = Date.parse(today + 'T00:00:00Z');
  const from = new Date(tMs - 90 * DAY).toISOString().slice(0, 10), monthStart = today.slice(0, 7) + '-01';
  const yStr = new Date(tMs - DAY).toISOString().slice(0, 10);
  const cut = { l7: addDays(today, -7), l14: addDays(today, -14), l30: addDays(today, -30), l90: from };
  const out: Record<string, Bucket> = {};
  const counts = await orders.monthCounts(b);
  for (const ym of Object.keys(counts).filter(m => m >= from.slice(0, 7))) {
    for (const r of await orders.monthRows(b, ym, 0, counts[ym]!)) {
      const sku = String(r.sku || '').trim(), units = Number(r.units) || 0, dd = String(r.day_pt || '');
      if (!sku || !units || r.mcf === true || String(r.status ?? '').toLowerCase() === 'cancelled' || dd < from) continue;
      const s = out[sku] || (out[sku] = { y: 0, t: 0, l7: 0, l14: 0, l30: 0, l90: 0, l90amt: 0, tm: 0 });
      if (dd === today) s.t += units;
      if (dd === yStr) s.y += units;
      if (dd >= cut.l7) s.l7 += units;
      if (dd >= cut.l14) s.l14 += units;
      if (dd >= cut.l30) s.l30 += units;
      if (dd >= cut.l90) { s.l90 += units; s.l90amt += Number(r.revenue) || 0; }
      if (dd >= monthStart) s.tm += units;
    }
  }
  return out;
}

/* ================================ the stock set ================================ */

/** invPlan_: [Air DoS, Air Qty, Sea DoS, Sea Qty] (90-day target, safety 10; India columns left out, as the ERP does). */
export function invPlan(ads: number, imm: number, pipe: number, arrivals: { day: number; qty: number }[], set: InvSettings): (number | string)[] {
  const TARGET = 90, SEA = set.sea || 80, SAFETY = 10;
  const airDoS = ads > 0 ? Math.round(imm / ads) : '', seaDoS = ads > 0 ? Math.round(pipe / ads) : '';
  let airQty = 0, seaQty = 0;
  if (ads > 0) {
    const ev = arrivals.filter(x => x.day > 0 && x.day <= TARGET).sort((x, y) => x.day - y.day);
    let on = imm, day = 0, min = imm;
    ev.forEach(e => { on -= ads * (e.day - day); if (on < min) min = on; on += e.qty; day = e.day; });
    on -= ads * (TARGET - day); if (on < min) min = on;
    if (min < 0) airQty = Math.round(-min);
    const dos = pipe / ads;
    seaQty = dos <= TARGET ? Math.max(0, Math.round(TARGET * ads)) : Math.max(0, Math.round((TARGET + SEA + SAFETY - dos) * ads));
  }
  return [airDoS, airQty, seaDoS, seaQty];
}

/** invChunk_'s count: how many documents of about DOC_BYTES characters the ERP would cut these rows into (idx.n). */
export function chunkCount(rows: unknown[]): number {
  let n = 0, cur = 0, size = 2;
  for (const r of rows) {
    const len = JSON.stringify(r).length + 1;
    if (cur && size + len > DOC_BYTES) { n++; cur = 0; size = 2; }
    cur++; size += len;
  }
  return cur || !n ? n + 1 : n;
}

export interface CatInfo { asin?: string; parent?: string; image?: string; color?: string; size?: string; subcat?: string }

export interface StockInputs {
  brand: Brand;
  fba: Record<string, FbaRow>;
  pages: number;
  awd: Record<string, { avail: number; transit: number }>;
  awdErr: string;
  cat: Record<string, CatInfo>;
  sales: Record<string, Bucket>;
  ships: ShipLine[];
  settings: InvSettings;
  nowMs: number;
  ordersAt: number;
}

/** INV_STEPS.inv part 3: the stock set, { idx, rows }, exactly as InvSync.gs writes it. */
export function stockSet(x: StockInputs): { idx: Record<string, unknown>; rows: unknown[][] } {
  const set = x.settings, now = x.nowMs, sales = x.sales;
  const curYM = formatDate(new Date(now), IST, 'yyyy-MM');
  const recv: Record<string, Record<string, number>> = {}, chk: Record<string, Record<string, number>> = {}, awdArr: Record<string, { day: number; qty: number }[]> = {};
  x.ships.forEach(r => {
    const sku = String(r[4] || '').trim(), qty = Number(r[5]) || 0;
    if (!sku || !qty) return;
    if (/^\s*STAR-/i.test(r[9]) || /^\s*STAR-/i.test(r[3])) {           // my warehouse → AWD: timing for AWD Transit only
      const day = Math.max(0, Math.round(((r[1] || (r[0] + set.sea * DAY)) - now) / DAY));
      (awdArr[sku] = awdArr[sku] || []).push({ day, qty });
      return;
    }
    const ym = r[2] || (r[1] ? sellMonth(r[1], set.cutoff) : '');
    if (!ym) return;
    const tgt = r[7] === 'Checked In' ? chk : recv;
    (tgt[sku] = tgt[sku] || {})[ym] = (tgt[sku]![ym] || 0) + qty;
  });
  // a Checked In shipment's units already counted in inbound_receiving are not counted again
  let chkTrim = 0;
  Object.keys(chk).forEach(sku => {
    let inRecv = (x.fba[sku] || [])[8] || 0;
    Object.keys(chk[sku]!).sort().forEach(ym => {
      const q = chk[sku]![ym]!, take = Math.min(q, inRecv);
      inRecv -= take; chkTrim += take;
      if (q - take > 0) (recv[sku] = recv[sku] || {})[ym] = (recv[sku]![ym] || 0) + (q - take);
    });
  });
  Object.keys(awdArr).forEach(s => { awdArr[s]!.sort((p, q) => p.day - q.day); });
  const monthSet: Record<string, 1> = {};
  Object.keys(recv).forEach(s => { Object.keys(recv[s]!).forEach(k => { monthSet[k] = 1; }); });
  const months = Object.keys(monthSet).sort();
  const cols: string[] = [...STOCK_COLS_HEAD, ...months.map(k => ABBR[+k.slice(5) - 1] + " '" + k.slice(2, 4) + ' Rec.'), ...STOCK_COLS_TAIL];
  const skuSet: Record<string, 1> = {};
  [x.fba, x.cat, recv].forEach(o => { Object.keys(o).forEach(s => { skuSet[s] = 1; }); });
  const Z: FbaRow = ['', 0, 0, 0, 0, 0, 0, 0, 0, 0], ZS: Bucket = { y: 0, t: 0, l7: 0, l14: 0, l30: 0, l90: 0, l90amt: 0, tm: 0 };
  const list = Object.keys(skuSet).filter(s => String(s).toLowerCase().indexOf('amzn') !== 0)
    .sort((p, q) => (sales[q] || ZS).l30 - (sales[p] || ZS).l30);
  const rows = list.map(sku => {
    const r = x.fba[sku] || Z, a = x.awd[sku] || { avail: 0, transit: 0 }, c = x.cat[sku] || {}, s = sales[sku] || ZS, rc = recv[sku] || {};
    const warehouse = r[2] + r[4] + r[9] - r[5];
    const arrivals: { day: number; qty: number }[] = [];
    Object.keys(rc).forEach(ym => {
      if (ym > curYM && rc[ym]) arrivals.push({ day: Math.round((Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1, 1) - now) / DAY), qty: rc[ym]! });
    });
    if (a.transit > 0) {
      let left = a.transit;
      (awdArr[sku] || []).forEach(w => { if (left <= 0) return; const q = Math.min(w.qty, left); arrivals.push({ day: w.day, qty: q }); left -= q; });
      if (left > 0) arrivals.push({ day: set.sea, qty: left });
    }
    const ads = s.l90 === s.l30 ? s.l30 / 30 : s.l90 / 90;
    const plan = invPlan(ads, warehouse + r[8] + (rc[curYM] || 0) + a.avail, r[1] + a.avail + a.transit, arrivals, set);
    return ([sku, c.image || '', r[0] || c.asin || '', c.parent || '', c.color || '', c.size || '', c.subcat || '', r[1], warehouse, r[2], r[3], r[4]] as unknown[])
      .concat(months.map(k => rc[k] || 0))
      .concat([r[6], r[7], r[8], r[5], a.avail, a.transit, s.y, s.t, s.l7, s.l14, s.l30, s.l90, Math.round(s.l90amt * 100) / 100, s.tm])
      .concat(plan);
  });
  const idx: Record<string, unknown> = { n: chunkCount(rows), count: rows.length, at: now, cols, brand: x.brand, months,
    fbaSkus: Object.keys(x.fba).length, pages: x.pages, awdErr: x.awdErr, ordersAt: x.ordersAt, checkedInTrimmed: chkTrim };
  return { idx, rows };
}

/** invCatalogMap_, from sellora.catalog (its hand edits already on top). */
export async function catalogMap(catalog: CatalogStore, b: Brand): Promise<Record<string, CatInfo>> {
  const map: Record<string, CatInfo> = {};
  const t = (v: string | null) => v ?? '';
  for (const r of await catalog.rows(b)) map[r.sku] = { asin: t(r.asin), parent: t(r.parent_asin), image: t(r.image_url), color: t(r.color), size: t(r.size), subcat: t(r.sub_category) };
  return map;
}

/** When the orders were last pulled (idx.ordersAt): Sellora's own pull, else the ERP copy's orders time, else 0. */
async function ordersAt(d: StockAmazonDeps, b: Brand): Promise<number> {
  const own = await getJson<J>(d.props, ORDERS_AMAZON_STATE, {});
  if (Number(own?.[b]?.lastOrd) > 0) return Number(own[b].lastOrd);
  const erp = await getJson<J>(d.props, ERP_COPY_STATE, {});
  return Number(erp?.orders?.[b]?.top) > 0 ? Number(erp.orders[b].top) : 0;
}

export interface StockBuild { idx: Record<string, unknown>; rows: unknown[][]; details: Record<string, unknown> }

/** One whole build of a brand's stock set (nothing written). `seen` (the first-seen ship dates) is updated in place. */
export async function buildStock(d: StockAmazonDeps, b: Brand, seen: Record<string, number>, now: () => number): Promise<StockBuild> {
  checkLogin(d, b);
  const ship = await readShipments(d, b, seen, now());
  const fba = await readFba(d, b);
  const { awd, awdErr } = await readAwd(d, b);
  const t = now();
  const [cat, sales, oAt] = [await catalogMap(d.catalog, b), await salesBuckets(d.orders, b, t), await ordersAt(d, b)];
  const { idx, rows } = stockSet({ brand: b, fba: fba.rows, pages: fba.pages, awd, awdErr, cat, sales, ships: ship.rows, settings: d.settings, nowMs: t, ordersAt: oAt });
  const details: Record<string, unknown> = { skus: rows.length, fbaSkus: idx.fbaSkus, pages: fba.pages, shipments: ship.shipments, awdShipments: ship.awd,
    shipLines: ship.rows.length, months: idx.months, checkedInTrimmed: idx.checkedInTrimmed };
  if (awdErr) details.awdErr = awdErr;
  if (ship.awdErr) details.shipAwdErr = ship.awdErr;
  return { idx, rows, details };
}

/** The change key of a build: the columns and the rows (not the build time). */
export const stockKey = (idx: Record<string, unknown>, rows: unknown[][]) =>
  createHash('sha1').update(JSON.stringify([idx.cols, rows]), 'utf8').digest('hex');

interface BrandState { last?: number; key?: string; seen?: Record<string, number> }
type State = Partial<Record<Brand, BrandState>>;

export function stockFromAmazon(d: StockAmazonDeps): PartRunner {
  return async (b: Brand, run): Promise<PartRun> => {
    const now = run.now, t0 = now();
    const state = await getJson<State>(d.props, AMAZON_STOCK_STATE, {});
    const st: BrandState = (state[b] ??= {});
    const save = () => setJson(d.props, AMAZON_STOCK_STATE, state);
    const res: PartRun = { rows: 0, changed: false, details: {} };
    const det = res.details!;
    if (!run.full && !slotDue(t0, st.last ?? 0, INV_SLOTS)) {
      det.same = `built ${st.last ? new Date(st.last).toISOString() : 'never'}; built every 3 hours (0, 3 … 21 o'clock Asia/Kolkata)`;
      return res;
    }
    let got: StockBuild;
    try { got = await buildStock(d, b, (st.seen ??= {}), now); }
    finally { await save(); }   // the first-seen ship dates, whatever happened after
    Object.assign(det, got.details);
    st.last = now();
    const have = await d.stock.info(b);
    if (!Number(got.idx.fbaSkus) && have && have.rows > 0) {
      res.keptOld = true; det.keptOld = 'Amazon listed no FBA stock for this brand: the old stock is kept';
      await save();
      return res;
    }
    const key = stockKey(got.idx, got.rows);
    if (!run.full && have && st.key === key) {
      det.same = 'the build is the same as the stock held';
      await save();
      return res;
    }
    const info = await d.stock.replace(b, got.idx, got.rows);
    st.key = key;
    await save();
    res.rows = info.rows; res.changed = true;
    Object.assign(det, { bytes: info.bytes, erpAt: info.erpAt });
    d.log?.info({ brand: b, rows: info.rows, bytes: info.bytes }, 'stock from amazon: written');
    if (info.bytes > STOCK_BIG_BYTES) {
      det.big = `over 5 MB (${info.bytes} bytes): tell the team`;
      d.log?.warn({ brand: b, rows: info.rows, bytes: info.bytes }, 'stock from amazon: this brand\'s stock row is over 5 MB — tell the team');
    }
    return res;
  };
}

/** What both Amazon runners (and the compare) need, from the services: null when the database is not set up here. A brand
 *  whose Amazon login is not set fails only its own part, naming the settings. */
export function amazonDeps(s: Services): (StockAmazonDeps & CatalogAmazonDeps) | null {
  if (!s.orders || !s.catalog || !s.erpStock || !s.props) return null;
  return {
    sp: s.sp, fetch: s.fetch, sleep: s.sleep, props: s.props, log: s.log,
    loginMissing: b => missingFor(s.config, b === 'CPC' ? 'Amazon SP-API, CPC' : 'Amazon SP-API, Ridhi (SP)'),
    orders: s.orders, catalog: s.catalog, stock: s.erpStock, settings: stockSettings(s.config.AMAZON_STOCK_SETTINGS),
  };
}

/* ================================ the compare (on the droplet) ================================ */

/** The columns `sellora erp-copy --compare` puts side by side. */
export const COMPARE_COLS = ['ASIN', 'Parent ASIN', 'Total Stock', 'fulfillable', 'reserved', 'Unsellable', 'warehouse', 'inbound_working', 'inbound_shipped',
  'inbound_receiving', 'AWD Available', 'AWD Transit', 'Last 7 Days', 'Last 30 Days', 'Last 90 Days', 'Last 90 Days $', 'Air DoS'];
const CAT_COMPARE: (keyof CatalogLine)[] = ['asin', 'fnsku', 'parent_asin', 'title', 'image_url', 'color', 'size', 'sub_category', 'listing_type'];

/** Builds the brand's stock (and, with `catalogWaitMs`, its catalog) from Amazon WITHOUT writing anything or keeping any
 *  state, and puts `n` SKUs (the table's best sellers that both sides have) next to what sellora.erp_stock /
 *  sellora.catalog hold now — whichever source wrote them (repl, erp-sync). Lines of text. */
export async function compareSources(d: StockAmazonDeps & CatalogAmazonDeps, b: Brand, now: () => number, n: number, catalogWaitMs = 0): Promise<string[]> {
  const out: string[] = [];
  const state = await getJson<State>(d.props, AMAZON_STOCK_STATE, {});
  const amz = await buildStock(d, b, { ...(state[b]?.seen ?? {}) }, now);
  const held = await d.stock.get(b);
  const aCols = amz.idx.cols as string[], hCols = ((held?.idx.cols as string[]) ?? []);
  out.push(`== ${b} stock: amazon ${amz.rows.length} SKUs (built now) · held ${held?.rows.length ?? 0} SKUs (${held ? 'built ' + (Number(held.idx.at) ? new Date(Number(held.idx.at)).toISOString() : '?') : 'nothing held'})`);
  out.push(`   columns ${JSON.stringify(aCols) === JSON.stringify(hCols) ? 'the same, same order' : 'DIFFER — amazon: ' + aCols.join(' | ') + ' · held: ' + hCols.join(' | ')}`);
  const aBy = new Map(amz.rows.map(r => [String(r[0]), r])), hBy = new Map((held?.rows ?? []).map(r => [String(r[0]), r]));
  const onlyA = [...aBy.keys()].filter(k => !hBy.has(k)), onlyH = [...hBy.keys()].filter(k => !aBy.has(k));
  out.push(`   SKUs only in amazon: ${onlyA.length}${onlyA.length ? ' (' + onlyA.slice(0, 10).join(', ') + ')' : ''} · only held: ${onlyH.length}${onlyH.length ? ' (' + onlyH.slice(0, 10).join(', ') + ')' : ''}`);
  const cell = (row: unknown[] | undefined, cols: string[], c: string) => { const i = cols.indexOf(c); return row && i >= 0 ? row[i] : '—'; };
  for (const c of ['Total Stock', 'fulfillable', 'inbound_receiving', 'AWD Available', 'Last 30 Days', 'Last 90 Days $']) {
    const sum = (rows: unknown[][], cols: string[]) => Math.round(rows.reduce((t, r) => t + (Number(cell(r, cols, c)) || 0), 0) * 100) / 100;
    out.push(`   total ${c}: amazon ${sum(amz.rows, aCols)} · held ${sum(held?.rows ?? [], hCols)}`);
  }
  const picks = (held?.rows ?? []).map(r => String(r[0])).filter(k => aBy.has(k)).slice(0, n);
  for (const sku of picks) {
    const diffs = COMPARE_COLS.map(c => {
      const a = cell(aBy.get(sku), aCols, c), h = cell(hBy.get(sku), hCols, c);
      return String(a) === String(h) ? `${c}=${a}` : `${c}: amazon ${a} ≠ held ${h}`;
    });
    out.push(`   ${sku}: ` + diffs.join(' · '));
  }
  if (catalogWaitMs > 0) {
    const cat = await catalogDryRun(d, b, now, catalogWaitMs);
    if (cat.state === 'waiting') out.push(`== ${b} catalog: not compared — ${cat.why}`);
    else {
      const heldCat = new Map((await d.catalog.rows(b)).map(l => [l.sku, l])), aCat = new Map(cat.lines.map(l => [l.sku, l]));
      out.push(`== ${b} catalog: amazon ${cat.lines.length} SKUs (built now) · held ${heldCat.size}` + (cat.details.fnErr ? ` · ${cat.details.fnErr}` : ''));
      for (const sku of picks.filter(k => aCat.has(k) || heldCat.has(k))) {
        const a = aCat.get(sku), h = heldCat.get(sku);
        out.push(`   ${sku}: ` + CAT_COMPARE.map(k => (String(a?.[k] ?? '') === String(h?.[k] ?? '') ? `${k}=${a?.[k] ?? ''}` : `${k}: amazon ${a?.[k] ?? '—'} ≠ held ${h?.[k] ?? '—'}`)).join(' · '));
      }
    }
  }
  return out;
}
