/* THE REIMBURSEMENT SCREENS' OWN DATA, copied once from the page's Firestore (migration 0008; port-map.md 3a row 13).
 * Written only by the one-time copy (core/jobs/copy-once.ts) until the page connection after the freeze reads them.
 *
 *   sellora.reimb_uploads   one row per PART of the newest whole upload of one report of one brand, as Firestore kept it
 *                           (reimbData/{brand}_{report}_{n}, 1,500 rows a part): id = the old document id, key
 *                           ('SP_payouts'), part (n), parts (the old `of`), uploaded_ms (the old `uploadedAt`, exactly),
 *                           rows; trail and meta on part 0 only (as the old chunk 0).
 *   sellora.reimb_cases     one row per case record (reimbCases/{brand_type_itemKey}): id = the old document id, data =
 *                           the whole record as it was, plus brand, type, item_key, status, up_ms (its `up`) to search by.
 *
 *   uploadStamps()          key → uploaded_ms of what is here.
 *   putUpload(parts)        writes one upload's parts (replacing a part with the same id), then removes this key's parts
 *                           from `parts` on (left over from a longer, older upload).
 *   caseStamps()            id → up_ms of what is here.
 *   putCases(rows)          writes the records (replacing a record with the same id).
 * A failure throws. */
import type { Db } from './supabase.ts';

export interface ReimbUploadPart {
  id: string;
  key: string;
  part: number;
  brand: string;
  report: string;
  parts: number;
  uploaded_ms: number;
  rows: unknown[];
  trail: unknown;
  meta: unknown;
}

export interface ReimbCaseRow {
  id: string;
  brand: string | null;
  type: string | null;
  item_key: string | null;
  status: string | null;
  up_ms: number | null;
  data: Record<string, unknown>;
}

export interface ReimbCopyStore {
  uploadStamps(): Promise<Map<string, number>>;
  putUpload(parts: ReimbUploadPart[]): Promise<void>;
  caseStamps(): Promise<Map<string, number | null>>;
  putCases(rows: ReimbCaseRow[]): Promise<void>;
}

export class MemoryReimbCopyStore implements ReimbCopyStore {
  readonly uploads = new Map<string, ReimbUploadPart>();
  readonly cases = new Map<string, ReimbCaseRow>();
  async uploadStamps() {
    const out = new Map<string, number>();
    for (const p of this.uploads.values()) if (p.part === 0) out.set(p.key, p.uploaded_ms);
    return out;
  }
  async putUpload(parts: ReimbUploadPart[]) {
    if (!parts.length) return;
    for (const p of parts) this.uploads.set(p.id, structuredClone(p));
    const key = parts[0]!.key, n = parts[0]!.parts;
    for (const [id, p] of this.uploads) if (p.key === key && p.part >= n) this.uploads.delete(id);
  }
  async caseStamps() {
    return new Map([...this.cases.values()].map(c => [c.id, c.up_ms] as [string, number | null]));
  }
  async putCases(rows: ReimbCaseRow[]) { for (const r of rows) this.cases.set(r.id, structuredClone(r)); }
}

const PAGE = 1000;

export class SupabaseReimbCopyStore implements ReimbCopyStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }

  async uploadStamps() {
    const { data, error } = await this.db.from('reimb_uploads').select('key,uploaded_ms').eq('part', 0);
    if (error) throw new Error('reimb_uploads read: ' + error.message);
    return new Map(((data ?? []) as { key: string; uploaded_ms: number | string }[]).map(r => [r.key, Number(r.uploaded_ms)] as [string, number]));
  }

  async putUpload(parts: ReimbUploadPart[]) {
    if (!parts.length) return;
    for (const p of parts) {                     // one part a request: a part is up to 1,500 rows
      const { error } = await this.db.from('reimb_uploads').upsert({ ...p, copied_at: new Date().toISOString() }, { onConflict: 'id' });
      if (error) throw new Error('reimb_uploads write: ' + error.message);
    }
    const { error } = await this.db.from('reimb_uploads').delete().eq('key', parts[0]!.key).gte('part', parts[0]!.parts);
    if (error) throw new Error('reimb_uploads write: ' + error.message);
  }

  async caseStamps() {
    const out = new Map<string, number | null>();
    for (let i = 0; ; i += PAGE) {
      const { data, error } = await this.db.from('reimb_cases').select('id,up_ms').order('id').range(i, i + PAGE - 1);
      if (error) throw new Error('reimb_cases read: ' + error.message);
      const rows = (data ?? []) as { id: string; up_ms: number | string | null }[];
      for (const r of rows) out.set(r.id, r.up_ms == null ? null : Number(r.up_ms));
      if (rows.length < PAGE) return out;
    }
  }

  async putCases(rows: ReimbCaseRow[]) {
    for (let i = 0; i < rows.length; i += 200) {
      const at = new Date().toISOString();
      const { error } = await this.db.from('reimb_cases').upsert(rows.slice(i, i + 200).map(r => ({ ...r, copied_at: at })), { onConflict: 'id' });
      if (error) throw new Error('reimb_cases write: ' + error.message);
    }
  }
}
