/* THE TWO PROPERTY LOGS — LIMG_LOG (ListingImages.gs limgLog_) and LFIX_LOG (ListingFix.gs lfixLog_) — read from
 * sellora.listing_changes so the answer is the list the Script Property would hold.
 *
 * The Property held a newest-first list cut by its writer: at most 200 rows, then the oldest dropped while the JSON is
 * over 8,500 characters (at least one row kept). Rows are only ever added at the front, so that list is always "the
 * longest newest-first run that fits": cutRows below gives exactly it from the full history. */
import type { ChangeLogName } from '../../core/db/listing-changes.ts';
import type { J, ListingDeps } from './plumbing.ts';

export function cutRows(list: J[]): J[] {
  list = list.slice(0, 200);
  let s = JSON.stringify(list);
  while (s.length > 8500 && list.length > 1) { list.pop(); s = JSON.stringify(list); }
  return list;
}

/** `JSON.parse(prop_('LIMG_LOG') || '[]')`, from the table. */
export async function readPropertyLog(d: ListingDeps, log: Extract<ChangeLogName, 'LIMG_LOG' | 'LFIX_LOG'>): Promise<J[]> {
  return cutRows(await d.changes().recent(log, 200));
}
