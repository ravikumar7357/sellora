/* SELLORA'S OWN AMAZON ORDERS (12 Dec, the hybrid plan) — ORDERS_SOURCE=amazon. New Sellora asks Amazon for the orders
 * report itself and keeps sellora.orders exactly as the ERP's ord sets are kept, so the readers (bookOpen_ orders books,
 * children 30-day sales, daily / weekly sales) never know the difference. No ERP_SYNC, no Apps Script.
 *
 * THE RULES ARE InvSync.gs's (ridhi-apps Pricing-API/InvSync.gs, the ord + hist steps; translated, not redesigned):
 *   report       GET_FLAT_FILE_ALL_ORDERS_DATA_BY_ORDER_DATE_GENERAL, the brand's marketplace; window = whole Pacific days
 *                [start 00:00:00, end 23:59:59] in America/Los_Angeles, the end cut to now − 3 minutes (invOrdBody_)
 *   row          the same 10 fields: Order ID, Purchase Date/Time (as Amazon wrote it), Date (the Pacific purchase day; the
 *                first 10 characters when the time cannot be read), SKU, ASIN, Units (parseFloat, else 0), Revenue
 *                (item-price, parseFloat, else 0), Order Status, Sales Channel, MCF = 1 when the channel says Non-Amazon
 *                (invOrdParse_). Each becomes an order line through inventory.ts orderLine, the same as an ERP row.
 *   history      from 2025-01-01 (INV.ordStart) to today, windows of 30 days (cursor … cursor + 29), oldest first; while it
 *                is not finished the rolling pull is skipped ("the history pull will bring these dates")
 *   rolling      the last 20 Pacific days (today − 19 … today), every 6 hours (INV.ordEveryMs)
 *                (+ afterMidnight, 2 Jan 2027, Sellora's own: once the Pacific day changed since the last report was asked for, a pull is due at
 *                the next hourly run, so that yesterday is whole soon after it ended. Only while the product sales are built here)
 *   merge        per month touched: the month's rows OUTSIDE the window stay, the window's rows are the new ones; then
 *                Order ID + SKU de-duplicated keeping the LAST (the new rows win; a row with no Order ID is always kept);
 *                then sorted by purchase time (invOrdMerge_). Older months are never touched.
 *   report       created once, then asked every 15 s; still being made at the end of the run → its id is kept and asked
 *                again next run; not ready after 45 minutes → that part fails; CANCELLED = an empty window (Amazon's way
 *                of saying no orders); FATAL → that part fails (invReport_).
 *
 * WHAT IS DIFFERENT, ON PURPOSE (Sellora's own rules, listed in core/erp/README.md):
 *   - keep old: a report with NO rows for a window where Sellora already has rows leaves those rows (kept_old), where
 *     InvSync.gs would have emptied the window;
 *   - a row whose Date is not yyyy-MM-dd cannot belong to a month: it is left out and counted (InvSync.gs would have made a
 *     month called "");
 *   - the hourly job does at most RUN_BUDGET_MS of work per brand; `sellora erp-copy --full` keeps going until the history is
 *     finished (and pulls the last 20 days now, whatever the 6-hour clock says).
 * Every Amazon call is a read on the read-only list (core/amazon/writes.ts: createReport, getReport, getReportDocument; the
 * report type in SP_REPORT_TYPES_READ). The download link carries Amazon's signature: never logged, never kept. */
import type { Brand } from '../amazon/types.ts';
import type { SpApi } from '../amazon/client.ts';
import type { PropertyStore } from '../gas/properties.ts';
import { getJson, setJson } from '../gas/properties.ts';
import { formatDate, ungzip } from '../gas/utilities.ts';
import { urlFetch, type FetchLike } from '../gas/url-fetch.ts';
import { YM_RE, type OrderLine, type OrdersTable } from '../db/orders.ts';
import { ORDERS_AMAZON_STATE } from '../data/orders-upto.ts';
import { orderLine } from './inventory.ts';
import type { PartRun, PartRunner } from '../jobs/erp-copy.ts';

export const ORDERS_REPORT = 'GET_FLAT_FILE_ALL_ORDERS_DATA_BY_ORDER_DATE_GENERAL';
export { ORDERS_AMAZON_STATE };
export const PT = 'America/Los_Angeles';
export const ORD_START = '2025-01-01';
export const ORD_SYNC_DAYS = 20;
export const ORD_EVERY_MS = 6 * 3600_000;
export const POLL_MS = 15_000;
export const REPORT_MAX_MS = 45 * 60_000;
/** The hourly job's work per brand; the job's lease is 50 minutes for both brands. */
export const RUN_BUDGET_MS = 20 * 60_000;
/** `--full`: the history goes on until it is finished. */
export const FULL_BUDGET_MS = 12 * 3600_000;
const DAY = 86_400_000;

export interface OrdersAmazonDeps {
  sp: Pick<SpApi, 'spRetry_' | 'marketplaceId_'>;
  fetch: FetchLike;
  sleep: (ms: number) => Promise<void>;
  orders: OrdersTable;
  props: PropertyStore;
  log?: { info(o: object, msg: string): void; warn(o: object, msg: string): void };
  /** A pull is also due once the Pacific day has changed since the last one was asked for (core/jobs/sources.ts says when). */
  afterMidnight?: boolean;
}

interface Pending { id: string; at: number; win: string }
interface BrandState {
  /** when the last rolling pull finished (ms) */
  lastOrd?: number;
  /** when the report of that pull was asked for (ms): it holds the orders up to then */
  lastAsk?: number;
  /** the history pull: the next window starts at `cursor`; done when it passed today */
  hist?: { cursor: string; lines: number; done?: boolean };
  /** a report asked for and not ready yet, for the window `win` ('start..end') */
  rid?: Pending;
}
type State = Partial<Record<Brand, BrandState>>;

/* ---------------- days ---------------- */
export const ptDay = (ms: number) => formatDate(new Date(ms), PT, 'yyyy-MM-dd');
export const addDays = (s: string, n: number) => new Date(Date.parse(s + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

/** invOrdBody_: the window [start 00:00:00, end 23:59:59] in Pacific time; the end no later than now − 3 minutes; null when
 *  nothing is left. */
export function ordersBody(startStr: string, endStr: string, marketplaceId: string, nowMs: number) {
  const laISO = (d: string, hms: string) => {
    const off = formatDate(new Date(d + 'T12:00:00Z'), PT, 'Z');
    return d + 'T' + hms + off.slice(0, 3) + ':' + off.slice(3);
  };
  const start = new Date(laISO(startStr, '00:00:00'));
  let end = new Date(laISO(endStr, '23:59:59'));
  if (end.getTime() > nowMs) end = new Date(nowMs - 3 * 60_000);
  if (start.getTime() >= end.getTime()) return null;
  return { reportType: ORDERS_REPORT, marketplaceIds: [marketplaceId], dataStartTime: start.toISOString(), dataEndTime: end.toISOString() };
}

/** parseFloat, else 0 (SpApi.gs num_). */
const num = (v: unknown) => { const f = parseFloat(String(v ?? '')); return Number.isNaN(f) ? 0 : f; };

/** invOrdParse_: the report's rows as the ERP's 10 columns, then as order lines. */
export function parseOrders(tsv: string): unknown[][] {
  const lines = String(tsv || '').split(/\r?\n/);
  if (lines.length < 2) return [];
  const H: Record<string, number> = {};
  lines[0]!.split('\t').forEach((h, i) => { H[h.trim().toLowerCase()] = i; });
  const at = (c: string[], k: string) => (H[k] === undefined ? undefined : c[H[k]!]);
  const out: unknown[][] = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const c = lines[i]!.split('\t'), purch = at(c, 'purchase-date') || '', chan = at(c, 'sales-channel') || '';
    const pd = new Date(purch);
    const dateStr = Number.isNaN(pd.getTime()) ? String(purch).slice(0, 10) : formatDate(pd, PT, 'yyyy-MM-dd');
    out.push([at(c, 'amazon-order-id') || '', purch, dateStr, at(c, 'sku') || '', at(c, 'asin') || '',
      num(at(c, 'quantity')), num(at(c, 'item-price')), at(c, 'order-status') || '', chan, /non-amazon/i.test(chan) ? 1 : 0]);
  }
  return out;
}

/** The months from start's to end's (yyyy-MM), in order. */
export function monthsBetween(startStr: string, endStr: string): string[] {
  const out: string[] = [];
  const d = new Date(startStr.slice(0, 7) + '-01T00:00:00Z');
  while (d.toISOString().slice(0, 7) <= endStr.slice(0, 7)) { out.push(d.toISOString().slice(0, 7)); d.setUTCMonth(d.getUTCMonth() + 1); }
  return out;
}

const inWindow = (l: OrderLine, startStr: string, endStr: string) => !!l.day_pt && l.day_pt >= startStr && l.day_pt <= endStr;

/** invOrdMerge_ for one month: the old rows outside the window + the new ones; Order ID + SKU once (the last); by purchase time. */
export function mergeMonth(old: OrderLine[], fresh: OrderLine[], startStr: string, endStr: string): OrderLine[] {
  let keep = old.filter(l => !inWindow(l, startStr, endStr)).concat(fresh);
  const last = new Map<string, number>();
  keep.forEach((l, i) => { if (l.order_id) last.set(l.order_id + '|' + l.sku, i); });
  keep = keep.filter((l, i) => !l.order_id || last.get(l.order_id + '|' + l.sku) === i);
  const t = (l: OrderLine) => l.purchased_at ?? '';
  return keep.sort((x, y) => (t(x) < t(y) ? -1 : t(x) > t(y) ? 1 : 0));
}

type Got = { text: string } | { notYet: true };

export function ordersFromAmazon(d: OrdersAmazonDeps): PartRunner {
  return async (b: Brand, run): Promise<PartRun> => {
    const now = run.now, t0 = now(), deadline = Math.min(t0 + (run.full ? FULL_BUDGET_MS : RUN_BUDGET_MS), run.deadline ?? Infinity);
    const state = await getJson<State>(d.props, ORDERS_AMAZON_STATE, {});
    const st: BrandState = (state[b] ??= {});
    const save = () => setJson(d.props, ORDERS_AMAZON_STATE, state);
    const mp = d.sp.marketplaceId_(b);
    const res: PartRun = { rows: 0, changed: false, details: {} };
    const det = res.details!;
    let asked = 0;                                                       // when the report in hand was asked for

    /** invReport_: create once, then poll; null-like notYet when the run's time is up. */
    const report = async (startStr: string, endStr: string): Promise<Got> => {
      const win = startStr + '..' + endStr;
      const body = ordersBody(startStr, endStr, mp, now());
      if (!body) return { text: '' };
      if (st.rid && st.rid.win !== win) delete st.rid;                 // a report for another window: not ours any more
      if (!st.rid) {
        const r = await d.sp.spRetry_<{ reportId?: string }>(b, '/reports/2021-06-30/reports', 'post', body);
        if (!r?.reportId) throw new Error('createReport answered no reportId');
        st.rid = { id: String(r.reportId), at: now(), win };
        await save();
      }
      const rid = st.rid;
      asked = rid.at;
      while (now() < deadline - 25_000) {
        await d.sleep(POLL_MS);
        const r = await d.sp.spRetry_<{ processingStatus?: string; reportDocumentId?: string }>(b, '/reports/2021-06-30/reports/' + rid.id, 'get');
        if (r?.processingStatus === 'DONE') {
          const doc = await d.sp.spRetry_<{ url?: string; compressionAlgorithm?: string }>(b, '/reports/2021-06-30/documents/' + r.reportDocumentId, 'get');
          if (!doc?.url) throw new Error('getReportDocument answered no download link');
          const resp = await urlFetch(String(doc.url), { muteHttpExceptions: true, timeoutMs: 300_000 }, d.fetch);
          if (resp.getResponseCode() >= 300) throw new Error('the report download answered ' + resp.getResponseCode());
          let blob = resp.getBlob();
          if (doc.compressionAlgorithm === 'GZIP') blob = ungzip(blob);
          delete st.rid; await save();
          return { text: blob.getDataAsString('UTF-8') };
        }
        if (r?.processingStatus === 'FATAL' || r?.processingStatus === 'CANCELLED') {
          delete st.rid; await save();
          if (r.processingStatus === 'CANCELLED') return { text: '' };   // no orders in the window: an empty window, not a fault
          throw new Error(ORDERS_REPORT + ' ended FATAL');
        }
      }
      if (now() - rid.at > REPORT_MAX_MS) { delete st.rid; await save(); throw new Error(ORDERS_REPORT + ' not ready after 45 minutes'); }
      return { notYet: true };
    };

    /** invOrdMerge_ over every month the window touches; keep-old when the report had no rows but Sellora has some. */
    const merge = async (startStr: string, endStr: string, rows: unknown[][]) => {
      const fresh = new Map<string, OrderLine[]>();
      for (const ym of monthsBetween(startStr, endStr)) fresh.set(ym, []);
      let badDate = 0;
      for (const r of rows) {
        const l = orderLine(r), ym = String(r[2] ?? '').slice(0, 7);
        if (!YM_RE.test(ym) || !l.day_pt) { badDate++; continue; }
        (fresh.get(ym) ?? fresh.set(ym, []).get(ym)!).push(l);
      }
      if (badDate) det.badDate = ((det.badDate as number) ?? 0) + badDate;
      const counts = await d.orders.monthCounts(b);
      if (!rows.length) {
        const had = [...fresh.keys()].filter(ym => (counts[ym] ?? 0) > 0);
        if (had.length) {
          res.keptOld = true;
          det.keptOld = [...new Set([...((det.keptOld as string[]) ?? []), `${startStr}..${endStr} (no orders in the report)`])];
          return;
        }
      }
      for (const [ym, lines] of [...fresh.entries()].sort()) {
        const n = counts[ym] ?? 0;
        const old = n ? (await d.orders.monthRows(b, ym, 0, n)) as OrderLine[] : [];
        const merged = mergeMonth(old.map(o => ({
          order_id: o.order_id, purchased_at: o.purchased_at, day_pt: o.day_pt, sku: o.sku, asin: o.asin, units: o.units,
          revenue: o.revenue, status: o.status, channel: o.channel, mcf: o.mcf,
        })), lines, startStr, endStr);
        if (!merged.length && !n) continue;                              // nothing then, nothing now
        res.rows += await d.orders.replaceMonth(b, ym, merged);
        res.changed = true;
        ((det.months as string[]) ??= []).push(ym);
      }
    };

    const today = ptDay(t0);
    /* ---- the history (hist): until it is finished, the rolling pull waits ---- */
    const h = (st.hist ??= { cursor: ORD_START, lines: 0 });
    if (!h.done) {
      while (h.cursor <= today && now() < deadline - 60_000) {
        let end = addDays(h.cursor, 29); if (end > today) end = today;
        const got = await report(h.cursor, end);
        if ('notYet' in got) { det.history = `at ${h.cursor}: Amazon is preparing the report…`; return res; }
        const rows = parseOrders(got.text);
        await merge(h.cursor, end, rows);
        h.lines += rows.length;
        h.cursor = addDays(end, 1);
        await save();
      }
      if (h.cursor <= today) { det.history = `through ${addDays(h.cursor, -1)} (${h.lines} lines so far)`; return res; }
      h.done = true; st.lastOrd = now(); st.lastAsk = asked || now();
      await save();
      det.history = `done: ${h.lines} order lines, ${ORD_START} → ${today}`;
      return res;
    }

    /* ---- the rolling pull (ord): the last 20 Pacific days, every 6 hours ---- */
    const dayOver = !!d.afterMidnight && !!st.lastOrd && ptDay(st.lastAsk ?? st.lastOrd) !== today;
    if (!run.full && !st.rid && !dayOver && st.lastOrd && t0 - st.lastOrd < ORD_EVERY_MS) {
      det.same = 'next pull after ' + new Date(st.lastOrd + ORD_EVERY_MS).toISOString();
      return res;
    }
    const start = st.rid ? st.rid.win.slice(0, 10) : addDays(today, -(ORD_SYNC_DAYS - 1));
    const end = st.rid ? st.rid.win.slice(12) : today;
    const got = await report(start, end);
    if ('notYet' in got) { det.rolling = 'Amazon is preparing the report…'; return res; }
    const rows = parseOrders(got.text);
    await merge(start, end, rows);
    st.lastOrd = now(); st.lastAsk = asked || now();
    await save();
    det.rolling = `${rows.length} order lines, ${start} → ${end}`;
    return res;
  };
}
