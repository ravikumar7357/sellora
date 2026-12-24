/* THE PAGE'S OWN SAVED DOCUMENTS, READ-ONLY (24 Dec 2026, Vishesh: the lists made every night, modules/ads/timers/today.ts).
 *
 * What people save on the Advertising pages (target ACoS, brand names, the review list, what was snoozed or dismissed) and the weekly
 * sales and unit costs are documents, kept as Firestore keeps them in the ERP's database (schema core). The page reads them there through
 * core.fs_get and core.fs_list (frontend/vendor/erp-data/build.js) with the person's own sign-in. This store asks the SAME two functions
 * with the server's key, so the server reads exactly what the page reads, and nothing new has to be set up in the database.
 *
 *   get(path)    one document as plain JSON ('adsSettings/SP'), null = there is none
 *   list(coll)   every document of a collection: [{ id, data }]
 * ONLY THE NAMES BELOW: anything else is refused here, whoever asks. It has no way to write. A failure throws. */
import type { Db } from './supabase.ts';

/** The documents the night's lists are made from, and no other (frontend/scripts/night-run.js DOCS and LISTS name the same; a test compares them). */
export const PAGE_DOC = /^(adsSettings\/(SP|CPC)|history\/adsmarks|audit\/(weekly|weeklylog|costs)|weeklyrows\/[\w.-]+|imgsnap\/(SP|CPC)|imgrows\/(SP|CPC)_\d+)$/;
export const PAGE_LIST = /^(adsActions|weeklyrows)$/;

export interface PageDocsStore {
  get(path: string): Promise<unknown>;
  list(coll: string): Promise<{ id: string; data: unknown }[]>;
}

const okDoc = (path: string): [string, string] => {
  if (!PAGE_DOC.test(path)) throw new Error('page documents: not one of the documents read here: ' + String(path).slice(0, 60));
  return path.split('/') as [string, string];
};
const okList = (coll: string) => { if (!PAGE_LIST.test(coll)) throw new Error('page documents: not one of the lists read here: ' + String(coll).slice(0, 60)); return coll; };

/** For tests and DATA_PROVIDER=memory: the documents as given, by path. `fail` makes every read throw. */
export class MemoryPageDocsStore implements PageDocsStore {
  readonly docs = new Map<string, unknown>();
  fail: string | null = null;
  async get(path: string) {
    okDoc(path);
    if (this.fail) throw new Error(this.fail);
    return this.docs.has(path) ? structuredClone(this.docs.get(path)) : null;
  }
  async list(coll: string) {
    okList(coll);
    if (this.fail) throw new Error(this.fail);
    return [...this.docs].filter(([p]) => p.startsWith(coll + '/')).map(([p, data]) => ({ id: p.slice(coll.length + 1), data: structuredClone(data) }));
  }
}

export class SupabasePageDocsStore implements PageDocsStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async get(path: string) {
    const [coll, id] = okDoc(path);
    const { data, error } = await this.db.schema('core').rpc('fs_get', { p_coll: coll, p_id: id });
    if (error) throw new Error('page document ' + path + ': ' + error.message);
    return (data ?? null) as unknown;
  }
  async list(coll: string) {
    const { data, error } = await this.db.schema('core').rpc('fs_list', { p_coll: okList(coll) });
    if (error) throw new Error('page documents ' + coll + ': ' + error.message);
    if (data != null && !Array.isArray(data)) throw new Error('page documents ' + coll + ': not a list');
    return ((data ?? []) as { id: unknown; data: unknown }[]).map(x => ({ id: String(x.id ?? ''), data: x.data }));
  }
}
