/* THE OLD ADS CONSOLE REPORTS — SalesLive.gs liveAdsPut_ / liveAdsDrop_, translated line for line (batch 9, 8 Dec 2026).
 *
 *   POST { key, lads:'put', brand:'SP'|'CPC', kind:'sp'|'sd'|'sb', file, months: { 'YYYY-MM': [[asin, sku, spend, adSales,
 *        adOrders, adUnits, clicks, impressions], …] }, days?: { 'YYYY-MM-DD': [spend, adSales, adOrders, adUnits, clicks,
 *        impressions] } }
 *        The browser (sales/live-yoy.js, the "By product" report) reads the report and sums it by month. A month sent again
 *        for the same brand and ad type replaces what was there. The days go into the daily ad archive, only for days
 *        Amazon's own figure for that type is not already there.
 *   POST { key, lads:'drop', brand, kind, month }   takes one uploaded month back out (a wrong file), and that month's
 *        uploaded days (Amazon's own days stay).
 *
 * Where it is saved: the main cache tabs `monthAds` and `adsDay` (sellora.cache_doc, through cacheWrite_), as Apps Script
 * saves them in the cache spreadsheet. Each write sends its own live signal (cache:monthAds, cache:adsDay).
 * While Apps Script's 15-minute liveSnapshotJob still writes `adsDay` and the cache mirror copies both tabs from Apps Script,
 * an upload saved HERE is replaced at the next mirror run: these two routes switch only together with liveSnapshotJob
 * (batch 11), and MIRROR_SKIP=monthAds,adsDay then (README). Nothing here reaches Amazon. */
import { cacheRead_, cacheWrite_, type J, type SalesDeps } from './plumbing.ts';

export async function liveAdsPut_(d: SalesDeps, p: J): Promise<J> {
  const b = String(p.brand || '').toUpperCase(), kind = String(p.kind || 'sp').toLowerCase();
  if (b !== 'SP' && b !== 'CPC') return { ok: false, error: 'Pick Ridhi or CPC before uploading.' };
  if (['sp', 'sd', 'sb'].indexOf(kind) < 0) return { ok: false, error: 'Ad type must be sp, sd or sb.' };
  const m = p.months || {}, ks = Object.keys(m).filter(k => /^\d{4}-\d{2}$/.test(k)).sort();
  if (!ks.length) return { ok: false, error: 'No months in the upload.' };
  const c = (await cacheRead_(d, 'monthAds')) || {};
  c.d = c.d || {}; c.d[b] = c.d[b] || {}; c.files = c.files || [];
  const num = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;
  ks.forEach(k => {
    const rows = (Array.isArray(m[k]) ? m[k] as unknown[] : []).filter(Array.isArray).slice(0, 6000).map((r: J) => {
      return [String(r[0] || '').trim().toUpperCase().slice(0, 12), String(r[1] || '').trim().slice(0, 80), num(r[2]), num(r[3]), num(r[4]), num(r[5]), num(r[6]), num(r[7])];
    });
    const mo = c.d[b][k] || (c.d[b][k] = {});
    mo[kind] = rows;
  });
  c.files.unshift({ at: new Date(d.now()).toISOString(), brand: b, kind: kind, name: String(p.file || '').slice(0, 120), months: ks });
  c.files = c.files.slice(0, 60); c.at = new Date(d.now()).toISOString();
  await cacheWrite_(d, 'monthAds', c);
  // The same report by day ({ date: [spend, adSales, adOrders, adUnits, clicks, impressions] }) goes into the daily ad archive,
  // for Events and the periods — only for days Amazon's own figure for that type is not already there.
  const days = p.days || {}, dk = Object.keys(days).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x));
  if (dk.length) {
    const arc = (await cacheRead_(d, 'adsDay')) || {}, A = arc[b] || (arc[b] = {});
    dk.forEach(x => {
      const r = days[x] || [], e = A[x] || (A[x] = {});
      if (e[kind] && !(e.u && e.u[kind])) return;
      e[kind] = [num(r[5]), num(r[4]), num(r[0]), num(r[2]), num(r[1])];
      (e.u || (e.u = {}))[kind] = 1;
    });
    await cacheWrite_(d, 'adsDay', arc);
  }
  return { ok: true, brand: b, kind: kind, months: ks, days: dk.length };
}

/* POST { key, lads:'drop', brand, kind, month } — takes one uploaded month back out (a wrong file). */
export async function liveAdsDrop_(d: SalesDeps, p: J): Promise<J> {
  const b = String(p.brand || '').toUpperCase(), kind = String(p.kind || '').toLowerCase(), k = String(p.month || '');
  const c = (await cacheRead_(d, 'monthAds')) || {};
  if (!c.d || !c.d[b] || !c.d[b][k] || !c.d[b][k][kind]) return { ok: false, error: 'Nothing uploaded for that month.' };
  delete c.d[b][k][kind]; if (!Object.keys(c.d[b][k]).length) delete c.d[b][k];
  c.at = new Date(d.now()).toISOString();
  await cacheWrite_(d, 'monthAds', c);
  // And the uploaded days of that month from the daily archive (Amazon's own days stay).
  const arc = (await cacheRead_(d, 'adsDay')) || {}, A = arc[b] || {};
  let hit = false;
  Object.keys(A).forEach(x => { const e = A[x]; if (x.slice(0, 7) === k && e.u && e.u[kind]) { delete e[kind]; delete e.u[kind]; hit = true; } });
  if (hit) await cacheWrite_(d, 'adsDay', arc);
  return { ok: true };
}
