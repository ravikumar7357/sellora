/* THE WEEKLY STORE, SAVED BY THE SERVER (25 Dec 2026, Vishesh: last night's figures saved before anybody opens a page, modules/ads/timers/week-save.ts).
 *
 * The weekly store of Product Performance and PPC & Organic is Sellora's own: audit/weekly and weeklyrows/0, 1, 2 …. As everything the page saves, it lies in
 * the ERP's database (schema core), and the page saves it there through core.rt_save (frontend/vendor/erp-data/build.js, layer.js). This store asks
 * the SAME function with the server's key, in the same form, one document a call. So a save of the server's stands in the ERP's log of saves like
 * a person's (who: 'server'), and nothing new has to be set up in the database.
 *
 *   save(path, data)   the whole document, put in place of the one that is there
 * ONLY THE NAMES BELOW: anything else is refused here, whoever asks. It cannot delete, and it cannot read (page-docs.ts does). A failure throws.
 * core.rt_save can answer before the document can be read: a caller that needs to know reads it back. */
import type { Db } from './supabase.ts';
import type { MemoryPageDocsStore } from './page-docs.ts';

export const WEEKLY_DOC = /^(audit\/weekly|weeklyrows\/(0|[1-9]\d{0,3}))$/;
/** What stands beside these saves in the ERP's log (the page's own say 'sellora ' and the screen). */
export const WEEKLY_SCREEN = 'sellora server weeksave';

export interface WeeklySaveStore { save(path: string, data: Record<string, unknown>): Promise<void> }

const okDoc = (path: string, data: unknown): void => {
  if (!WEEKLY_DOC.test(path)) throw new Error('weekly store: not one of its documents: ' + String(path).slice(0, 60));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('weekly store: nothing to save in ' + path);
};

/** For tests and DATA_PROVIDER=memory: into the documents that MemoryPageDocsStore holds. `fail`: the next saves throw, by path. */
export class MemoryWeeklySaveStore implements WeeklySaveStore {
  private readonly to: MemoryPageDocsStore;
  readonly log: string[] = [];
  fail: ((path: string) => string | null) | null = null;
  constructor(to: MemoryPageDocsStore) { this.to = to; }
  async save(path: string, data: Record<string, unknown>) {
    okDoc(path, data);
    const why = this.fail?.(path);
    if (why) throw new Error(why);
    this.log.push(path);
    this.to.docs.set(path, structuredClone(data));
  }
}

export class SupabaseWeeklySaveStore implements WeeklySaveStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async save(path: string, data: Record<string, unknown>) {
    okDoc(path, data);
    const { data: n, error } = await this.db.schema('core').rpc('rt_save', { p_changes: [{ k: 'put', p: 'fs/' + path, v: data, t: new Date().toISOString() }], p_screen: WEEKLY_SCREEN });
    if (error) throw new Error('weekly store, saving ' + path + ': ' + error.message);
    if (n !== 1) throw new Error('weekly store, saving ' + path + ': the database took ' + String(n) + ' changes instead of 1');
  }
}
