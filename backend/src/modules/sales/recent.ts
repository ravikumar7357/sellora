/* THE LIVE TOP-UP — WeeklyPpc.gs dailyRecent_, translated line for line (batch 5, 8 Dec 2026).
 *
 *   GET ?daily=recent&days=   → { ok, days, at, d: { SP: { date: [sales, units, orders] }, CPC: …, SHOP: … } [, shopError] }
 *
 * Just the last few days, read from the TAIL of each orders book (bookOpen_, core/data/books.ts: book 0 = Ridhi, book 1 =
 * CPC). New orders are appended, so the answer is in the last few thousand rows. If the tail holds nothing recent (a book
 * ordered newest-first), the head is read instead. The same exclusions as every sales figure: MCF, other marketplaces and
 * cancelled rows are left out. A book that cannot be opened is skipped (no error), as Apps Script does.
 *
 * Ridhi's Shopify store (only Ridhi's: nothing sets the CPC store here) for the same window, when SHOPIFY_STORE and
 * SHOPIFY_TOKEN are both set — read-only (core/shopify/shopify.ts). A Shopify failure is reported in shopError (160
 * characters); the Amazon figures still go out.
 * TO BE REMOVED AFTER VISHESH'S PRs (19 Dec 2026, Vansh: no Shopify in new Sellora): this Shopify part stays only because
 * test/sales-5-reads.test.ts (#37) pins it. It asks nothing unless SHOPIFY_STORE and SHOPIFY_TOKEN are both set; the page
 * no longer shows SHOP or shopError, and tools/parity.ts ignores them. */
import { formatDate } from '../../core/gas/utilities.ts';
import { ORDERS_DATA_IDS, openBooks, toMs_, type Sheet } from '../../core/data/books.ts';
import { hasShopSetting, shopifyDaily_ } from '../../core/shopify/shopify.ts';
import { ORDERS_PT, chanOk_ } from '../listing/sales30.ts';
import { msgOf, nowStamp_, type J, type SalesDeps } from './plumbing.ts';

type Day = [number, number, number];

export async function dailyRecent_(d: SalesDeps, days: unknown): Promise<J> {
  const back = Math.min(Math.max(Number(days) || 5, 1), 40);
  const todayStr = formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd');
  const cutoff = new Date(todayStr + 'T00:00:00Z').getTime() - back * 86400000;
  // SIZED BY THE WINDOW ASKED FOR: 2,000 rows a day is well clear of the busiest day either book has had; a tail that stops
  // short would report a day with no orders, which reads as a bad day rather than an unread one.
  const TAIL = Math.min(200000, Math.max(20000, back * 2000));
  const out: J = {};
  const books = openBooks({ orders: d.orders, catalog: d.catalog });
  const tz = d.config.SCRIPT_TZ;

  for (let ix = 0; ix < ORDERS_DATA_IDS.length; ix++) {
    const brand = ix === 0 ? 'SP' : 'CPC';
    let sh: Sheet | null = null;
    try {
      const ss = await books.bookOpen_(ORDERS_DATA_IDS[ix]!);
      ['Orders', 'CPC Orders'].forEach(t => { if (!sh) sh = ss.getSheetByName(t); });
    } catch { continue; }
    if (!sh) continue;
    const sheet: Sheet = sh;
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) continue;

    const scan = async (startRow: number, n: number): Promise<Record<string, Day>> => {
      const got: Record<string, Day> = {};
      // NARROW ON THE DATE COLUMN FIRST, then read the full rows only for the band that is in range. No assumption is made
      // about the sheet's order: the band is the first to the last row whose date falls in the window, and the loop below
      // still filters every row it reads.
      const dcol = await sheet.getRange(startRow, 3, n, 1).getValues();
      let lo = -1, hi = -1;
      for (let q = 0; q < n; q++) {
        const qMs = toMs_(dcol[q]![0], tz);
        if (!qMs || qMs < cutoff) continue;
        if (lo < 0) lo = q;
        hi = q;
      }
      if (lo < 0) return got;                        // nothing in this stretch falls in the window
      const data = await sheet.getRange(startRow + lo, 1, hi - lo + 1, 10).getValues();
      let lastMs = -1, lastDay = '', lastOid: string | undefined;   // Apps Script keeps it as got._last, deleted at the end
      for (let i = 0; i < data.length; i++) {
        const r = data[i]!;
        if (String(r[9] || '').toUpperCase() === 'MCF') continue;
        if (!chanOk_(r[8])) continue;                // other marketplaces, other currencies
        if (String(r[7] || '').toLowerCase() === 'cancelled') continue;
        const dMs = toMs_(r[2], tz); if (!dMs || dMs < cutoff) continue;
        if (dMs !== lastMs) { lastMs = dMs; lastDay = formatDate(new Date(dMs), 'UTC', 'yyyy-MM-dd'); }
        const b = got[lastDay] || (got[lastDay] = [0, 0, 0]);
        b[0] += Number(r[6]) || 0; b[1] += Number(r[5]) || 0;
        const oid = r[0] ? String(r[0]) : '';
        if (oid && oid !== lastOid) { b[2] += 1; lastOid = oid; }
      }
      return got;
    };

    const n = Math.min(TAIL, lastRow - 1);
    let res = await scan(lastRow - n + 1, n);
    if (!Object.keys(res).length) res = await scan(2, n);      // sheet is newest-first after all
    Object.keys(res).forEach(x => {
      const b = (out[brand] || (out[brand] = {}));
      b[x] = res[x];
    });
  }

  // Shopify for the same window — it is a channel like any other and must not lag behind.
  if (hasShopSetting(d.config, 'SHOPIFY_STORE') && hasShopSetting(d.config, 'SHOPIFY_TOKEN')) {
    try {
      const from = formatDate(new Date(cutoff), 'UTC', 'yyyy-MM-dd');
      const s = await shopifyDaily_(d, '', from, todayStr);
      out.SHOP = s.dates || {};
    } catch (e) { out.shopError = msgOf(e).slice(0, 160); }
  }
  return { ok: true, days: back, at: nowStamp_(d), d: out };
}
