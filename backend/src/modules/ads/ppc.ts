/* AdsApi.gs (the routes part) + SearchTerms.gs adsAsk_ + WeeklyPpc.gs weekKeyOf_ + Nightly.gs dayWindowFrom_, translated
 * line for line (batch 6, 8 Dec 2026).
 *
 *   GET ?ads=profiles                         adsProfilesBoth_: every advertising profile each brand's Ads login can see
 *   GET ?ads=ppcCreate&brand=&days=           ppcCreate_: ask for a Sponsored Products report, last `days` days, SUMMARY
 *   GET ?ads=ppcRange&brand=&start=&end=      ppcCreateRange_: the same report, DAILY, over start..end (≤ 31 days)
 *   GET ?ads=ppcStatus&brand=&id=             ppcStatus_: where the report has got to
 *   GET ?ads=ppcFetch&brand=&id=&gran=        ppcFetch_: download it and fold it per ASIN / per week / per day
 * Asking for a report is a READ (core/amazon/writes.ts ADS_KNOWN_READS, ADS_REPORT_TYPES_READ). The login, the call and the
 * profile are core's (core/ads/login.ts). The download link is Amazon's own storage, fetched plain, as Apps Script does. */
import { urlFetch } from '../../core/gas/url-fetch.ts';
import { formatDate, ungzip } from '../../core/gas/utilities.ts';
import type { Brand } from '../../core/amazon/types.ts';
import { ADS_REPORT_MIME, ASIN_DAY_WINDOW, ORDERS_PT, msgOf, prop_, type AdsDeps, type J } from './plumbing.ts';

const BRANDS: Brand[] = ['SP', 'CPC'];

/** WeeklyPpc.gs weekKeyOf_: the Sunday starting the week that contains `ms` (ms = a trading date as UTC midnight). */
export function weekKeyOf_(ms: number): string {
  const back = new Date(ms).getUTCDay();                         // 0=Sun … 6=Sat
  return formatDate(new Date(ms - back * 86400000), 'UTC', 'yyyy-MM-dd');
}

/** Nightly.gs dayWindowFrom_: the oldest day per-ASIN daily figures are kept for, as the marketplace reckons it. */
export function dayWindowFrom_(d: AdsDeps): string {
  return formatDate(new Date(d.now() - ASIN_DAY_WINDOW * 86400000), ORDERS_PT, 'yyyy-MM-dd');
}

/**
 * Every advertising profile each brand's credentials can see: the connection test. A brand failing here reports its own
 * error rather than sinking the whole response.
 */
export async function adsProfilesBoth_(d: AdsDeps): Promise<J> {
  const out: J = {};
  for (const b of BRANDS) {
    try {
      const list: J = (await d.ads.adsCall_<J>(b, '/v2/profiles')) || [];
      out[b] = {
        ok: true,
        host: d.ads.adsHost_(b),
        configured: prop_(d, b + '_ADS_PROFILE_ID') || '',
        profiles: list.map((p: J) => {
          const a = p.accountInfo || {};
          return {
            profileId: String(p.profileId),
            country: p.countryCode || '',
            currency: p.currencyCode || '',
            type: a.type || '',
            name: a.name || '',
            marketplace: a.marketplaceStringId || '',
            sellerId: a.id || '',
          };
        }),
      };
    } catch (e) {
      out[b] = { ok: false, error: msgOf(e) };
    }
  }
  return { ok: true, brands: out };
}

/** Ask for a Sponsored Products advertised-product report over the last `days` complete days. */
export async function ppcCreate_(d: AdsDeps, brand: Brand, days: unknown): Promise<J> {
  const n = Math.min(Math.max(Number(days) || 30, 1), 90);
  // Ends YESTERDAY: today is still accruing, and a half-day would read as a collapse in spend.
  const end = new Date(d.now() - 86400000);
  const start = new Date(end.getTime() - (n - 1) * 86400000);
  const f = (x: Date) => formatDate(x, ORDERS_PT, 'yyyy-MM-dd');
  const body = {
    name: 'ppc-' + brand + '-' + f(start) + '-to-' + f(end),
    startDate: f(start), endDate: f(end),
    configuration: {
      adProduct: 'SPONSORED_PRODUCTS',
      groupBy: ['advertiser'],                 // one row per advertised ASIN, not per campaign
      columns: ['advertisedAsin', 'impressions', 'clicks', 'cost', 'purchases30d', 'sales30d'],
      reportTypeId: 'spAdvertisedProduct',
      timeUnit: 'SUMMARY',                     // the whole window in one row per ASIN
      format: 'GZIP_JSON',
    },
  };
  const r = await d.ads.adsCall_<J>(brand, '/reporting/reports', 'post', body, await d.ads.adsProfileId_(brand), ADS_REPORT_MIME);
  return { ok: true, brand: brand, reportId: r.reportId || '', status: r.status || '', start: f(start), end: f(end) };
}

/**
 * The same report, but DAILY over an explicit range, so the caller can fold it into weeks. At most 31 days (the v3
 * reporting limit).
 */
export async function ppcCreateRange_(d: AdsDeps, brand: Brand, startDate: unknown, endDate: unknown): Promise<J> {
  const s = String(startDate || '').slice(0, 10), e = String(endDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e)) {
    return { ok: false, error: 'start and end must be yyyy-MM-dd.' };
  }
  const days = Math.round((new Date(e + 'T00:00:00Z').getTime() - new Date(s + 'T00:00:00Z').getTime()) / 86400000) + 1;
  if (days < 1) return { ok: false, error: 'end is before start.' };
  if (days > 31) return { ok: false, error: 'Range is ' + days + ' days; the Ads API allows at most 31 per report.' };

  const body = {
    name: 'ppcw-' + brand + '-' + s + '-to-' + e,
    startDate: s, endDate: e,
    configuration: {
      adProduct: 'SPONSORED_PRODUCTS',
      groupBy: ['advertiser'],
      // `date` is what makes DAILY meaningful: without it every day collapses into one row again.
      columns: ['date', 'advertisedAsin', 'impressions', 'clicks', 'cost', 'purchases30d', 'sales30d'],
      reportTypeId: 'spAdvertisedProduct',
      timeUnit: 'DAILY',
      format: 'GZIP_JSON',
    },
  };
  // Same 425 handling as the wide reports: a restarted pass asks for these exact windows again.
  return adsAsk_(d, brand, body, { brand: brand, kind: 'ppc', start: s, end: e });
}

/**
 * SearchTerms.gs adsAsk_: POST a report request, treating 425 DUPLICATE as the success it actually is. Amazon refuses a
 * second identical request with 425 and puts the id of the report it ALREADY has in the message.
 */
export async function adsAsk_(d: AdsDeps, brand: Brand, body: unknown, meta: { brand: Brand; kind: string; start: string; end: string }): Promise<J> {
  try {
    const r = await d.ads.adsCall_<J>(brand, '/reporting/reports', 'post', body, await d.ads.adsProfileId_(brand), ADS_REPORT_MIME);
    return { ok: true, brand: meta.brand, kind: meta.kind, reportId: r.reportId || '',
      status: r.status || '', start: meta.start, end: meta.end };
  } catch (err) {
    const m = msgOf(err).match(/duplicate of\s*:?\s*([0-9a-fA-F-]{16,})/);
    if (m) {
      return { ok: true, brand: meta.brand, kind: meta.kind, reportId: m[1],
        status: 'DUPLICATE', start: meta.start, end: meta.end, dup: true };
    }
    throw err;
  }
}

/** Where a requested report has got to. Amazon takes a few minutes over these. */
export async function ppcStatus_(d: AdsDeps, brand: Brand, id: unknown): Promise<J> {
  if (!id) return { ok: false, error: 'No reportId given.' };
  const r = await d.ads.adsCall_<J>(brand, '/reporting/reports/' + encodeURIComponent(String(id)), 'get', null, await d.ads.adsProfileId_(brand), ADS_REPORT_MIME);
  return {
    ok: true, status: r.status || '', ready: r.status === 'COMPLETED',
    url: r.url || '', error: r.failureReason || '',
  };
}

/**
 * Download a finished report and fold it to { ASIN: [impressions, clicks, spend, orders, adSales] } (SUMMARY), or per
 * ASIN per week (DAILY). gran='day': whole-account totals per date only. gran='both': both, plus per ASIN per day over
 * the recent window.
 */
export async function ppcFetch_(d: AdsDeps, brand: Brand, id: unknown, gran: unknown): Promise<J> {
  const s = await ppcStatus_(d, brand, id);
  if (!s.ok) return s;
  if (!s.ready || !s.url) return { ok: false, error: 'Report is not ready yet (' + (s.status || '?') + ').' + (s.error ? ' ' + s.error : '') };

  const resp = await urlFetch(s.url, { muteHttpExceptions: true }, d.fetch);
  if (resp.getResponseCode() >= 300) throw new Error('Report download failed (' + resp.getResponseCode() + ').');

  let text: string;
  try {
    text = ungzip(resp.getBlob().setContentType('application/x-gzip')).getDataAsString();
  } catch {
    text = resp.getContentText();          // Amazon occasionally hands back plain JSON
  }
  const rows: J = JSON.parse(text || '[]');
  if (!rows || !rows.length) return { ok: true, n: 0, weekly: false, asins: {} };

  // A DAILY report carries a `date` on every row; a SUMMARY one does not.
  const weekly = !!rows[0].date;

  const g = String(gran || '').toLowerCase();
  let byDate: Record<string, number[]> | null = null;
  if (weekly && (g === 'day' || g === 'both')) {
    byDate = {};
    for (let di = 0; di < rows.length; di++) {
      const y = rows[di], key = String(y.date || '').slice(0, 10); if (!key) continue;
      const t = byDate[key] || (byDate[key] = [0, 0, 0, 0, 0]);
      t[0]! += Number(y.impressions) || 0;
      t[1]! += Number(y.clicks) || 0;
      t[2]! += Number(y.cost) || 0;
      t[3]! += Number(y.purchases30d) || 0;
      t[4]! += Number(y.sales30d) || 0;
    }
    const bd = byDate;
    Object.keys(bd).forEach(k => {
      bd[k]![2] = Math.round(bd[k]![2]! * 100) / 100;
      bd[k]![4] = Math.round(bd[k]![4]! * 100) / 100;
    });
    if (g === 'day') return { ok: true, n: Object.keys(bd).length, gran: 'day', dates: bd };
  }

  // The per-ASIN per-DAY shape: only for 'both', and only over the recent window.
  const byAsinDay: Record<string, Record<string, number[]>> | null = (g === 'both' && weekly) ? {} : null;
  const dayFrom = byAsinDay ? dayWindowFrom_(d) : '';

  const out: J = {};
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i];
    const a = String(x.advertisedAsin || '').trim().toUpperCase(); if (!a) continue;
    const impr = Number(x.impressions) || 0, clk = Number(x.clicks) || 0, cost = Number(x.cost) || 0;
    const pur = Number(x.purchases30d) || 0, sal = Number(x.sales30d) || 0;
    let b: number[];
    if (weekly) {
      const day = String(x.date).slice(0, 10);
      const ms = new Date(day + 'T12:00:00Z').getTime();
      if (isNaN(ms)) continue;
      const wk = weekKeyOf_(ms);
      const byWeek = out[a] || (out[a] = {});
      b = byWeek[wk] || (byWeek[wk] = [0, 0, 0, 0, 0]);
      if (byAsinDay && day >= dayFrom) {
        const ad = byAsinDay[a] || (byAsinDay[a] = {});
        const bd = ad[day] || (ad[day] = [0, 0, 0, 0, 0]);
        bd[0]! += impr; bd[1]! += clk; bd[2]! += cost; bd[3]! += pur; bd[4]! += sal;
      }
    } else {
      b = out[a] || (out[a] = [0, 0, 0, 0, 0]);
    }
    b[0]! += impr; b[1]! += clk; b[2]! += cost; b[3]! += pur; b[4]! += sal;
  }
  const round = (b: number[]) => { b[2] = Math.round(b[2]! * 100) / 100; b[4] = Math.round(b[4]! * 100) / 100; };
  Object.keys(out).forEach(a => {
    if (weekly) Object.keys(out[a]).forEach(w => { round(out[a][w]); });
    else round(out[a]);
  });
  if (byAsinDay) Object.keys(byAsinDay).forEach(a => {
    Object.keys(byAsinDay[a]!).forEach(dd => { round(byAsinDay[a]![dd]!); });
  });
  const res: J = { ok: true, n: Object.keys(out).length, weekly: weekly, asins: out };
  if (byDate) { res.gran = 'both'; res.dates = byDate; res.asinDays = byAsinDay || {}; }
  return res;
}
