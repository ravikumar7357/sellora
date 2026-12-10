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
 *                    NEWEST = by sent_at, then by id (10 Dec 2026): a row the one-time copy brings over keeps its own old
 *                    time, so it sorts into its place, before the rows this backend wrote, even when it was copied after
 *                    them. A live row's sent_at is the time it was written, so for live rows the order is the id order.
 *   copyKeys()       the copy_key of every row the one-time copy wrote (migration 0008; live rows have none).
 *   copyIn(rows)     the one-time copy (core/jobs/copy-once.ts): rows with their own sent_at and copy_key; a copy_key that
 *                    is already there is left alone (never two rows for one old row). Answers how many were added.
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
  /** When it was sent (ISO). Only the one-time copy gives it (the old row's own time); a live row gets the time it is written. */
  sentAt?: string;
  /** The one-time copy's key for this old row. Live rows have none. */
  copyKey?: string;
}

/** A row of the one-time copy: its own time and key are required. */
export type CopiedChange = ChangeEntry & { sentAt: string; copyKey: string };

export interface ListingChangesStore {
  append(e: ChangeEntry): Promise<void>;
  /** The newest `limit` rows of one log, newest first: the old rows only. */
  recent(log: ChangeLogName, limit: number): Promise<unknown[]>;
  copyKeys(): Promise<Set<string>>;
  copyIn(rows: CopiedChange[]): Promise<number>;
}

export class MemoryListingChanges implements ListingChangesStore {
  readonly entries: ChangeEntry[] = [];
  async append(e: ChangeEntry): Promise<void> {
    const live: ChangeEntry = { ...e, sentAt: new Date().toISOString() };
    delete live.copyKey;
    this.entries.push(structuredClone(live));
  }
  async recent(log: ChangeLogName, limit: number): Promise<unknown[]> {
    // newest first: sent_at, then the order written (the id)
    return this.entries.map((e, i) => ({ t: e.sentAt ?? '', i, e })).filter(x => x.e.log === log)
      .sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : b.i - a.i))
      .slice(0, limit).map(x => structuredClone(x.e.row));
  }
  async copyKeys(): Promise<Set<string>> {
    return new Set(this.entries.map(e => e.copyKey).filter((k): k is string => !!k));
  }
  async copyIn(rows: CopiedChange[]): Promise<number> {
    const have = await this.copyKeys();
    let n = 0;
    for (const r of rows) {
      if (have.has(r.copyKey)) continue;
      have.add(r.copyKey);
      this.entries.push(structuredClone(r));
      n++;
    }
    return n;
  }
}

const PAGE = 1000;

export class SupabaseListingChanges implements ListingChangesStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }

  async append(e: ChangeEntry): Promise<void> {
    const { error } = await this.db.from('listing_changes').insert(columns(e));
    if (error) throw new Error('listing_changes write: ' + error.message);
  }

  async recent(log: ChangeLogName, limit: number): Promise<unknown[]> {
    const { data, error } = await this.db.from('listing_changes').select('request')
      .eq('request->>log', log).order('sent_at', { ascending: false }).order('id', { ascending: false }).limit(limit);
    if (error) throw new Error('listing_changes read: ' + error.message);
    return ((data ?? []) as { request: { row: unknown } }[]).map(r => r.request.row);
  }

  async copyKeys(): Promise<Set<string>> {
    const out = new Set<string>();
    for (let i = 0; ; i += PAGE) {
      const { data, error } = await this.db.from('listing_changes').select('id,copy_key')
        .not('copy_key', 'is', null).order('id').range(i, i + PAGE - 1);
      if (error) throw new Error('listing_changes read: ' + error.message);
      const rows = (data ?? []) as { copy_key: string }[];
      for (const r of rows) out.add(r.copy_key);
      if (rows.length < PAGE) return out;
    }
  }

  async copyIn(rows: CopiedChange[]): Promise<number> {
    let n = 0;
    for (let i = 0; i < rows.length; i += 200) {
      const part = rows.slice(i, i + 200).map(r => ({ ...columns(r), sent_at: r.sentAt, copy_key: r.copyKey }));
      const { data, error } = await this.db.from('listing_changes')
        .upsert(part, { onConflict: 'copy_key', ignoreDuplicates: true }).select('id');
      if (error) throw new Error('listing_changes write: ' + error.message);
      n += (data ?? []).length;
    }
    return n;
  }
}

/** The searchable columns of one entry (sent_at and copy_key are added only by the one-time copy). */
function columns(e: ChangeEntry) {
  return {
    kind: e.kind, brand: e.brand ?? null, sku: e.sku ?? null, who_email: e.who || null,
    request: { log: e.log, row: e.row }, preview_only: !!e.previewOnly,
    amazon_status: e.status ?? null, submission_id: e.submissionId || null, feed_id: e.feedId || null,
  };
}
