/* DASHBOARD › OVERVIEW — GET ?route=hov:months&brand=SP|CPC&month=YYYY-MM (NEW, 2 Jan 2027, Vishesh; no Apps Script original).
 *
 * ONE prepared answer for the page: a brand's months by parent, and the children of the chosen month and the one before.
 * Read only: seven cache tabs (monthAsin, monthAds, adsAsinDay, adsAsinMonth, hovLaunch, matchBiz, matchAds) and the brand's catalog. Nothing is asked of Amazon
 * and nothing is written. The sums are overview-calc.ts's.
 *
 * An answer is kept for 5 minutes in this process (the caches change a few times a day), so many people opening the page
 * cost the database one read. */
import { formatDate } from '../../core/gas/utilities.ts';
import { cacheRead_, setBrand_, type J, type SalesDeps } from './plumbing.ts';
import { LIVE_MONTHS_FROM, LIVE_TZ } from './live.ts';
import { hovBuild, hovYmOk, type HovCatLine } from './overview-calc.ts';

export const HOV_KEEP_MS = 5 * 60 * 1000;
const kept = new Map<string, { at: number; v: J }>();
/** Tests: forget the kept answers. */
export const hovForget = (): void => kept.clear();

export async function hovMonths_(d: SalesDeps, brandIn: unknown, monthIn: unknown): Promise<J> {
  const brand = setBrand_(brandIn), cur = formatDate(new Date(d.now()), LIVE_TZ, 'yyyy-MM');
  const asked = String(monthIn ?? '').trim();
  if (asked && !hovYmOk(asked)) return { ok: false, error: 'month must be YYYY-MM.' };
  const month = asked || cur;
  if (month < LIVE_MONTHS_FROM) return { ok: false, error: 'The months start in ' + LIVE_MONTHS_FROM + '.' };
  if (month > cur) return { ok: false, error: month + ' has not started yet.' };
  const key = brand + '|' + month, hit = kept.get(key);
  if (hit && d.now() - hit.at < HOV_KEEP_MS) return hit.v;
  const sales: J = (await cacheRead_(d, 'monthAsin')) || {}, ads: J = (await cacheRead_(d, 'monthAds')) || {};
  const biz: J = (await cacheRead_(d, 'matchBiz')) || {}, mAds: J = (await cacheRead_(d, 'matchAds')) || {};
  const days: J = (await cacheRead_(d, 'adsAsinDay')) || {}, keptAds: J = (await cacheRead_(d, 'adsAsinMonth')) || {};
  const launch: J = (await cacheRead_(d, 'hovLaunch')) || {};
  const catalog: HovCatLine[] = d.catalog ? await d.catalog.rows(brand) : [];
  const out: J = { ok: true, at: sales.at || '', day: sales.day || '', cur, adsAt: ads.at || '', amzAt: biz.at || '', catalog: catalog.length,
    ...hovBuild({ brand, month, sales: (sales.d || {})[brand] || null, ads: (ads.d || {})[brand] || null, catalog,
      biz: (biz.d || {})[brand] || null, mAds: (mAds.d || {})[brand] || null, from: sales.from || LIVE_MONTHS_FROM,
      adDays: (days.d || {})[brand] || null, adFrom: String(days.from || ''), cur, adKept: (keptAds.d || {})[brand] || null, launch: (launch.d || {})[brand] || null }) };
  if (sales.d) kept.set(key, { at: d.now(), v: out });      // an empty store is asked again next time
  return out;
}
