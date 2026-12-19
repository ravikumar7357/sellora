/* 53 WEEKS, NOT 26 (19 Dec 2026, asked by the team: "week vs last year" needs a whole year of weeks) — a CHANGE ON PURPOSE,
 * not a translation (listed in modules/ads/README.md, "Odd behaviour kept" → "Changed on purpose").
 *
 *   KEEP_WEEKS        the weeks the timers build and keep: weekly, dailyAsin, sessions (nightly), v2_weekly, v2_dailyAsin (v2).
 *                     They come from Sellora's own orders (from 2025-01-01) and from Amazon's Sales & Traffic report (two
 *                     years back), so all 53 weeks are there from the first pass. (Apps Script: 26.)
 *   keepOlderWeeks    ads per product per week (adsAsin, v2_adsAsin): Amazon hands out only the last ~95 days of ad reports,
 *                     so Apps Script's cache, replaced every night, never held more than 93 days. Here the weeks Amazon no
 *                     longer gives are KEPT from the cache already there, up to KEEP_WEEKS. The history therefore grows from
 *                     the first pass on (a full year after a year). A week only partly inside tonight's 93-day window (its
 *                     first days already gone at Amazon) keeps the cached, fuller figure when there is one; every week fully
 *                     inside the window is tonight's report. */
import { weekKeyOf_ } from '../ppc.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import type { J } from '../plumbing.ts';

export const KEEP_WEEKS = 53;

/** The first week (its Sunday) that lies wholly inside a window starting on `from` (yyyy-MM-dd). */
export function firstFullWeek(from: string): string {
  const ms = Date.parse(from + 'T00:00:00Z');
  const k = weekKeyOf_(ms);
  return k === from ? k : formatDate(new Date(Date.parse(k + 'T00:00:00Z') + 7 * 86400000), 'UTC', 'yyyy-MM-dd');
}

/** { brand: { asin: { week: v } } }: tonight's figures, plus the cached weeks tonight's window no longer covers (or covers
 *  only in part), within `keep` (the week keys, oldest first). `from` = the oldest day tonight's reports asked for; not
 *  known (an old state) → every cached week missing from tonight is kept, none is preferred over tonight's. */
export function keepOlderWeeks(fresh: J, old: J, keep: readonly string[], from?: string): J {
  const inKeep = new Set(keep), full = from ? firstFullWeek(from) : '';
  const out: J = {};
  for (const b of new Set([...Object.keys(fresh || {}), ...Object.keys(old || {})])) {
    const fb = (fresh || {})[b] || {}, ob = (old || {})[b] || {}, into: J = {};
    for (const a of new Set([...Object.keys(fb), ...Object.keys(ob)])) {
      const fw = fb[a] || {}, ow = ob[a] || {}, pick: J = {};
      for (const w of Object.keys(fw)) pick[w] = fw[w];
      for (const w of Object.keys(ow)) {
        if (!inKeep.has(w)) continue;
        if (!(w in fw) || (full && w < full)) pick[w] = ow[w];
      }
      // tonight's weeks are kept in their own order; the older weeks from the cache go before them, oldest first
      const row: J = {};
      for (const w of Object.keys(pick).filter(x => !(x in fw)).sort()) row[w] = pick[w];
      for (const w of Object.keys(fw)) row[w] = pick[w];
      if (Object.keys(row).length) into[a] = row;
    }
    if (Object.keys(into).length) out[b] = into;
  }
  return out;
}
