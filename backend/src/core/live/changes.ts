/* LIVE UPDATES — CHANGE SIGNALS. "This changed", never the data itself (docs/live-updates.md).
 *
 *   publishChange(topic, brand)   the one core helper. Stores the change (sellora.live_changes, migration 0003 — kept 7
 *                                 days, so /changes can catch a sleeping page up) and hands it to every open live
 *                                 connection of THIS process at once. The database trigger of 0003 also sends a Postgres
 *                                 NOTIFY 'sellora_changes'; other server processes hear the row through Supabase Realtime
 *                                 (live/realtime.ts) and hand it to THEIR connections — so it works across processes.
 *   topics                        cache:<name>   a cache_doc write (every one: the decorator below)
 *                                 table:<name>   any other table written (job_cursor, listing_changes; a job that writes a
 *                                                table of its own calls tableWritten(table, brand) after the write)
 *                                 job:<name>     a job_runs row finished (ok, failed, kept_old or skipped: core/jobs/runner.ts)
 *   brand                         'SP' / 'CPC' when the change is one brand's, null when it is not one brand's.
 *
 * A signal NEVER breaks the write it follows: a failure to store it (0003 not run yet, the database away) is logged
 * (at most once in 10 minutes) and the change still goes to this process's connections. */
import type { Db } from '../db/supabase.ts';
import type { Brand } from '../amazon/types.ts';
import type { CacheDocStore, CacheStoreName, CacheWriteMeta } from '../gas/cache-doc.ts';
import type { PropertyStore } from '../gas/properties.ts';
import type { ChangeEntry, ListingChangesStore } from '../db/listing-changes.ts';
import type { LiveSnapshotStore } from '../db/live-snapshot.ts';

/** What one signal carries. `at` is an ISO time; `id` is the stored row's id (not sent to the page). */
export interface Change { topic: string; brand: Brand | null; at: string; id?: string }

export const topics = {
  cache: (name: string) => 'cache:' + name,
  table: (table: string) => 'table:' + table,
  job: (job: string) => 'job:' + job,
};

/** The brand a cache name belongs to: "lmListings_SP_4_0" → SP, "lmAplus_CPC" → CPC, "daily" → null (both). */
export function brandOfName(name: string): Brand | null {
  const m = /(?:^|_)(SP|CPC)(?:_|$)/.exec(name);
  return m ? (m[1] as Brand) : null;
}

/** How long changes are kept (and how far back /changes and a reconnect can catch up). */
export const KEEP_MS = 7 * 24 * 3600_000;

export interface ChangeStore {
  /** Store one change; answers it with its id when the store gives one. */
  append(c: Change): Promise<Change>;
  /** Changes at or after `at`, oldest first, at most `limit`. */
  since(at: Date, limit: number): Promise<Change[]>;
  /** Forget changes older than `before`. */
  trim(before: Date): Promise<void>;
}

export class MemoryChangeStore implements ChangeStore {
  readonly rows: Change[] = [];
  private n = 0;
  async append(c: Change): Promise<Change> {
    const row = { ...c, id: String(++this.n) };
    this.rows.push(row);
    return row;
  }
  async since(at: Date, limit: number): Promise<Change[]> {
    const t = at.getTime();
    return this.rows.filter(r => Date.parse(r.at) >= t).slice(0, limit);
  }
  async trim(before: Date): Promise<void> {
    const t = before.getTime();
    while (this.rows.length && Date.parse(this.rows[0]!.at) < t) this.rows.shift();
  }
}

/** A row of sellora.live_changes (from PostgREST or Realtime) as a Change. */
export function changeOfRow(r: Record<string, unknown>): Change | null {
  const at = Date.parse(String(r.at ?? ''));
  if (!r.topic || isNaN(at)) return null;
  const brand = r.brand === 'SP' || r.brand === 'CPC' ? r.brand : null;
  return { topic: String(r.topic), brand, at: new Date(at).toISOString(), ...(r.id != null ? { id: String(r.id) } : {}) };
}

/** sellora.live_changes (supabase/migrations/0003_live_changes.sql). */
export class SupabaseChangeStore implements ChangeStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async append(c: Change): Promise<Change> {
    const { data, error } = await this.db.from('live_changes').insert({ topic: c.topic, brand: c.brand, at: c.at }).select('id').single();
    if (error) throw new Error('live_changes insert: ' + error.message);
    return { ...c, id: String((data as { id: number | string }).id) };
  }
  async since(at: Date, limit: number): Promise<Change[]> {
    const { data, error } = await this.db.from('live_changes').select('id,topic,brand,at')
      .gte('at', at.toISOString()).order('at').order('id').limit(limit);
    if (error) throw new Error('live_changes read: ' + error.message);
    return ((data ?? []) as Record<string, unknown>[]).map(changeOfRow).filter((c): c is Change => c !== null);
  }
  async trim(before: Date): Promise<void> {
    const { error } = await this.db.from('live_changes').delete().lt('at', before.toISOString());
    if (error) throw new Error('live_changes trim: ' + error.message);
  }
}

type Listener = (c: Change) => void;
interface HubLog { info(o: object, msg: string): void; warn(o: object, msg: string): void }

export interface HubOptions {
  now?: () => Date;
  log?: HubLog;
  /** How often old changes are trimmed (at most), on a publish. Default 1 hour. */
  trimEveryMs?: number;
}

export class ChangeHub {
  private readonly store: ChangeStore;
  /** The clock changes are stamped with (the live routes use it too). */
  readonly now: () => Date;
  private readonly log: HubLog | undefined;
  private readonly trimEveryMs: number;
  private readonly listeners = new Set<Listener>();
  /** ids already handed out (this process's own rows come back through Realtime too): the last 2,000. */
  private readonly seen = new Set<string>();
  private lastTrim = 0;
  private lastWarn = 0;
  private starter: (() => () => void) | null = null;
  private stopAcross: (() => void) | null = null;

  constructor(store: ChangeStore, opts: HubOptions = {}) {
    this.store = store;
    this.now = opts.now ?? (() => new Date());
    this.log = opts.log;
    this.trimEveryMs = opts.trimEveryMs ?? 3600_000;
  }

  /** THE helper: something changed. Never throws. */
  async publishChange(topic: string, brand: Brand | null = null): Promise<void> {
    let c: Change = { topic, brand, at: this.now().toISOString() };
    try {
      c = await this.store.append(c);
    } catch (e) {
      this.warn('a change signal was not stored (has migration 0003 been run?)', e);
    }
    this.deliver(c);
    void this.trimMaybe();
  }

  /** A job wrote a table (other than cache_doc, which signals by itself). */
  tableWritten(table: string, brand: Brand | null = null): Promise<void> {
    return this.publishChange(topics.table(table), brand);
  }

  /** A change stored by ANOTHER process (or this one: dropped, it was handed out already). */
  receive(c: Change): void { this.deliver(c); }

  /** Changes at or after `at`, oldest first. */
  since(at: Date, limit: number): Promise<Change[]> { return this.store.since(at, limit); }

  /** Each open live connection listens here. The first one starts hearing other processes (when set up). */
  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    if (this.starter && !this.stopAcross) this.stopAcross = this.starter();
    return () => { this.listeners.delete(fn); };
  }

  get listening(): number { return this.listeners.size; }

  /** index.ts only: how to hear other processes' changes. Started with the first live connection, never in tests. */
  listenAcrossProcesses(start: () => () => void): void {
    this.starter = start;
    if (this.listeners.size && !this.stopAcross) this.stopAcross = start();
  }

  close(): void {
    this.stopAcross?.();
    this.stopAcross = null;
    this.listeners.clear();
  }

  private deliver(c: Change): void {
    if (c.id) {
      if (this.seen.has(c.id)) return;
      this.seen.add(c.id);
      if (this.seen.size > 2000) this.seen.delete(this.seen.values().next().value!);
    }
    for (const fn of [...this.listeners]) {
      try { fn(c); } catch { /* one broken connection never stops the others */ }
    }
  }

  private async trimMaybe(): Promise<void> {
    const t = this.now().getTime();
    if (t - this.lastTrim < this.trimEveryMs) return;
    this.lastTrim = t;
    try { await this.store.trim(new Date(t - KEEP_MS)); } catch (e) { this.warn('old change signals were not trimmed', e); }
  }

  private warn(msg: string, e: unknown): void {
    const t = this.now().getTime();
    if (t - this.lastWarn < 600_000) return;
    this.lastWarn = t;
    this.log?.warn({ error: String(e instanceof Error ? e.message : e).slice(0, 200) }, msg);
  }
}

/* ---- every write signals: the stores, wrapped (core/services.ts) ---- */

/** Every cache_doc write → cache:<name>, with the brand of the name. */
export function cacheDocsWithChanges(store: CacheDocStore, hub: ChangeHub): CacheDocStore {
  return {
    read: (s, n) => store.read(s, n),
    stamp: (s, n) => store.stamp(s, n),
    list: s => store.list(s),
    async write(s: CacheStoreName, name: string, obj: unknown, meta?: CacheWriteMeta) {
      const cells = await store.write(s, name, obj, meta);
      await hub.publishChange(topics.cache(name), brandOfName(name));
      return cells;
    },
    ...(store.remove ? {
      async remove(s: CacheStoreName, name: string) {          // sellora fill start (core/jobs/fill.ts), additive
        const gone = await store.remove!(s, name);
        if (gone) await hub.publishChange(topics.cache(name), brandOfName(name));
        return gone;
      },
    } : {}),
  };
}

/** Every stored value written (NIGHTLY_STATE …, table job_cursor) → table:job_cursor. ?cacheState reads it. */
export function propsWithChanges(store: PropertyStore, hub: ChangeHub): PropertyStore {
  return {
    getProperty: k => store.getProperty(k),
    async setProperty(k, v) { await store.setProperty(k, v); await hub.tableWritten('job_cursor'); },
    async deleteProperty(k) { await store.deleteProperty(k); await hub.tableWritten('job_cursor'); },
  };
}

/** Every live page row written (the live job, batch 11b) → table:live_snapshot. */
export function liveSnapshotWithChanges(store: LiveSnapshotStore, hub: ChangeHub): LiveSnapshotStore {
  return {
    read: id => store.read(id),
    async write(id, data, asOf) { await store.write(id, data, asOf); await hub.tableWritten('live_snapshot'); },
  };
}

/** Every listing change row → table:listing_changes, with its brand. */
export function listingChangesWithChanges(store: ListingChangesStore, hub: ChangeHub): ListingChangesStore {
  return {
    recent: (log, n) => store.recent(log, n),
    async append(e: ChangeEntry) {
      await store.append(e);
      await hub.tableWritten('listing_changes', e.brand === 'SP' || e.brand === 'CPC' ? e.brand : null);
    },
    copyKeys: () => store.copyKeys(),
    async copyIn(rows) {
      const n = await store.copyIn(rows);
      if (n) await hub.tableWritten('listing_changes', null);
      return n;
    },
  };
}
