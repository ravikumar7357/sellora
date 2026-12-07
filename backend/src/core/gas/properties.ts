/* Script Properties used as STORED VALUES (NIGHTLY_STATE, LM_STATE, LIMG_LOG, …), in Supabase table sellora.job_cursor.
 * Keys and settings are NOT here: they come from .env (core/config/env.ts).
 *
 * Same behaviour as PropertiesService.getScriptProperties(): values are strings; getProperty answers null for a name never
 * set; setProperty replaces; deleteProperty removes. One row per name: job = the property's name, state = its string (kept
 * as a JSON string, so the text comes back exactly as it was written). Lease rows ("lease:…", gas/lock.ts) share the table
 * and are never returned here.
 *
 * Async: every call goes to the database. getJson / setJson are the "JSON.parse(prop || '{}')" pattern the code repeats. */
import type { Db } from '../db/supabase.ts';

export interface PropertyStore {
  getProperty(key: string): Promise<string | null>;
  setProperty(key: string, value: string): Promise<void>;
  deleteProperty(key: string): Promise<void>;
}

/** prop_(k): the value trimmed, '' when not set (SpApi.gs prop_). */
export async function propTrimmed(store: PropertyStore, key: string): Promise<string> {
  const v = await store.getProperty(key);
  return v ? String(v).trim() : '';
}

/** try { JSON.parse(getProperty(k) || fallbackText) } catch { fallback } */
export async function getJson<T>(store: PropertyStore, key: string, fallback: T): Promise<T> {
  const v = await store.getProperty(key);
  if (!v) return fallback;
  try { return JSON.parse(v) as T; } catch { return fallback; }
}

export const setJson = (store: PropertyStore, key: string, value: unknown) => store.setProperty(key, JSON.stringify(value));

const LEASE_PREFIX = 'lease:';
function checkName(key: string): string {
  const k = String(key);
  if (!k || k.startsWith(LEASE_PREFIX)) throw new Error(`"${k}" cannot be a property name`);
  return k;
}

export class MemoryPropertyStore implements PropertyStore {
  readonly values = new Map<string, string>();
  async getProperty(key: string) { return this.values.get(checkName(key)) ?? null; }
  async setProperty(key: string, value: string) { this.values.set(checkName(key), String(value)); }
  async deleteProperty(key: string) { this.values.delete(checkName(key)); }
}

export class SupabasePropertyStore implements PropertyStore {
  private readonly db: Db;
  private readonly now: () => Date;
  constructor(db: Db, now: () => Date = () => new Date()) { this.db = db; this.now = now; }

  async getProperty(key: string): Promise<string | null> {
    const { data, error } = await this.db.from('job_cursor').select('state').eq('job', checkName(key)).maybeSingle();
    if (error) throw new Error('job_cursor read: ' + error.message);
    const s = (data as { state: unknown } | null)?.state;
    return s === null || s === undefined ? null : typeof s === 'string' ? s : JSON.stringify(s);
  }

  async setProperty(key: string, value: string): Promise<void> {
    const { error } = await this.db.from('job_cursor')
      .upsert({ job: checkName(key), state: String(value), updated_at: this.now().toISOString() }, { onConflict: 'job' });
    if (error) throw new Error('job_cursor write: ' + error.message);
  }

  async deleteProperty(key: string): Promise<void> {
    const { error } = await this.db.from('job_cursor').delete().eq('job', checkName(key));
    if (error) throw new Error('job_cursor delete: ' + error.message);
  }
}
