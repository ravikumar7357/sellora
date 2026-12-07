/* Apps Script's CacheService.getScriptCache(), in Node: a cache in this process's memory, with expiry.
 *
 * Same rules as Apps Script: values are strings; put(key, value, seconds) keeps it `seconds` (default 600, at most 21600 =
 * 6 hours); a key over 250 characters or a value over 100 KB throws ("Argument too large"), which the code already catches
 * where it matters. One server process = one cache, as one Apps Script project has one script cache. A restart empties
 * it — the same as Apps Script, which may drop an entry at any time. */

export const DEFAULT_TTL_S = 600;
export const MAX_TTL_S = 21600;
const MAX_KEY = 250;
const MAX_VALUE = 100 * 1024;
const MAX_ENTRIES = 20000;

export class ScriptCache {
  private readonly map = new Map<string, { v: string; until: number }>();
  private readonly now: () => number;
  constructor(now: () => number = Date.now) { this.now = now; }

  get(key: string): string | null {
    const e = this.map.get(key);
    if (!e) return null;
    if (e.until <= this.now()) { this.map.delete(key); return null; }
    return e.v;
  }

  getAll(keys: string[]): Record<string, string> {
    const out: Record<string, string> = {};
    for (const k of keys) { const v = this.get(k); if (v !== null) out[k] = v; }
    return out;
  }

  put(key: string, value: string, ttlSeconds = DEFAULT_TTL_S): void {
    if (key.length > MAX_KEY) throw new Error('Argument too large: key');
    const v = String(value);
    if (Buffer.byteLength(v, 'utf8') > MAX_VALUE) throw new Error('Argument too large: value');
    const ttl = Math.min(Math.max(1, Math.floor(ttlSeconds)), MAX_TTL_S);
    this.map.delete(key);
    this.map.set(key, { v, until: this.now() + ttl * 1000 });
    if (this.map.size > MAX_ENTRIES) this.map.delete(this.map.keys().next().value!);
  }

  putAll(values: Record<string, string>, ttlSeconds = DEFAULT_TTL_S): void {
    for (const [k, v] of Object.entries(values)) this.put(k, v, ttlSeconds);
  }

  remove(key: string): void { this.map.delete(key); }
  removeAll(keys: string[]): void { for (const k of keys) this.map.delete(k); }
}
