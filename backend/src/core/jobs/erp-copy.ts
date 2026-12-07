/* THE ORDERS + CATALOG COPY (batch 2) — every hour, Sellora copies the ERP's orders and catalog into its own tables
 * (sellora.orders, sellora.catalog), READ-ONLY on the ERP (core/erp/fs-docs.ts). No Amazon call: the ERP's invTick
 * (InvSync.gs) keeps fetching them from Amazon, as today.
 *
 * WHERE FROM: the settings ORDERS_SOURCE / CATALOG_SOURCE.
 *   erp-supabase (default)  the ERP's Supabase copy of the FabriCrush Inventory documents (core.fs_docs)
 *   none                    that part is not copied
 * The readers never know: they read Sellora's tables through the stores (core/data/books.ts bookOpen_). A new source is a
 * new branch here, not a change to any reader.
 *
 * ONLY WHAT CHANGED. Each ERP month (and each brand's catalog) has a change key — the set's time and size from its index
 * document, and the mirror's update_time. The keys copied last time are kept in job_cursor (ERP_COPY_STATE); a month whose
 * key is the same is not read again. --full (npm run erp-copy -- --full) copies everything.
 *
 * KEEP OLD IF EMPTY (runner.ts keepOldIfEmpty): the ERP answering NOTHING for a month or a catalog that Sellora has rows
 * for keeps Sellora's rows (the run is kept_old). The same for a month or catalog the ERP is half way through writing (a
 * chunk is missing) — tried again next hour. A month that is no longer in the ERP's summary is left as it is.
 * One brand failing does not stop the other; every part failing fails the run.
 *
 * WHAT IT WRITES: whole months (orders_replace_month) and whole catalogs (catalog_replace), each in one transaction; then
 * the live signal table:orders / table:catalog for that brand; one job_runs row per run (the runner).
 * Runs on its own only with TIMERS=1 (scheduler.ts); by hand: npm run erp-copy (on the droplet). */
import type { Brand } from '../amazon/types.ts';
import type { PropertyStore } from '../gas/properties.ts';
import type { OrdersTable } from '../db/orders.ts';
import type { CatalogLine, CatalogTable } from '../db/catalog.ts';
import type { ErpDocs } from '../erp/fs-docs.ts';
import { ERP_BRANDS, catalogKey, catalogRows, ordersMonth, ordersSummary } from '../erp/inventory.ts';
import type { JobResult } from './runner.ts';

export const ERP_COPY_JOB = 'erpCopy';
export const ERP_COPY_STATE = 'ERP_COPY_STATE';

export type OrdersSource = 'erp-supabase' | 'none';
export type CatalogSource = 'erp-supabase' | 'none';

interface CopyState { orders: Partial<Record<Brand, Record<string, string>>>; catalog: Partial<Record<Brand, string>> }

export interface ErpCopyDeps {
  ordersSource: OrdersSource;
  catalogSource: CatalogSource;
  erp: ErpDocs;
  orders: OrdersTable;
  catalog: CatalogTable;
  props: PropertyStore;
  /** live.tableWritten(table, brand) */
  tableWritten: (table: string, brand: Brand) => Promise<void>;
  full?: boolean;
  log?: { info(o: object, msg: string): void; warn(o: object, msg: string): void };
}

const msg = (e: unknown) => String(e instanceof Error ? e.message : e).slice(0, 300);

/** The catalog as the table can hold it: no empty SKU, one row per SKU (the LAST one — as SalesAnalysis / InventoryAge
 *  read it), in the ERP's order. */
export function catalogForTable(rows: CatalogLine[]): { rows: CatalogLine[]; dropped: number } {
  const last = new Map<string, number>();
  rows.forEach((r, i) => { if (r.sku) last.set(r.sku, i); });
  const out = rows.filter((r, i) => r.sku && last.get(r.sku) === i);
  return { rows: out, dropped: rows.length - out.length };
}

export async function copyFromErp(d: ErpCopyDeps): Promise<JobResult> {
  const raw = await d.props.getProperty(ERP_COPY_STATE);
  let state: CopyState = { orders: {}, catalog: {} };
  if (raw && !d.full) { try { state = { orders: {}, catalog: {}, ...JSON.parse(raw) }; } catch { /* a bad state = copy everything */ } }
  const save = () => d.props.setProperty(ERP_COPY_STATE, JSON.stringify(state));

  let written = 0, keptOld = false, parts = 0, failedParts = 0;
  const details: Record<string, unknown> = { ordersSource: d.ordersSource, catalogSource: d.catalogSource, full: !!d.full };

  for (const b of ERP_BRANDS) {
    /* ---- orders ---- */
    if (d.ordersSource !== 'none') {
      parts++;
      const o: Record<string, unknown> = { copied: [] as string[], same: 0, keptOld: [] as string[], incomplete: [] as string[], notInErp: [] as string[], rows: 0 };
      details['orders' + b] = o;
      try {
        const sum = await ordersSummary(d.erp, b);
        const old = await d.orders.monthCounts(b);
        const seen = (state.orders[b] ??= {});
        if (!sum || !Object.keys(sum.months).length) {
          if (Object.values(old).some(n => n > 0)) { keptOld = true; o.keptOld = ['(no orders summary in the ERP: every month kept)']; }
          else o.note = 'the ERP has no orders for this brand yet';
        } else {
          let changed = false;
          for (const [ym, m] of Object.entries(sum.months)) {
            if (seen[ym] === m.key && (old[ym] ?? 0) === m.count) { (o.same as number)++; continue; }
            const lines = await ordersMonth(d.erp, b, ym, m.count);
            if (!lines) { (o.incomplete as string[]).push(ym); if ((old[ym] ?? 0) > 0) keptOld = true; continue; }
            if (!lines.length && (old[ym] ?? 0) > 0) { (o.keptOld as string[]).push(ym); keptOld = true; continue; }
            const n = await d.orders.replaceMonth(b, ym, lines);
            written += n; (o.rows as number) += n; (o.copied as string[]).push(ym); changed = true;
            seen[ym] = m.key;
            await save();
          }
          for (const ym of Object.keys(old)) if (!sum.months[ym] && (old[ym] ?? 0) > 0) (o.notInErp as string[]).push(ym);
          if ((o.keptOld as string[]).length) keptOld = true;
          if (changed) await d.tableWritten('orders', b);
        }
      } catch (e) {
        failedParts++; o.error = msg(e);
        d.log?.warn({ brand: b, error: o.error }, 'erp copy: orders failed');
      }
    }

    /* ---- catalog ---- */
    if (d.catalogSource !== 'none') {
      parts++;
      const c: Record<string, unknown> = { rows: 0 };
      details['catalog' + b] = c;
      try {
        const key = await catalogKey(d.erp, b);
        const oldN = (await d.catalog.rows(b)).length;
        if (key == null) {
          if (oldN) { keptOld = true; c.keptOld = 'no catalog in the ERP: kept'; } else c.note = 'the ERP has no catalog for this brand yet';
        } else if (state.catalog[b] === key && oldN) {
          c.same = true;
        } else {
          const got = await catalogRows(d.erp, b);
          if (!got) { c.incomplete = true; if (oldN) keptOld = true; }
          else {
            const { rows, dropped } = catalogForTable(got);
            if (!rows.length && oldN) { keptOld = true; c.keptOld = 'the ERP catalog is empty: kept'; }
            else {
              const n = await d.catalog.replaceAll(b, rows);
              written += n; c.rows = n; if (dropped) c.dropped = dropped;
              state.catalog[b] = key;
              await save();
              await d.tableWritten('catalog', b);
            }
          }
        }
      } catch (e) {
        failedParts++; c.error = msg(e);
        d.log?.warn({ brand: b, error: c.error }, 'erp copy: catalog failed');
      }
    }
  }

  d.log?.info({ written, keptOld, failedParts }, 'erp copy done');
  if (parts && failedParts === parts) {
    const first = Object.values(details).find(v => v && typeof v === 'object' && 'error' in (v as object)) as { error?: string } | undefined;
    throw new Error('every part failed — first: ' + (first?.error ?? '?'));
  }
  return { rows: written, keptOld, details };
}
