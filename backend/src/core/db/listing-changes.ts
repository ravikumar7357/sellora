/* THE LISTING CHANGE LOGS, in Supabase table sellora.listing_changes (migration 0002). Three Apps Script logs become rows
 * of this one table, each row keeping the OLD ROW EXACTLY as Apps Script wrote it, so the readers answer the same:
 *
 *   log 'LIMG_LOG'    Script Property LIMG_LOG (ListingImages.gs limgLog_): { at, by, brand, sku, set, status, submissionId }
 *   log 'LFIX_LOG'    Script Property LFIX_LOG (ListingFix.gs lfixLog_, also written by lcreate:put and lfeed:send):
 *                     { at, by, brand, sku, paths, status, submissionId }
 *   log 'LFEED_SENT'  the "Sent" sheet of the spreadsheet LFEED_LOG_ID (ListingFeed.gs lfeedLogRow_): the 12 cells of one
 *                     sheet row, in LFEED_LOG_COLS order
 *
 *   request  { log, row }  — the old row, untouched. The other columns (kind, brand, sku, who_email, amazon_status,
 *            submission_id, feed_id) are filled from it so the table can be searched; the readers never use them.
 *   recent(log, n)   the newest n rows of one log, newest first (as the Property list and the sheet's last rows read).
 * The writers of LIMG_LOG / LFIX_LOG are the Amazon writes (batch 10); lfeed:status writes LFEED_SENT rows (batch 7a). */
import type { Db } from './supabase.ts';

export type ChangeLogName = 'LIMG_LOG' | 'LFIX_LOG' | 'LFEED_SENT';
export type ChangeKind = 'image' | 'attr' | 'create' | 'feed';

export interface ChangeEntry {
  log: ChangeLogName;
  kind: ChangeKind;
  /** The old row, as Apps Script wrote it (an object for the Property logs, the 12 cells for the feed sheet). */
  row: unknown;
  brand?: string;
  sku?: string;
  who?: string;
  status?: string;
  submissionId?: string;
  feedId?: string;
  previewOnly?: boolean;
}

export interface ListingChangesStore {
  append(e: ChangeEntry): Promise<void>;
  /** The newest `limit` rows of one log, newest first: the old rows only. */
  recent(log: ChangeLogName, limit: number): Promise<unknown[]>;
}

export class MemoryListingChanges implements ListingChangesStore {
  readonly entries: ChangeEntry[] = [];
  async append(e: ChangeEntry): Promise<void> { this.entries.push(structuredClone(e)); }
  async recent(log: ChangeLogName, limit: number): Promise<unknown[]> {
    return this.entries.filter(e => e.log === log).reverse().slice(0, limit).map(e => structuredClone(e.row));
  }
}

export class SupabaseListingChanges implements ListingChangesStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }

  async append(e: ChangeEntry): Promise<void> {
    const { error } = await this.db.from('listing_changes').insert({
      kind: e.kind, brand: e.brand ?? null, sku: e.sku ?? null, who_email: e.who || null,
      request: { log: e.log, row: e.row }, preview_only: !!e.previewOnly,
      amazon_status: e.status ?? null, submission_id: e.submissionId || null, feed_id: e.feedId || null,
    });
    if (error) throw new Error('listing_changes write: ' + error.message);
  }

  async recent(log: ChangeLogName, limit: number): Promise<unknown[]> {
    const { data, error } = await this.db.from('listing_changes').select('request')
      .eq('request->>log', log).order('id', { ascending: false }).limit(limit);
    if (error) throw new Error('listing_changes read: ' + error.message);
    return ((data ?? []) as { request: { row: unknown } }[]).map(r => r.request.row);
  }
}
