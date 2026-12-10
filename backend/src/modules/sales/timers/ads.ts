/* liveAdsTick_ + liveAdsBackTick_ — THE LIVE JOB'S AD PARTS (batch 11b-2; SalesLive.gs :151–275), translated line for line.
 *
 *   liveAdsTick_(b)      every run, per brand: the three DAILY campaign reports — Products, Brands, Display — from a week back
 *                        through today. A report asked last run is collected once Amazon has finished it, then asked afresh.
 *                        Kept in the stored value LIVE_ADS_<b>: { t: { sp|sb|sd: { days: { date: { impressions, clicks,
 *                        spend, orders, sales } }, at, pendingId, askedAt, askedMs, err } } } — what Vansh's liveAdsRead_
 *                        (live:yoy, modules/sales/live.ts) adds up for the page.
 *   liveAdsBackTick_(b)  once a day per brand and type: every day Amazon still hands out (Products 90 days back, Brands 59,
 *                        Display 64, to yesterday), added to cache "adsDay" { SP|CPC: { date: { sp|sb|sd: [impr, clicks,
 *                        spend, orders, sales], u: { … uploaded types } } } }, so the archive grows past Amazon's window.
 *                        Its own state: LIVE_ADSB_<b> { sp|sb|sd: { id, askedMs, askDay, doneDay, err, n } }.
 * Attribution as the Ads console shows it for a seller: Products 7-day (purchases7d / sales7d), Brands and Display their
 * plain purchases / sales. The report names carry the time (ms), so Amazon never hands back an older identical report as a
 * "duplicate". Amazon: report requests and report reads only (core/amazon/writes.ts: spCampaigns, sbCampaigns, sdCampaigns).
 * Through the timer's naming: a side run reads and writes side_LIVE_ADS_<b>, side_LIVE_ADSB_<b> and side_adsDay (which
 * starts from the real, mirrored adsDay). */
import { formatDate } from '../../../core/gas/utilities.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import { ADS_REPORT_MIME } from '../../ads/plumbing.ts';
import { ppcStatus_ } from '../../ads/ppc.ts';
import { adsWideRows_ } from '../../ads/timers/wide.ts';
import { cacheRead_, cacheWrite_, type TimerDeps } from '../../ads/timers/deps.ts';
import { LIVE_ADS_TYPES, LIVE_TZ, liveAdsKey_, liveShift_ } from '../live.ts';
import { msgOf, setBrand_ } from '../plumbing.ts';
import { LIVE_JOB, type J, type LiveCtx } from './deps.ts';

/** What each type asks for (SalesLive.gs :161–165). Vansh's LIVE_ADS_TYPES holds the names and the order (sp, sb, sd). */
export const LIVE_ADS_ASK: Record<string, { adProduct: string; reportTypeId: string; o: string; s: string }> = {
  sp: { adProduct: 'SPONSORED_PRODUCTS', reportTypeId: 'spCampaigns', o: 'purchases7d', s: 'sales7d' },
  sb: { adProduct: 'SPONSORED_BRANDS', reportTypeId: 'sbCampaigns', o: 'purchases', s: 'sales' },
  sd: { adProduct: 'SPONSORED_DISPLAY', reportTypeId: 'sdCampaigns', o: 'purchases', s: 'sales' },
};
/** How far back Amazon still hands out each type (it refuses an older start date). */
export const LIVE_ADS_BACK: Record<string, number> = { sp: 90, sb: 59, sd: 64 };
export const liveAdsBackKey_ = (b: Brand) => 'LIVE_ADSB_' + b;
/** The stored values a side run starts from: Apps Script's own, copied into the side state first (state:copy … --side). */
export const LIVE_COPY_KEYS: readonly string[] = ['LIVE_ADS_SP', 'LIVE_ADS_CPC', 'LIVE_ADSB_SP', 'LIVE_ADSB_CPC'];

/** try { JSON.parse(prop_(key) || '{}') || {} } catch { {} } — through the naming (side: side_<key>). */
async function stGet_(d: TimerDeps, key: string): Promise<J> {
  try { return JSON.parse((await d.props.getProperty(d.nm.state(key))) || '{}') || {}; } catch { return {}; }
}
const stSave_ = (d: TimerDeps, key: string, st: J) => d.props.setProperty(d.nm.state(key), JSON.stringify(st));

/** The report request: one type, DAILY, by campaign. */
function liveAdsBody_(name: string, k: string, startDate: string, endDate: string): J {
  const T = LIVE_ADS_ASK[k]!;
  return { name, startDate, endDate,
    configuration: { adProduct: T.adProduct, groupBy: ['campaign'], reportTypeId: T.reportTypeId,
      columns: ['date', 'impressions', 'clicks', 'cost', T.o, T.s], timeUnit: 'DAILY', format: 'GZIP_JSON' } };
}
async function liveAdsAsk_(d: TimerDeps, b: Brand, body: J): Promise<J> {
  return d.ads.adsCall_<J>(b, '/reporting/reports', 'post', body, await d.ads.adsProfileId_(b), ADS_REPORT_MIME);
}

/** One report's rows, folded to { date: { impressions, clicks, spend, orders, sales } }. */
export async function liveAdsFold_(d: TimerDeps, b: Brand, id: string, k: string): Promise<J> {
  const T = LIVE_ADS_ASK[k]!, rows = await adsWideRows_(d, b, id), days: J = {};
  rows.forEach(y => {
    const dd = String(y.date || '').slice(0, 10); if (!dd) return;
    const t = days[dd] || (days[dd] = { impressions: 0, clicks: 0, spend: 0, orders: 0, sales: 0 });
    t.impressions += Number(y.impressions) || 0; t.clicks += Number(y.clicks) || 0; t.spend += Number(y.cost) || 0;
    t.orders += Number(y[T.o]) || 0; t.sales += Number(y[T.s]) || 0;
  });
  return days;
}

export async function liveAdsTick_(x: LiveCtx, bIn?: Brand): Promise<J> {
  const d = x.d, b = setBrand_(bIn);
  const key = liveAdsKey_(b);
  let st: J = await stGet_(d, key);
  if (!st.t) st = { t: {} };                                // the Products-only shape of the first day is dropped
  const nowMs = d.now(), day = formatDate(new Date(nowMs), LIVE_TZ, 'yyyy-MM-dd'), from = liveShift_(day, -7);
  for (const k of Object.keys(LIVE_ADS_TYPES)) {
    const t = st.t[k] || (st.t[k] = {});
    if (t.pendingId) {
      try {
        const s = await ppcStatus_(d, b, t.pendingId);
        if (s.ready) { t.days = await liveAdsFold_(d, b, t.pendingId, k); t.at = t.askedAt; t.pendingId = ''; t.err = ''; }
        else if (/fail|cancel/i.test(s.status || '')) { t.err = 'report ' + s.status + (s.error ? ': ' + String(s.error).slice(0, 120) : ''); t.pendingId = ''; }
        else if (nowMs - (t.askedMs || 0) > 90 * 60000) t.pendingId = '';      // stuck: ask afresh
        else continue;                                       // still building: collect it next time
      } catch (e) { t.err = 'read: ' + msgOf(e).slice(0, 140); t.pendingId = ''; }
    }
    try {
      const r = await liveAdsAsk_(d, b, liveAdsBody_('live-' + k + '-' + b + '-' + nowMs, k, from, day));
      if (r.reportId) { t.pendingId = r.reportId; t.askedAt = new Date(nowMs).toISOString(); t.askedMs = nowMs; }
      else t.err = 'no report id (' + (r.status || '?') + ')';
    } catch (e) { t.err = 'ask: ' + msgOf(e).slice(0, 140); }
  }
  await stSave_(d, key, st);
  return st;
}

export async function liveAdsBackTick_(x: LiveCtx, bIn?: Brand): Promise<void> {
  const d = x.d, b = setBrand_(bIn);
  const key = liveAdsBackKey_(b);
  const st: J = await stGet_(d, key);
  const nowMs = d.now(), day = formatDate(new Date(nowMs), LIVE_TZ, 'yyyy-MM-dd');
  let arc: J = null;
  for (const k of Object.keys(LIVE_ADS_TYPES)) {
    const t = st[k] || (st[k] = {});
    if (t.id) {
      try {
        const s = await ppcStatus_(d, b, t.id);
        if (s.ready) {
          const days = await liveAdsFold_(d, b, t.id, k);
          arc = arc || (await cacheRead_(d, 'adsDay')) || {};
          const A = arc[b] || (arc[b] = {});
          Object.keys(days).forEach(dd => {
            const r = days[dd], e = A[dd] || (A[dd] = {});
            e[k] = [r.impressions, r.clicks, Math.round(r.spend * 100) / 100, r.orders, Math.round(r.sales * 100) / 100];
            if (e.u) delete e.u[k];                          // Amazon's own figure replaces an uploaded one
          });
          t.doneDay = t.askDay; t.id = ''; t.err = ''; t.n = Object.keys(days).length;
        } else if (/fail|cancel/i.test(s.status || '')) { t.err = 'report ' + s.status + (s.error ? ': ' + String(s.error).slice(0, 160) : ''); t.id = ''; t.doneDay = t.askDay; }
        else if (nowMs - (t.askedMs || 0) > 3 * 3600000) t.id = '';
      } catch (e) { t.err = 'read: ' + msgOf(e).slice(0, 160); t.id = ''; }
      continue;                                              // collected (or still building): nothing more for this type this run
    }
    if (t.doneDay === day) continue;
    try {
      const r = await liveAdsAsk_(d, b, liveAdsBody_('liveback-' + k + '-' + b + '-' + nowMs, k, liveShift_(day, -LIVE_ADS_BACK[k]!), liveShift_(day, -1)));
      if (r.reportId) { t.id = r.reportId; t.askedMs = nowMs; t.askDay = day; }
      else { t.err = 'no report id (' + String(r.status || r.message || '?').slice(0, 160) + ')'; t.doneDay = day; }
    } catch (e) { t.err = 'ask: ' + msgOf(e).slice(0, 160); t.doneDay = day; }
  }
  if (arc) { await cacheWrite_(d, LIVE_JOB, 'adsDay', arc); x.wrote.push('adsDay'); }
  await stSave_(d, key, st);
}

/** For the screen (state:copy): what a copied LIVE_ADS_<b> / LIVE_ADSB_<b> holds, per type. */
export function liveAdsCopySummary(key: string, v: J): string {
  const back = key.startsWith('LIVE_ADSB_');
  return Object.keys(LIVE_ADS_TYPES).map(k => {
    const t = (back ? v : (v || {}).t || {})[k], name = LIVE_ADS_TYPES[k]!.name;
    if (!t) return name + ' —';
    if (back) return name + ' done ' + (t.doneDay || '—') + (t.n != null ? ' (' + t.n + ' days)' : '') + (t.id ? ', a report building' : '') + (t.err ? ', error: ' + t.err : '');
    return name + ' ' + (t.days ? Object.keys(t.days).length + ' days' : 'no days') + (t.at ? ' as of ' + t.at : '') + (t.pendingId ? ', a report building' : '') + (t.err ? ', error: ' + t.err : '');
  }).join(' · ');
}
