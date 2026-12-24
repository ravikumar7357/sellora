/* A PERSON'S EXTRA RIGHTS, READ FROM THEIR ACCESS RECORD (24 Dec 2026: "Apply at Amazon").
 *
 * The Access page saves a person's rights as the document perms/<email> in the ERP's database, and the page reads them back
 * there through core.fs_get (frontend/vendor/erp-data/build.js). This store asks the SAME function with the server's key, so
 * the server decides from exactly what an admin saved. (sellora.perms, core/db/perms.ts, only says who may save at all, and
 * is filled at the freeze.)
 *
 * It reads ONE person's record at a time and answers one question: is this right there? It never lists people and cannot
 * write. Nothing is remembered between two asks: a right taken away is gone on the next request. A failure throws. */
import type { Db } from './supabase.ts';

/** The rights the backend checks, named as the record names them. */
export type Right = 'adsApply';

export interface RightsStore {
  /** true when the person's record gives the right, or makes them an admin (an admin has every right, as on the page). */
  has(email: string, right: Right): Promise<boolean>;
}

const idOf = (email: string) => String(email).trim().toLowerCase();
/** Exactly true, as the page reads it (core/access.js): "true", 1 or a missing field is no. */
const gives = (record: unknown, right: Right): boolean => {
  const r = (record ?? {}) as Record<string, unknown>;
  return r.admin === true || r[right] === true;
};

/** For tests and DATA_PROVIDER=memory: the records as given, by email. */
export class MemoryRightsStore implements RightsStore {
  readonly records = new Map<string, unknown>();
  async has(email: string, right: Right) { return gives(this.records.get(idOf(email)), right); }
}

export class SupabaseRightsStore implements RightsStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async has(email: string, right: Right) {
    const { data, error } = await this.db.schema('core').rpc('fs_get', { p_coll: 'perms', p_id: idOf(email) });
    if (error) throw new Error('access record read: ' + error.message);
    return gives(data, right);
  }
}
