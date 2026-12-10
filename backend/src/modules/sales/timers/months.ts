/* THE MONTHS REPORT AND ITS COPY (batch 11b-4, Vishesh; SalesLive.gs liveMonthsTick_, liveMonthsPublish_).
 *
 * liveMonthsTick_     Sales, units and orders per SKU (with its ASIN) per month, from January 2025, for both brands: the
 *                     same Orders rows and the same exclusions as every other sales figure (MCF, cancelled and other
 *                     marketplaces out). The Orders run to 170–190 thousand rows, so it reads them 15,000 rows at a time for
 *                     about a minute a run, keeps the work in progress in cache monthWip, and writes a finished pass as cache
 *                     monthAsin. A new pass starts once a (Pacific) day. Orders are counted once per SKU, once per ASIN and
 *                     once per brand-month: the lines of one order sit together. Here the Orders are sellora.orders (the
 *                     ERP's hourly copy), read through core/data/books.ts bookOpen_ exactly as the old workbooks were.
 * liveMonthsPublish_  Apps Script copies Vansh's liveMonths_ answer (?live=months: monthAsin, monthAds, monthWip, amzPage)
 *                     into the live sheet's "months" tab, only when its stamp changed. Here the same data goes to the
 *                     sellora.live_snapshot row 'months' (a side run: the cache document side_liveMonths), the stamp to
 *                     LIVE_MONTHS_STAMP. The sheet's tab and LIVE_MONTHS_GID stay Apps Script's (decision 8a).
 * liveMonthsReset     `sellora adsjobs live --reset` (Sellora only: Apps Script has none): a fresh pass on the next run. */
import { formatDate } from '../../../core/gas/utilities.ts';
import { ORDERS_DATA_IDS, openBooks, toMs_, type Sheet } from '../../../core/data/books.ts';
import { chanOk_ } from '../../ads/plumbing.ts';
import { cacheRead_, cacheWrite_, type TimerDeps } from '../../ads/timers/deps.ts';
import { LIVE_MONTHS_FROM, LIVE_TZ, liveMonths_ } from '../live.ts';
import { LIVE_JOB, livePut_, type J, type LiveCtx } from './deps.ts';

/** v2 (Apps Script, the same day as v1): orders counted once per ASIN and once per brand-month as well as per SKU. A cache of
 *  another version is rebuilt. */
export const LIVE_MONTHS_V = 2;
/** Rows read at a time, and how long a run keeps reading (a slice once started is read whole). */
export const LIVE_MONTHS_SLICE = 15000, LIVE_MONTHS_MS = 60000;
const BR = ['SP', 'CPC'] as const;

/** A pass not started yet: Ridhi's Orders from their first row, nothing counted. */
export const liveMonthsFresh_ = (day: string): J => ({ v: LIVE_MONTHS_V, day, book: 0, row: 2, acc: { SP: {}, CPC: {} }, ord: { SP: {}, CPC: {} },
  aord: { SP: {}, CPC: {} }, lo: {}, loA: {}, lob: '' });

export async function liveMonthsTick_(x: LiveCtx): Promise<void> {
  const d = x.d, today = formatDate(new Date(d.now()), LIVE_TZ, 'yyyy-MM-dd');
  let wip: J = (await cacheRead_(d, 'monthWip')) || {};
  if (wip.day && wip.v !== LIVE_MONTHS_V) wip = {};
  if (!wip.day) {
    const done: J = (await cacheRead_(d, 'monthAsin')) || {};
    if (done.day === today && done.v === LIVE_MONTHS_V) return;          // today's pass is done
    wip = liveMonthsFresh_(today);
  }
  const books = openBooks({ orders: d.orders, catalog: d.catalog }), deadline = d.now() + LIVE_MONTHS_MS;
  while (d.now() < deadline && wip.book < ORDERS_DATA_IDS.length) {
    const ss = await books.bookOpen_(ORDERS_DATA_IDS[wip.book]!);
    let sh: Sheet | null = null;
    for (const t of ['Orders', 'CPC Orders']) if (!sh) sh = ss.getSheetByName(t);
    const last = sh ? sh.getLastRow() : 0;
    if (!sh || wip.row > last) { wip.book++; wip.row = 2; wip.lo = {}; wip.loA = {}; wip.lob = ''; continue; }
    const n = Math.min(LIVE_MONTHS_SLICE, last - wip.row + 1), data = await sh.getRange(wip.row, 1, n, 10).getValues();
    const br = BR[wip.book]!, acc: J = wip.acc[br], ord: J = wip.ord[br], aord: J = wip.aord[br];
    const lo: J = wip.lo, loA: J = wip.loA;
    let lastMs = -1, mk = '';
    for (const r of data) {
      const sku = String(r[3] || '').trim();
      if (!sku) continue;
      if (String(r[9] || '').toUpperCase() === 'MCF') continue;
      if (String(r[7] || '').toLowerCase() === 'cancelled') continue;
      if (!chanOk_(r[8])) continue;
      const dMs = toMs_(r[2]); if (!dMs) continue;
      if (dMs !== lastMs) { lastMs = dMs; mk = formatDate(new Date(dMs), 'UTC', 'yyyy-MM'); }
      if (mk < LIVE_MONTHS_FROM) continue;
      const s = acc[sku] || (acc[sku] = { a: '', m: {} });
      const asin = String(r[4] || '').trim().toUpperCase(); if (asin) s.a = asin;
      const b = s.m[mk] || (s.m[mk] = [0, 0, 0]);
      b[0] = Math.round((b[0] + (Number(r[6]) || 0)) * 100) / 100;
      b[1] += Number(r[5]) || 0;
      const oid = String(r[0] || '');
      if (oid && lo[sku] !== oid) { b[2] += 1; lo[sku] = oid; }
      if (oid && wip.lob !== oid) { ord[mk] = (ord[mk] || 0) + 1; wip.lob = oid; }
      if (oid && asin && loA[asin] !== oid) { const ao = aord[asin] || (aord[asin] = {}); ao[mk] = (ao[mk] || 0) + 1; loA[asin] = oid; }
    }
    wip.row += n;
  }
  if (wip.book >= ORDERS_DATA_IDS.length) {
    // Finished: one compact copy — the SKUs once, then per month [sku index, sales, units, orders].
    const out: J = {};
    for (const br of BR) {
      const acc: J = wip.acc[br] || {}, skus = Object.keys(acc).sort(), m: J = {};
      skus.forEach((sku, ix) => { Object.keys(acc[sku].m).forEach(k => { const v = acc[sku].m[k]; (m[k] || (m[k] = [])).push([ix, v[0], v[1], v[2]]); }); });
      // o: distinct orders per month for the brand; ao: distinct orders per ASIN per month. The SKU rows keep their own counts.
      out[br] = { skus: skus.map(sku => [sku, acc[sku].a]), m, o: wip.ord[br] || {}, ao: wip.aord[br] || {} };
    }
    await cacheWrite_(d, LIVE_JOB, 'monthAsin', { v: LIVE_MONTHS_V, at: new Date(d.now()).toISOString(), day: wip.day, from: LIVE_MONTHS_FROM, d: out });
    x.wrote.push('monthAsin');
    await cacheWrite_(d, LIVE_JOB, 'monthWip', {});
  } else {
    wip.lo = {}; wip.loA = {};    // an order cut across two runs is counted once more at most — a handful a pass
    await cacheWrite_(d, LIVE_JOB, 'monthWip', wip);
  }
  x.wrote.push('monthWip');
}

/** `sellora adsjobs live --reset`: the next run starts a fresh pass of today, whatever was done. A side run writes its side
 *  copy (without it, a side run reads Apps Script's finished pass of today from the mirror and does nothing; and a pass
 *  carried on from Apps Script's mirrored monthWip goes on by row number in Sellora's orders, which need not be in the same
 *  rows). LIVE it is the real monthWip: on switch day, a pass of Sellora's own orders. */
export async function liveMonthsReset(d: TimerDeps): Promise<J> {
  const day = formatDate(new Date(d.now()), LIVE_TZ, 'yyyy-MM-dd');
  await cacheWrite_(d, LIVE_JOB, 'monthWip', liveMonthsFresh_(day));
  return { reset: true, day };
}

/** The stored value that says what the last copy held. */
export const LIVE_MONTHS_STAMP = 'LIVE_MONTHS_STAMP';

/** liveMonthsPublish_'s data: live.html's copy of the months report (and the MSI tab), written only when something in it
 *  changed — the finished pass, the uploaded ad reports, the pass's place, or the MSI data. */
export async function liveMonthsPublish_(x: LiveCtx): Promise<void> {
  const d = x.d, m: J = await liveMonths_(x.sd);
  const stamp = m.at + '|' + m.adsAt + '|' + (m.building ? m.building.book + ':' + m.building.row : '') + '|' + ((m.amz || {}).at || '');
  if ((await d.props.getProperty(d.nm.state(LIVE_MONTHS_STAMP))) === stamp) return;
  await livePut_(x, 'months', m);
  await d.props.setProperty(d.nm.state(LIVE_MONTHS_STAMP), stamp);
}
