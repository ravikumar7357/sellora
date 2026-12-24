/* THE ORDERS, CATALOG + STOCK COPY — every hour, Sellora copies the ERP's orders, catalog and stock into its own tables
 * (sellora.orders, sellora.catalog, sellora.erp_stock), READ-ONLY on the ERP, through the ERP team's endpoint ERP_SYNC
 * (core/erp/sync-docs.ts; docs/erp-sync-endpoint-2026-12-10.md). No Amazon call: the ERP's invTick (InvSync.gs) keeps
 * fetching them from Amazon, as today.
 *
 * WHERE FROM: the settings ORDERS_SOURCE / CATALOG_SOURCE / STOCK_SOURCE.
 *   erp-sync (default)   the endpoint
 *   none                 that part is not copied (and not read)
 * The readers never know: they read Sellora's tables through the stores (core/data/books.ts bookOpen_; the live job's MSI
 * part reads erp_stock). A new source is a new branch here, not a change to any reader.
 *
 * ONLY WHAT CHANGED. Each cycle asks /erp-sync/list ONCE per set (ord, cat, inv) per brand: every chunk's update time,
 * no rows. A set's change key (core/erp/inventory.ts setKey) is compared with the one kept from the last copy in job_cursor
 * (ERP_COPY_STATE); only a set that moved is read. The unit is a whole set — one month of orders, a brand's catalog, a
 * brand's stock — because Sellora replaces whole months, catalogs and stock rows. The hand edits (catedit/<B>) are in no
 * list, so they are asked with `since` = their update time kept last time (an unchanged one costs one small call).
 * A quiet hour is 8 requests. --full (npm run erp-copy -- --full) is the same cycle with the comparison switched off.
 *
 * KEEP OLD (runner.ts keepOldIfEmpty): Sellora's rows stay, and the run is kept_old, when
 *   - the ERP answers NOTHING for orders / a catalog / stock that Sellora has rows for;
 *   - a set is INCOMPLETE in the ERP (inventory.ts readSet: a chunk missing after the index was read once more, or a chunk
 *     STRICTLY newer than its index) — the set and both times go to the log, it is tried again next hour, and after more
 *     than 12 hours in a row jobAlert_ is called ONCE for that set (a mail only when JOB_MAILS or MAIL_OUT is 1);
 *   - a part FAILS (the endpoint down, 200 + ok:false, 429 that does not clear, a broken answer): that part's error is in
 *     the run's details, the other parts go on. Every part failing fails the run.
 *   A refused token (401) stops the run at once, naming ERP_SYNC_TOKEN. A month no longer in the ERP's summary is left as
 *   it is.
 *
 * WHAT IT WRITES: whole months (orders_replace_month), whole catalogs (catalog_replace), one stock row per brand
 * (erp_stock), each in one transaction; then the live signal table:orders / table:catalog / table:erp_stock for that brand;
 * one job_runs row per run (the runner). Stock: rows and bytes per brand go to the log and the run's details on every
 * copy; a brand's row over 5 MB says so (tell the team).
 * Runs on its own only with TIMERS=1 (scheduler.ts); by hand: npm run erp-copy (on the droplet: sellora erp-copy). */
import type { Brand } from '../amazon/types.ts';
import type { PropertyStore } from '../gas/properties.ts';
import type { OrdersTable } from '../db/orders.ts';
import type { CatalogLine, CatalogTable } from '../db/catalog.ts';
import { STOCK_BIG_BYTES, type ErpStockStore } from '../db/erp-stock.ts';
import { ErpSyncError, type ErpSync } from '../erp/sync-docs.ts';
import { ERP_BRANDS, catalogEdits, catalogLines, catalogSet, monthKeys, ordersMonth, ordersTop, setKey, stockSet, timeMs, type Incomplete } from '../erp/inventory.ts';
import type { JobResult } from './runner.ts';

export const ERP_COPY_JOB = 'erpCopy';
export const ERP_COPY_STATE = 'ERP_COPY_STATE';
/** A set incomplete for longer than this, hour after hour, is told to a person once (jobAlert_). */
export const INCOMPLETE_ALERT_MS = 12 * 3600_000;

export type ErpSource = 'erp-sync' | 'none' | 'repl' | 'amazon';

/* OTHER SOURCES (12 Dec, the hybrid plan). A part whose source is not erp-sync / none is handed to a PartRunner, one per
 * part and source, registered in core/jobs/sources.ts (each person adds their own line there, so nobody edits this file
 * for a new source). The runner writes through the same stores (orders.replaceMonth, catalog.replaceAll, stock.replace)
 * and keeps its own place in job_cursor if it needs one. This file only counts, signals and logs. */
export type PartName = 'orders' | 'catalog' | 'stock';
export interface PartRun {
  /** rows written this run */
  rows: number;
  /** Sellora's old rows were kept (the source answered nothing / was incomplete) */
  keptOld?: boolean;
  /** something was written: the live signal table:<part> is sent for this brand */
  changed?: boolean;
  /** what goes into the run's details for this part and brand */
  details?: Record<string, unknown>;
}
/** `deadline` (ms): when this run's work must end, shared by every part and brand of the run (RUN_WORK_MS, or
 *  FULL_WORK_MS with --full). A runner stops starting new work by then and carries on next run. */
export type PartRunner = (brand: Brand, run: { full: boolean; now: () => number; deadline?: number }) => Promise<PartRun>;
/** The work of one hourly run, for every part of both brands together: under the job's 50-minute lease, so a run never
 *  outlives its lease and two runs never overlap. */
export const RUN_WORK_MS = 45 * 60_000;
/** --full (by hand, e.g. the orders history): as long as it takes, up to 12 hours. */
export const FULL_WORK_MS = 12 * 3600_000;
const PART_TABLE: Record<PartName, string> = { orders: 'orders', catalog: 'catalog', stock: 'erp_stock' };

interface CopyState {
  v: 2;
  /** Per brand: the summary's update time; per month its change key and the summary's count when it was copied (0 = a
   *  month with no rows: nothing copied, nothing to compare). */
  orders: Partial<Record<Brand, { top: number | null; months: Record<string, { k: string; n: number }> }>>;
  /** Per brand: the catalog set's change key; the hand edits' update time ('' = there are none). */
  catalog: Partial<Record<Brand, { k: string; edit: string }>>;
  stock: Partial<Record<Brand, string>>;
  /** Sets incomplete right now ('ord SP 2026-12', 'cat SP', 'inv CPC'): since when, and whether a person was told. */
  incomplete: Record<string, { since: number; alerted?: boolean }>;
}
const freshState = (): CopyState => ({ v: 2, orders: {}, catalog: {}, stock: {}, incomplete: {} });

export interface ErpCopyDeps {
  ordersSource: ErpSource;
  catalogSource: ErpSource;
  stockSource: ErpSource;
  /** null when no part reads ERP_SYNC */
  erp: ErpSync | null;
  /** the runners for the parts whose source is not erp-sync / none (core/jobs/sources.ts) */
  others?: Partial<Record<PartName, PartRunner>>;
  orders: OrdersTable;
  catalog: CatalogTable;
  stock: ErpStockStore;
  props: PropertyStore;
  /** live.tableWritten(table, brand) */
  tableWritten: (table: string, brand: Brand) => Promise<void>;
  full?: boolean;
  log?: { info(o: object, msg: string): void; warn(o: object, msg: string): void };
  /** core's jobAlert_ (core/jobs/alert.ts startAlert): never throws, never waited for; mails only when JOB_MAILS or MAIL_OUT is 1. */
  alert?: (job: string, msg: string) => void;
  now?: () => number;
}

const msg = (e: unknown) => String(e instanceof Error ? e.message : e).slice(0, 300);
/** A problem every further request would hit too: the run stops instead of asking again and again. */
const stopsTheRun = (e: unknown) => e instanceof ErpSyncError && (e.kind === 'token' || e.kind === 'settings');

/** The catalog as the table can hold it: no empty SKU, one row per SKU (the LAST one — as SalesAnalysis / InventoryAge
 *  read it), in the ERP's order. */
export function catalogForTable(rows: CatalogLine[]): { rows: CatalogLine[]; dropped: number } {
  const last = new Map<string, number>();
  rows.forEach((r, i) => { if (r.sku) last.set(r.sku, i); });
  const out = rows.filter((r, i) => r.sku && last.get(r.sku) === i);
  return { rows: out, dropped: rows.length - out.length };
}

export async function copyFromErp(d: ErpCopyDeps): Promise<JobResult> {
  const now = d.now ?? Date.now;
  const runDeadline = now() + (d.full ? FULL_WORK_MS : RUN_WORK_MS);
  let state = freshState();
  const raw = await d.props.getProperty(ERP_COPY_STATE);
  if (raw) {
    try {
      const j = JSON.parse(raw) as Partial<CopyState>;
      // a state from before ERP_SYNC (no v: 2) has other keys: everything is read once
      if (j && j.v === 2) state = d.full ? { ...freshState(), incomplete: j.incomplete ?? {} } : { ...freshState(), ...j };
    } catch { /* a bad state = copy everything */ }
  }
  const save = () => d.props.setProperty(ERP_COPY_STATE, JSON.stringify(state));

  let written = 0, keptOld = false, parts = 0, failedParts = 0;
  const details: Record<string, unknown> = { ordersSource: d.ordersSource, catalogSource: d.catalogSource, stockSource: d.stockSource, full: !!d.full };

  /** An incomplete set: into the log with both times; told to a person once when it has lasted more than 12 hours. */
  const incomplete = async (name: string, r: Incomplete) => {
    d.log?.warn({ set: name, why: r.why, index: r.index, indexTime: r.indexTime, chunk: r.chunk ?? null, chunkTime: r.chunkTime ?? null },
      'erp copy: this set is incomplete in the ERP — the old copy is kept, tried again next hour');
    const e = (state.incomplete[name] ??= { since: now() });
    if (!e.alerted && now() - e.since > INCOMPLETE_ALERT_MS) {
      e.alerted = true;
      d.alert?.(ERP_COPY_JOB, `The ERP's set "${name}" has been incomplete for more than 12 hours (since ${new Date(e.since).toISOString()}): ${r.why}. `
        + `Index ${r.index} at ${r.indexTime ?? '?'}` + (r.chunk ? `, chunk ${r.chunk} at ${r.chunkTime ?? 'missing'}` : '') + '. Sellora keeps its old copy. Ask the ERP team.');
    }
  };
  const complete = (name: string) => { delete state.incomplete[name]; };
  const completeAll = (prefix: string) => { for (const k of Object.keys(state.incomplete)) if (k === prefix || k.startsWith(prefix + ' ')) delete state.incomplete[k]; };

  const sync = (): ErpSync => {
    if (!d.erp) throw new ErpSyncError('settings', 'ERP_SYNC_URL / ERP_SYNC_TOKEN are not set');
    return d.erp;
  };
  /** A part from another source (sources.ts): counted, signalled and logged here; its error fails only that part. */
  const other = async (part: PartName, source: ErpSource, b: Brand) => {
    parts++;
    const o: Record<string, unknown> = { source, rows: 0 };
    details[part + b] = o;
    try {
      const runner = d.others?.[part];
      if (!runner) throw new Error(`${part} source "${source}" is not built yet`);
      const r = await runner(b, { full: !!d.full, now, deadline: runDeadline });
      Object.assign(o, r.details ?? {}, { rows: r.rows });
      written += r.rows;
      if (r.keptOld) keptOld = true;
      if (r.changed) await d.tableWritten(PART_TABLE[part], b);
    } catch (e) {
      failedParts++; o.error = msg(e);
      d.log?.warn({ brand: b, part, source, error: o.error }, `erp copy: ${part} (${source}) failed`);
    }
  };

  try {
    for (const b of ERP_BRANDS) {
      /* ---- orders ---- */
      if (d.ordersSource !== 'erp-sync' && d.ordersSource !== 'none') await other('orders', d.ordersSource, b);
      else if (d.ordersSource !== 'none') {
        parts++;
        const o: Record<string, unknown> = { copied: [] as string[], same: 0, keptOld: [] as string[], incomplete: [] as string[], notInErp: [] as string[], rows: 0 };
        details['orders' + b] = o;
        try {
          const list = await sync().list('ord', b);
          const old = await d.orders.monthCounts(b);
          const st = (state.orders[b] ??= { top: null, months: {} });
          const keys = monthKeys(list);
          const quiet = !d.full && !!list.index && st.top != null && st.top === timeMs(list.index.updateTime)
            && [...new Set([...Object.keys(st.months), ...keys.keys()])].every(ym => {
              const m = st.months[ym];
              return !!m && m.k === (keys.get(ym) ?? '') && (m.n === 0 || (old[ym] ?? 0) === m.n);
            });
          const sum = quiet || !list.index ? null : await ordersTop(sync(), b);
          if (quiet) {
            o.same = Object.values(st.months).filter(m => m.n > 0).length;
            completeAll('ord ' + b);
          } else if (!sum || !Object.values(sum.counts).some(n => n > 0)) {
            if (Object.values(old).some(n => n > 0)) { keptOld = true; o.keptOld = ['(no orders summary in the ERP: every month kept)']; }
            else o.note = 'the ERP has no orders for this brand yet';
          } else {
            let changed = false;
            for (const [ym, count] of Object.entries(sum.counts)) {
              const name = `ord ${b} ${ym}`, listKey = keys.get(ym) ?? '';
              if (count <= 0) { st.months[ym] = { k: listKey, n: 0 }; complete(name); continue; }
              const m = st.months[ym];
              if (!d.full && m && m.k === listKey && m.n === count && (old[ym] ?? 0) === count) { (o.same as number)++; complete(name); continue; }
              const got = await ordersMonth(sync(), b, ym, count);
              if (got.state === 'incomplete') {
                (o.incomplete as string[]).push(ym);
                if ((old[ym] ?? 0) > 0) keptOld = true;
                await incomplete(name, got);
                continue;
              }
              complete(name);
              if (!got.lines.length && (old[ym] ?? 0) > 0) { (o.keptOld as string[]).push(ym); keptOld = true; continue; }
              const n = await d.orders.replaceMonth(b, ym, got.lines);
              written += n; (o.rows as number) += n; (o.copied as string[]).push(ym); changed = true;
              st.months[ym] = { k: got.key, n: count };
              await save();
            }
            // months Sellora knows that the summary no longer counts: their rows stay (notInErp); nothing to compare next hour
            for (const ym of new Set([...Object.keys(st.months), ...keys.keys(), ...Object.keys(old)])) {
              if ((sum.counts[ym] ?? 0) > 0) continue;
              if ((old[ym] ?? 0) > 0) (o.notInErp as string[]).push(ym);
              if (st.months[ym] || keys.has(ym)) st.months[ym] = { k: keys.get(ym) ?? '', n: 0 };
            }
            (o.notInErp as string[]).sort();
            st.top = timeMs(sum.updateTime);
            if ((o.keptOld as string[]).length) keptOld = true;
            if (changed) await d.tableWritten('orders', b);
          }
        } catch (e) {
          if (stopsTheRun(e)) throw e;
          failedParts++; o.error = msg(e);
          d.log?.warn({ brand: b, error: o.error }, 'erp copy: orders failed');
        }
      }

      /* ---- catalog ---- */
      if (d.catalogSource !== 'erp-sync' && d.catalogSource !== 'none') await other('catalog', d.catalogSource, b);
      else if (d.catalogSource !== 'none') {
        parts++;
        const c: Record<string, unknown> = { rows: 0 };
        details['catalog' + b] = c;
        const name = 'cat ' + b;
        try {
          const list = await sync().list('cat', b);
          const oldN = (await d.catalog.rows(b)).length;
          const st = state.catalog[b];
          if (!list.index) {
            if (oldN) { keptOld = true; c.keptOld = 'no catalog in the ERP: kept'; } else c.note = 'the ERP has no catalog for this brand yet';
          } else {
            let ed = await catalogEdits(sync(), b, !d.full && st?.edit ? st.edit : undefined);
            const editMoved = ed.state === 'doc' ? ed.updateTime !== (st?.edit ?? '') || !st : ed.state === 'none' ? (st?.edit ?? '') !== '' : false;
            if (!d.full && st && st.k === setKey(list.index.updateTime, list.docs) && !editMoved && oldN) {
              c.same = true;
              complete(name);
            } else {
              const got = await catalogSet(sync(), b);
              if (got.state === 'none') {
                if (oldN) { keptOld = true; c.keptOld = 'no catalog in the ERP: kept'; } else c.note = 'the ERP has no catalog for this brand yet';
              } else if (got.state === 'incomplete') {
                c.incomplete = true; if (oldN) keptOld = true;
                await incomplete(name, got);
              } else {
                complete(name);
                if (ed.state === 'unchanged') ed = await catalogEdits(sync(), b);   // the set moved, the edits did not: their body is needed
                const edits = ed.state === 'doc' ? ed.edits : {};
                const { rows, dropped } = catalogForTable(catalogLines(got.rows, edits));
                if (!rows.length && oldN) { keptOld = true; c.keptOld = 'the ERP catalog is empty: kept'; }
                else {
                  const n = await d.catalog.replaceAll(b, rows);
                  written += n; c.rows = n; if (dropped) c.dropped = dropped;
                  state.catalog[b] = { k: got.key, edit: ed.state === 'doc' ? ed.updateTime : ed.state === 'none' ? '' : st?.edit ?? '' };
                  await save();
                  await d.tableWritten('catalog', b);
                }
              }
            }
          }
        } catch (e) {
          if (stopsTheRun(e)) throw e;
          failedParts++; c.error = msg(e);
          d.log?.warn({ brand: b, error: c.error }, 'erp copy: catalog failed');
        }
      }

      /* ---- stock ---- */
      if (d.stockSource !== 'erp-sync' && d.stockSource !== 'none') await other('stock', d.stockSource, b);
      else if (d.stockSource !== 'none') {
        parts++;
        const s: Record<string, unknown> = { rows: 0 };
        details['stock' + b] = s;
        const name = 'inv ' + b;
        try {
          const list = await sync().list('inv', b);
          const have = await d.stock.info(b);
          const none = () => { if (have) { keptOld = true; s.keptOld = 'no stock in the ERP: kept'; } else s.note = 'the ERP has no stock for this brand yet'; };
          if (have) { s.has = have.rows; s.bytes = have.bytes; s.erpAt = have.erpAt; }
          if (!list.index) none();
          else if (!d.full && have && state.stock[b] === setKey(list.index.updateTime, list.docs)) {
            s.same = true;
            complete(name);
          } else {
            const got = await stockSet(sync(), b);
            if (got.state === 'none') none();
            else if (got.state === 'incomplete') {
              s.incomplete = got.why; if (have) keptOld = true;
              await incomplete(name, got);
            } else {
              complete(name);
              if (!got.rows.length && have && have.rows > 0) { keptOld = true; s.keptOld = 'the ERP stock is empty: kept'; }
              else {
                const info = await d.stock.replace(b, got.idx, got.rows);
                written += info.rows; s.rows = info.rows; s.has = info.rows; s.bytes = info.bytes; s.erpAt = info.erpAt;
                d.log?.info({ brand: b, rows: info.rows, bytes: info.bytes, erpAt: info.erpAt }, 'erp copy: stock copied');
                if (info.bytes > STOCK_BIG_BYTES) {
                  s.big = `over 5 MB (${info.bytes} bytes): tell the team`;
                  d.log?.warn({ brand: b, rows: info.rows, bytes: info.bytes }, 'erp copy: this brand\'s stock row is over 5 MB — tell the team');
                }
                state.stock[b] = got.key;
                await save();
                await d.tableWritten('erp_stock', b);
              }
            }
          }
        } catch (e) {
          if (stopsTheRun(e)) throw e;
          failedParts++; s.error = msg(e);
          d.log?.warn({ brand: b, error: s.error }, 'erp copy: stock failed');
        }
      }
    }
  } finally {
    await save().catch(() => undefined);   // the incomplete streaks and what was copied, whatever happened after
  }

  details.requests = d.erp?.sent ?? 0;
  d.log?.info({ written, keptOld, failedParts, requests: d.erp?.sent ?? 0 }, 'erp copy done');
  if (parts && failedParts === parts) {
    const first = Object.values(details).find(v => v && typeof v === 'object' && 'error' in (v as object)) as { error?: string } | undefined;
    throw new Error('every part failed — first: ' + (first?.error ?? '?'));
  }
  return { rows: written, keptOld, details };
}
