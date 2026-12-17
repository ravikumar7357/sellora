/* THE CACHE MIRROR — while both backends run, Sellora's cache_doc is filled by COPYING old Apps Script's caches, not by a
 * second set of timers calling Amazon (port-map.md, risk 1). Read-only on the Apps Script side: it only asks
 * GET <APPS_SCRIPT_URL>?key=<API_KEY>&cache=<name>, the route the pages use. No Amazon call, no write anywhere but cache_doc.
 *
 *   names    every cache the pages read through ?cache= (port-map.md 3b): the main cache's, ADS_TABS, and the Listing
 *            cache's — lmMeta first, then the part tabs it names (parts.listings / parts.catalog / aplus), lmAplus_<b> and
 *            lmAplus_Mods_<b>. Names in MIRROR_SKIP are left alone (their writer runs here now).
 *   answer   { ok: true, data } → written to cache_doc (the store Code.gs reads it from), the same JSON.
 *            "nothing cached for … yet" → left as it is (nothing to copy). Anything else → recorded as failed.
 *   same     (17 Dec 2026) an answer exactly the same as this process last wrote for that name is NOT written again
 *            (unchanged): Supabase gets no repeat write, the pages' answer memo and ETag stay valid. Kept in this process's
 *            memory (a restart writes each name once more).
 *   result   one job_runs row: rows = names copied; details = which were empty, failed, skipped, unchanged. Every name failing
 *            (Apps Script down, wrong key) fails the run. The key never appears in a log or a stored error. */
import type { JobResult } from './runner.ts';
import { ADS_TABS, storeOf, type CacheDocStore } from '../gas/cache-doc.ts';
import { urlFetch, type FetchLike } from '../gas/url-fetch.ts';
import { createHash } from 'node:crypto';

/** name → the hash of the answer this process last wrote for it (the same answer is not written twice). */
const LAST_WRITTEN = new Map<string, string>();

export const MIRROR_JOB = 'cacheMirror';

/** The main cache's names the pages read (port-map 3b), without the ERP's, the editor tests' and the scratch tabs. */
export const MIRROR_MAIN = [
  'daily', 'weekly', 'dailyAsin', 'ads', 'adsAsin', 'adsAsinDay', 'srchTerm', 'targeting', 'adGroup', 'placement', 'sessions',
  'matchBiz', 'matchAds', 'kwScout', 'returns', 'recent', 'shopCPC', 'adsDay', 'monthAsin', 'monthWip', 'monthAds', 'amzPage',
  'amzWip', 'v2_weekly', 'v2_dailyAsin', 'v2_adsAsin', 'v2_adsAsinDay',
] as const;
export const LM_BRANDS = ['SP', 'CPC'] as const;

interface LmMeta {
  parts?: { listings?: Record<string, string[]>; catalog?: Record<string, string[]> };
  aplus?: Record<string, { tab?: string }>;
}

/** The Listing cache's names, from lmMeta (ListingMatch.gs writes it with the part tab names). */
export function lmNamesFrom(meta: unknown): string[] {
  const m = (meta ?? {}) as LmMeta, out: string[] = [];
  for (const kind of ['listings', 'catalog'] as const) for (const tabs of Object.values(m.parts?.[kind] ?? {})) if (Array.isArray(tabs)) out.push(...tabs.map(String));
  for (const a of Object.values(m.aplus ?? {})) if (a?.tab) out.push(String(a.tab));
  for (const b of LM_BRANDS) out.push('lmAplus_' + b, 'lmAplus_Mods_' + b);
  return [...new Set(out)].filter(n => /^lm(Listings_|Catalog_|Aplus_)/.test(n));
}

export interface MirrorDeps {
  appsScriptUrl: string;
  apiKey: string;
  store: CacheDocStore;
  fetch?: FetchLike;
  skip?: string[];
  timeoutMs?: number;
  now?: () => Date;
  log?: { info(o: object, msg: string): void };
  /** What was last written, by name (tests give their own; the server keeps one for the process). */
  seen?: Map<string, string>;
}

type Got = { kind: 'data'; data: unknown } | { kind: 'nothing' } | { kind: 'failed'; error: string };

export async function mirrorCaches(d: MirrorDeps): Promise<JobResult> {
  const hide = (s: string) => (d.apiKey ? s.split(d.apiKey).join('[hidden]').split(encodeURIComponent(d.apiKey)).join('[hidden]') : s);
  const skip = new Set((d.skip ?? []).map(s => s.trim()).filter(Boolean));

  const ask = async (name: string): Promise<Got> => {
    const u = new URL(d.appsScriptUrl);
    u.searchParams.set('key', d.apiKey);
    u.searchParams.set('cache', name);
    try {
      const r = await urlFetch(u.toString(), { muteHttpExceptions: true, timeoutMs: d.timeoutMs ?? 120_000 }, d.fetch);
      let b: { ok?: boolean; data?: unknown; error?: string };
      try { b = JSON.parse(r.getContentText()); } catch { return { kind: 'failed', error: `answer ${r.getResponseCode()} was not JSON` }; }
      if (b.ok && b.data) return { kind: 'data', data: b.data };
      if (/^nothing cached for /.test(String(b.error ?? ''))) return { kind: 'nothing' };
      return { kind: 'failed', error: hide(String(b.error ?? `answer ${r.getResponseCode()} without ok`)).slice(0, 200) };
    } catch (e) {
      return { kind: 'failed', error: hide(String(e instanceof Error ? e.message : e)).slice(0, 200) };
    }
  };

  const written: string[] = [], nothing: string[] = [], skipped: string[] = [], unchanged: string[] = [], failed: Record<string, string> = {};
  const seen = d.seen ?? LAST_WRITTEN;
  const copy = async (name: string): Promise<unknown> => {
    if (skip.has(name)) { skipped.push(name); return null; }
    const g = await ask(name);
    if (g.kind === 'data') {
      const h = createHash('sha1').update(JSON.stringify(g.data)).digest('hex');
      if (seen.get(name) === h) { unchanged.push(name); return g.data; }
      await d.store.write(storeOf(name), name, g.data, { job: MIRROR_JOB, ...(d.now ? { at: d.now() } : {}) });
      seen.set(name, h);
      written.push(name);
      return g.data;
    }
    if (g.kind === 'nothing') nothing.push(name); else failed[name] = g.error;
    return null;
  };

  for (const n of [...MIRROR_MAIN, ...ADS_TABS]) await copy(n);
  const meta = await copy('lmMeta');
  for (const n of lmNamesFrom(meta)) await copy(n);

  const nFailed = Object.keys(failed).length;
  d.log?.info({ written: written.length, unchanged: unchanged.length, nothing: nothing.length, failed: nFailed, skipped: skipped.length }, 'cache mirror done');
  if (nFailed && !written.length && !unchanged.length && !nothing.length) throw new Error('every cache failed — first: ' + Object.entries(failed)[0]!.join(': '));
  return { rows: written.length, details: { written: written.length, unchanged: unchanged.length, nothing, skipped, failed } };
}
