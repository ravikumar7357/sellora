/* bookOpen_ — FriBooks.gs, translated: the ERP's orders and catalog handed to the readers AS IF they were the old
 * spreadsheets, so Research, SalesAnalysis, SalesLive, WeeklyPpc, V2Orders, InventoryAge and SkuPictures are ported with
 * their calculations unchanged. The rows now come from Sellora's own tables (sellora.orders, sellora.catalog — the hourly
 * copy of the ERP, core/jobs/erp-copy.ts), through the stores.
 *
 *   const books = openBooks({ orders, catalog });
 *   const ss = await books.bookOpen_(ORDERS_DATA_IDS[0]);          // or RIDHI_SHEET_ID / CPC_SHEET_ID
 *   const sh = ss.getSheetByName('Orders');                          // null for a tab the book does not have
 *   sh.getLastRow(); sh.getLastColumn(); sh.friFirstRow?.('2026-11-07');
 *   const rows = await sh.getRange(2, 1, 100, 10).getValues();       // THE ONE CHANGE: getValues() is awaited
 *
 * THE SAME AS FriBooks.gs:
 *   ORDERS books   one tab each ("Orders" for Ridhi, "CPC Orders" for CPC), 10 columns, row 1 the header:
 *                  Order ID, Purchase Date/Time (a Date, or the text when it is not a time), Date ('YYYY-MM-DD' text),
 *                  SKU, ASIN, Units, Revenue, Order Status, Sales Channel, MCF ('MCF' | 'Amazon'; '' on a padding row).
 *                  Months oldest first; the row numbers come from each month's count. A row past the end reads as a
 *                  blank row. friFirstRow(ymd) = the first row of the first month on or after that day's month.
 *   MAIN books     one tab each ("Catalog" / "CPC Catalog"), the 13 Catalog columns, row 1 the header; '' for an empty cell.
 *                  UpdatedAt is a number (ms), 0 when there is none.
 *   any other id   Apps Script opened the real spreadsheet; there are no spreadsheets here, so it throws.
 * The counts (orders) and the rows (catalog) are read when the book is opened, as FriBooks.gs did; a book is opened once
 * per openBooks() (FRI_BOOK_CACHE). A missing store throws when the book is opened ("not set up on this backend"). */
import type { Brand } from '../amazon/types.ts';
import { CATALOG_COLS, type CatalogStore } from '../db/catalog.ts';
import type { OrderRow, OrdersStore } from '../db/orders.ts';

/** Code.gs ORDERS_DATA_IDS / RIDHI_SHEET_ID / CPC_SHEET_ID — here names, not spreadsheet ids. */
export const ORDERS_DATA_IDS = ['orders:SP', 'orders:CPC'] as const;
export const RIDHI_SHEET_ID = 'main:SP';
export const CPC_SHEET_ID = 'main:CPC';
export const ORDER_COLS = ['Order ID', 'Purchase Date/Time', 'Date', 'SKU', 'ASIN', 'Units', 'Revenue', 'Order Status', 'Sales Channel', 'MCF'] as const;

export type Cell = string | number | Date;
export interface Range { getValues(): Promise<Cell[][]> }
export interface Sheet {
  getName(): string;
  getLastRow(): number;
  getLastColumn(): number;
  getRange(row: number, col: number, n?: number, w?: number): Range;
  /** Orders tabs only (FriBooks.gs): the first row (1-based) of the first month on or after 'YYYY-MM-DD'. */
  friFirstRow?(ymd: string): number;
}
export interface Book {
  getName(): string;
  getSheetByName(name: string): Sheet | null;
  getSheets(): Sheet[];
  getSpreadsheetTimeZone(): string;
}

export interface BookStores { orders: OrdersStore | null; catalog: CatalogStore | null }

const NOT_SET = 'is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY)';
const PT = 'America/Los_Angeles';
const ordersBrand = (id: string): Brand | '' => (id === ORDERS_DATA_IDS[0] ? 'SP' : id === ORDERS_DATA_IDS[1] ? 'CPC' : '');
const mainBrand = (id: string): Brand | '' => (id === RIDHI_SHEET_ID ? 'SP' : id === CPC_SHEET_ID ? 'CPC' : '');
const BLANK: Cell[] = ['', '', '', '', '', 0, 0, '', '', ''];

/** A stored order row as the sheet showed it (FriBooks.gs monthRows). */
export function orderCells(r: OrderRow): Cell[] {
  const pm = r.purchased_at == null ? NaN : Date.parse(r.purchased_at);
  return [r.order_id, Number.isNaN(pm) ? '' : new Date(pm), r.day_pt ?? '', r.sku, r.asin ?? '', Number(r.units) || 0, Number(r.revenue) || 0,
    r.status ?? '', r.channel ?? '', r.mcf == null ? '' : r.mcf ? 'MCF' : 'Amazon'];
}

/** Research.gs toMs_: a Date → its day in the script's time zone; text with a yyyy-MM-dd in it → that day; else 0. */
export function toMs_(v: unknown, scriptTz = 'Asia/Kolkata'): number {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: scriptTz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(v);
    return new Date(day + 'T00:00:00Z').getTime();
  }
  const m = String(v == null ? '' : v).match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? Date.UTC(+m[1]!, (+m[2]!) - 1, +m[3]!) : 0;
}

async function ordersBook(store: OrdersStore, b: Brand): Promise<Book> {
  const counts = await store.monthCounts(b);
  const months = Object.keys(counts).filter(ym => (counts[ym] ?? 0) > 0).sort();
  const start: number[] = [];
  let total = 0;
  months.forEach((ym, i) => { start[i] = total; total += counts[ym] ?? 0; });
  const tab = b === 'CPC' ? 'CPC Orders' : 'Orders';
  const monthOf = (k: number) => { let i = 0; while (i + 1 < months.length && start[i + 1]! <= k) i++; return i; };

  const sheet: Sheet = {
    getName: () => tab,
    getLastRow: () => total + 1,
    getLastColumn: () => 10,
    friFirstRow: (ymd: string) => { const ym = String(ymd).slice(0, 7); for (let i = 0; i < months.length; i++) if (months[i]! >= ym) return start[i]! + 2; return total + 2; },
    getRange: (row: number, col: number, n = 1, w = 1) => ({
      async getValues() {
        const lines: Cell[][] = [];
        // the rows asked for, month by month: one read per month touched
        let r = row;
        while (r < row + n) {
          if (r === 1) { lines.push([...ORDER_COLS]); r++; continue; }
          const k = r - 2;
          if (k < 0 || k >= total) { lines.push([...BLANK]); r++; continue; }
          const i = monthOf(k), ym = months[i]!, from = k - start[i]!;
          const take = Math.min(row + n - r, (counts[ym] ?? 0) - from);
          const got = await store.monthRows(b, ym, from, take);
          for (let j = 0; j < take; j++) lines.push(got[j] ? orderCells(got[j]!) : [...BLANK]);
          r += take;
        }
        return lines.map(l => l.slice(col - 1, col - 1 + w));
      },
    }),
  };
  return {
    getName: () => 'FabriCrush Inventory · ' + (b === 'CPC' ? 'CPC' : 'Ridhi') + ' orders',
    // each workbook has only its own brand's tab — a reader that tries both names must not count the brand twice
    getSheetByName: (name: string) => (name === tab ? sheet : null),
    getSheets: () => [sheet],
    getSpreadsheetTimeZone: () => PT,
  };
}

async function mainBook(store: CatalogStore, b: Brand): Promise<Book> {
  const rows = await store.rows(b);
  const data: Cell[][] = [[...CATALOG_COLS] as Cell[]].concat(rows.map((r): Cell[] => [r.sku, r.asin ?? '', r.fnsku ?? '', r.parent_asin ?? '', r.title ?? '',
    r.brand_name ?? '', r.image_url ?? '', r.color ?? '', r.size ?? '', r.sub_category ?? '', r.updated_at ? Date.parse(r.updated_at) : 0,
    r.listing_type ?? '', r.parent_title ?? '']));
  const tab = b === 'CPC' ? 'CPC Catalog' : 'Catalog';
  const sheet: Sheet = {
    getName: () => tab,
    getLastRow: () => data.length,
    getLastColumn: () => CATALOG_COLS.length,
    getRange: (row: number, col: number, n = 1, w = 1) => ({
      async getValues() {
        const out: Cell[][] = [];
        for (let r = row; r < row + n; r++) { const line = data[r - 1] ?? []; const o: Cell[] = []; for (let c = col - 1; c < col - 1 + w; c++) o.push(line[c] ?? ''); out.push(o); }
        return out;
      },
    }),
  };
  return {
    getName: () => 'FabriCrush Inventory · ' + (b === 'CPC' ? 'CPC' : 'Ridhi'),
    getSheetByName: (name: string) => (name === tab ? sheet : null),
    getSheets: () => [sheet],
    getSpreadsheetTimeZone: () => PT,
  };
}

/** The books, opened at most once each (FRI_BOOK_CACHE). */
export function openBooks(s: BookStores): { bookOpen_(id: string): Promise<Book> } {
  const cache = new Map<string, Promise<Book>>();
  return {
    bookOpen_(id: string): Promise<Book> {
      const hit = cache.get(id);
      if (hit) return hit;
      const o = ordersBrand(id), m = mainBrand(id);
      let p: Promise<Book>;
      if (o) p = s.orders ? ordersBook(s.orders, o) : Promise.reject(new Error('the orders table ' + NOT_SET));
      else if (m) p = s.catalog ? mainBook(s.catalog, m) : Promise.reject(new Error('the catalog table ' + NOT_SET));
      else p = Promise.reject(new Error('Unexpected error while getting the method or property openById on object SpreadsheetApp. (no spreadsheet "' + id + '" on this backend)'));
      p.catch(() => cache.delete(id));
      cache.set(id, p);
      return p;
    },
  };
}
