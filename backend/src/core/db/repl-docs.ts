/* THE REPLENISH SNAPSHOT'S DOCUMENTS, READ-ONLY (migration 0020, sellora.repl_docs) — the "replrows bridge" (12 Dec 2026).
 * Old Sellora's Apps Script (ReplSnap.gs) writes the Replenish app's snapshot to Firestore after every inventory refresh,
 * and SbMirror.gs copies it into core.fs_docs:
 *   repl/<B>            the header { chunks, n, at, recCols, … }
 *   replrows/<B>_<i>    chunk i: { r: [rows] }
 * This store hands back one brand's documents as they are; core/erp/repl.ts checks and reads them. Nothing here writes.
 *
 *   docs(brand)   the header (coll 'repl') and every chunk still there (coll 'replrows'), in no fixed order; [] = none
 * A failure throws. */
import type { Brand } from '../amazon/types.ts';
import type { Db } from './supabase.ts';

export interface ReplDoc {
  /** 'SP' for the header; 'SP_0', 'SP_1', … for the chunks */
  doc_id: string;
  /** 'repl' (the header) or 'replrows' (a chunk) */
  coll: string;
  /** the document as plain JSON */
  value: unknown;
  /** when this version was written (ISO), or null */
  update_time: string | null;
}

export interface ReplDocsStore {
  docs(brand: Brand): Promise<ReplDoc[]>;
}

const checkBrand = (b: Brand): Brand => { if (b !== 'SP' && b !== 'CPC') throw new Error('repl_docs: not a brand: ' + String(b).slice(0, 20)); return b; };

/** For tests and DATA_PROVIDER=memory: the documents per brand, as given. `fail` makes every read throw. */
export class MemoryReplDocsStore implements ReplDocsStore {
  readonly byBrand = new Map<Brand, ReplDoc[]>();
  fail: string | null = null;
  /** how many reads were made */
  reads = 0;
  set(brand: Brand, docs: ReplDoc[]) { this.byBrand.set(checkBrand(brand), docs); return this; }
  async docs(brand: Brand) {
    this.reads++;
    if (this.fail) throw new Error(this.fail);
    return (this.byBrand.get(checkBrand(brand)) ?? []).map(d => ({ ...d }));
  }
}

export class SupabaseReplDocsStore implements ReplDocsStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async docs(brand: Brand) {
    const { data, error } = await this.db.rpc('repl_docs', { p_brand: checkBrand(brand) });
    if (error) throw new Error('repl_docs ' + brand + ': ' + error.message);
    return ((data ?? []) as { doc_id: unknown; coll: unknown; value: unknown; update_time: unknown }[]).map(r => ({
      doc_id: String(r.doc_id ?? ''), coll: String(r.coll ?? ''),
      value: typeof r.value === 'string' ? JSON.parse(r.value) as unknown : r.value,
      update_time: r.update_time == null ? null : String(r.update_time),
    }));
  }
}
