/* LIVE OR SIDE — the one rule for every timer that writes a cache the CACHE MIRROR still copies from Apps Script (batch 13,
 * 8 Dec 2026, agreed with Vansh; his batch 11 / 12 timers use it too). Rule 12: the mirror and a job never both write one
 * cache, and a timer never runs here while its Apps Script twin does.
 *
 *   A job is LIVE only when EVERY cache it writes is named in MIRROR_SKIP (the mirror's own "leave these alone" list,
 *   core/jobs/cache-mirror.ts) and nothing else holds it back (`waiting`, e.g. "phases daily, shop not built yet").
 *     live      the timer runs it (when TIMERS = 1) and it writes the REAL names; a run by hand does the same.
 *     not live  the timer NEVER runs it (no Amazon call at all: its Apps Script twin is still running — port-map risk 1);
 *               a run by hand is a SIDE RUN: it writes `side_<name>` copies, keeps its state under `side_<KEY>` and its
 *               scratch under job `side_<job>`, and never touches a real name. Where the job merges onto what is already
 *               cached, a side run starts from its side copy, or — the first time — from the real (mirrored) copy, so a
 *               correct port builds exactly what Apps Script built (tools/parity.ts --side compares the two).
 * Switch day for a timer = its Apps Script trigger off, its names added to MIRROR_SKIP, restart (docs/runbook.md).
 * At start-up the scheduler logs every such job: live, or waiting and the names still missing from MIRROR_SKIP. */
import { storeOf, type CacheDocStore, type CacheStoreName } from '../gas/cache-doc.ts';
import type { Config } from '../config/env.ts';

export const SIDE = 'side_';

/** MIRROR_SKIP as a list of names. */
export function mirrorSkipOf(cfg: Pick<Config, 'MIRROR_SKIP'>): string[] {
  return String(cfg.MIRROR_SKIP ?? '').split(',').map(s => s.trim()).filter(Boolean);
}

export interface LiveCheck { live: boolean; missing: string[]; waiting: string[] }

/** Live = every name it writes is in MIRROR_SKIP, and nothing waiting. `missing` = the names not in MIRROR_SKIP yet. */
export function liveCheck(writes: readonly string[], skip: readonly string[], waiting: readonly string[] = []): LiveCheck {
  const have = new Set(skip.map(s => s.trim()));
  const missing = writes.filter(n => !have.has(n));
  return { live: !missing.length && !waiting.length, missing, waiting: [...waiting] };
}

/** What a job calls its caches, its stored state, its scratch and its runs, live or side. */
export interface Naming {
  side: boolean;
  /** 'weekly' → 'weekly' (live) or 'side_weekly' (side). */
  cache(name: string): string;
  /** The store ?cache=<that name> reads (Code.gs's routing): a side copy is always read from the main store. */
  store(name: string): CacheStoreName;
  /** 'NIGHTLY_STATE' → 'NIGHTLY_STATE' or 'side_NIGHTLY_STATE' (sellora.job_cursor). */
  state(key: string): string;
  /** 'nightly' → 'nightly' or 'side_nightly': the runner's job name (job_runs, its lease) and the scratch job. */
  job(name: string): string;
}

export function naming(side: boolean): Naming {
  const n = (x: string) => (side ? SIDE + x : x);
  return { side, cache: n, store: name => storeOf(n(name)), state: n, job: n };
}

/** cacheRead_ for a job: live → the real name; side → its side copy, or the real (mirrored) one while it has none. */
export async function readCache(docs: CacheDocStore, nm: Naming, name: string): Promise<unknown> {
  const own = await docs.read(nm.store(name), nm.cache(name));
  if (own != null || !nm.side) return own;
  return docs.read(storeOf(name), name);
}

/** cacheWrite_ / adsPut_ for a job: the name the naming gives, in the store ?cache= reads it from. */
export function writeCache(docs: CacheDocStore, nm: Naming, name: string, obj: unknown, job?: string): Promise<number> {
  return docs.write(nm.store(name), nm.cache(name), obj, job ? { job: nm.job(job) } : {});
}

/** For the start-up log: each job that writes mirrored caches, live or waiting (and why). */
export function liveReport(jobs: readonly { name: string; writes?: readonly string[]; waiting?: readonly string[] }[], skip: readonly string[]) {
  return jobs.filter(j => j.writes?.length).map(j => ({ job: j.name, ...liveCheck(j.writes!, skip, j.waiting ?? []) }));
}
