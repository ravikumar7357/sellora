/* THE LIVE PAGE'S DATA — sellora.live_snapshot (migration 0002): two rows, written only by the live job (batch 11b,
 * modules/sales/timers) when it runs LIVE. In Apps Script this was the "Sellora Live vs Last Year" spreadsheet, which
 * liveSnapshotJob keeps writing and publishing as CSV until the page reads Sellora (decision 8a: port-map store 4).
 *
 *   'snapshot'   liveSnapshot_()'s JSON (liveSnapshotWrite_: the sheet's column A)
 *   'months'     liveMonths_()'s JSON (liveMonthsPublish_: the sheet's "months" tab)
 *
 *   read(id)                { data, asOf } or null (never written). A failure throws.
 *   write(id, data, asOf)   replaces that row; asOf = when it was made. Nothing to write (undefined / null) or another id
 *                           → an error, nothing written. A failure throws.
 *
 * THE TEXT COMES BACK EXACTLY AS WRITTEN (key order too: the page's JSON keeps Apps Script's field order). The column is
 * jsonb, which would sort the keys, so the JSON goes in as ONE jsonb string — as job_cursor keeps its values (core/gas/
 * properties.ts). A row put in by hand as a plain JSON object still reads. A side run never writes here: it writes the
 * cache documents side_liveSnapshot / side_liveMonths instead (core/jobs/live.ts). */
import type { Db } from './supabase.ts';

export type LiveSnapshotId = 'snapshot' | 'months';
export const LIVE_SNAPSHOT_IDS: readonly LiveSnapshotId[] = ['snapshot', 'months'];

export interface LiveSnapshotRow { data: unknown; asOf: string | null }

export interface LiveSnapshotStore {
  read(id: LiveSnapshotId): Promise<LiveSnapshotRow | null>;
  write(id: LiveSnapshotId, data: unknown, asOf: Date): Promise<void>;
}

function checkId(id: string): LiveSnapshotId {
  if (!(LIVE_SNAPSHOT_IDS as readonly string[]).includes(id)) throw new Error('live_snapshot: the row must be snapshot or months, not "' + id + '"');
  return id as LiveSnapshotId;
}

function textOf(data: unknown): string {
  const s = data === null ? undefined : JSON.stringify(data);
  if (s === undefined) throw new Error('live_snapshot write: nothing to write');
  return s;
}

const parsed = (v: unknown): unknown => (typeof v === 'string' ? JSON.parse(v) : v);

export class MemoryLiveSnapshotStore implements LiveSnapshotStore {
  readonly rows = new Map<LiveSnapshotId, { text: string; asOf: string }>();
  async read(id: LiveSnapshotId) {
    const r = this.rows.get(checkId(id));
    return r ? { data: JSON.parse(r.text), asOf: r.asOf } : null;
  }
  async write(id: LiveSnapshotId, data: unknown, asOf: Date) {
    const k = checkId(id), text = textOf(data);
    this.rows.set(k, { text, asOf: asOf.toISOString() });
  }
}

export class SupabaseLiveSnapshotStore implements LiveSnapshotStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }

  async read(id: LiveSnapshotId): Promise<LiveSnapshotRow | null> {
    const { data, error } = await this.db.from('live_snapshot').select('data,as_of').eq('id', checkId(id)).maybeSingle();
    if (error) throw new Error('live_snapshot read: ' + error.message);
    const r = data as { data: unknown; as_of: string | null } | null;
    return r ? { data: parsed(r.data), asOf: r.as_of == null ? null : String(r.as_of) } : null;
  }

  async write(id: LiveSnapshotId, data: unknown, asOf: Date): Promise<void> {
    const k = checkId(id), text = textOf(data);
    const { error } = await this.db.from('live_snapshot').upsert({ id: k, data: text, as_of: asOf.toISOString() }, { onConflict: 'id' });
    if (error) throw new Error('live_snapshot write: ' + error.message);
  }
}
