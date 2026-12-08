/* SAVING A REIMBURSEMENT CACHE — the rules that keep the page from making false claims (batch 14, 8 Dec 2026).
 *
 * The shape (what reimb-data.js rbLoad reads through ?cache=<name>):
 *     { at, d: { SP: { at, rows: [...] }, CPC: { at, rows: [...] } } }
 *   rows    exactly the page's DATA CONTRACT rows (reimb-core.js), brand included. The page reads `d[brand]` as an array OR
 *           as { rows } (rowsOf, reimb-data.js:41): the { at, rows } form keeps each brand's own time in the same document.
 *   at      the time of the OLDER brand's good copy, so the page's "read 8 Dec, 06:12" is never fresher than the data.
 *
 * The rules:
 *   1. NEVER a brand missing. The page reads a backend cache as EVERY brand's (no payoutBrands / ledgerBrands for it) and
 *      then ignores that report's uploads for both brands: a cache without CPC would make CPC's paid items look unpaid.
 *      A brand that fails keeps its last good copy; a brand that has NEVER had one → the cache is not written at all (the
 *      page keeps using the uploads) and the run fails, saying why.
 *   2. NEVER save empty. A brand's answer with no rows (an empty report, CANCELLED, nothing listed) keeps the old copy,
 *      and is never a first copy. A report with rows that reads as 0 rows (Amazon changed a column) is a FAILURE.
 *   3. Each run logs, per cache, the rows per brand and the bytes; over 5 MB a warning ("tell the team").
 * The run is ok when every brand is fresh, kept_old when a brand kept its old copy, failed when nothing was written. */
import type { Brand } from '../../core/amazon/types.ts';
import type { JobResult } from '../../core/jobs/runner.ts';
import { BIG_BYTES, BRANDS, msgOf, type ReimbCache, type ReimbDeps } from './plumbing.ts';

export interface BrandCopy<T> { at: string; rows: T[] }
export interface ReimbDoc<T> { at: string; d: Record<Brand, BrandCopy<T>> }

/** What reading one brand gave: ok with its rows (maybe none), or why it failed. info: what was read (for the log). */
export interface BrandRead<T> { ok: boolean; rows: T[]; why?: string; info: Record<string, unknown> }

/** A brand's copy in the stored document, in either form the page reads; null when it has none. */
export function oldCopyOf<T>(doc: unknown, brand: Brand): BrandCopy<T> | null {
  const o = doc as { at?: unknown; d?: Record<string, unknown> } | null;
  const x = o?.d?.[brand] as { at?: unknown; rows?: unknown } | unknown[] | undefined;
  if (Array.isArray(x)) return { at: String(o?.at ?? ''), rows: x as T[] };
  if (x && Array.isArray((x as { rows?: unknown }).rows)) return { at: String((x as { at?: unknown }).at ?? o?.at ?? ''), rows: (x as { rows: T[] }).rows };
  return null;
}

/** Reads each brand asked for, applies the rules above and writes the cache (or not). */
export async function buildCache<T>(d: ReimbDeps, name: ReimbCache, readBrand: (brand: Brand, old: BrandCopy<T> | null) => Promise<BrandRead<T>>,
  o: { brands?: Brand[] } = {}): Promise<JobResult> {
  const asked = o.brands?.length ? o.brands : BRANDS;
  const oldDoc = await d.docs.read('main', name);
  const now = d.now().toISOString();
  const copies: Partial<Record<Brand, BrandCopy<T>>> = {};
  const kept: Brand[] = [], none: string[] = [], details: Record<string, unknown> = {};
  for (const b of BRANDS) {
    const old = oldCopyOf<T>(oldDoc, b);
    if (!asked.includes(b)) {
      details[b] = { asked: false };
      if (old) { copies[b] = old; kept.push(b); } else none.push(`${b}: not asked this run and no good copy yet`);
      continue;
    }
    let r: BrandRead<T>;
    try { r = await readBrand(b, old); } catch (e) { r = { ok: false, rows: [], why: msgOf(e).slice(0, 300), info: {} }; }
    const empty = r.ok && !r.rows.length;
    details[b] = { ...r.info, rows: r.rows.length, ...(r.why ? { why: r.why } : {}), ...(empty ? { why: 'no rows in Amazon\'s answer' } : {}) };
    if (r.ok && r.rows.length) { copies[b] = { at: now, rows: r.rows }; continue; }
    const why = r.ok ? 'no rows in Amazon\'s answer' : r.why ?? 'failed';
    if (old) {
      copies[b] = old; kept.push(b);
      d.log.warn({ cache: name, brand: b, why, keptFrom: old.at }, 'reimbursement cache: this brand keeps its last good copy');
    } else none.push(`${b}: ${why}`);
  }
  if (none.length) {
    d.log.warn({ cache: name, details }, 'reimbursement cache NOT saved: a brand has never had a good copy');
    throw new Error(`${name} not saved — ${none.join('; ')}. A cache must hold every brand (the page reads it as every brand's), so the page keeps using the uploads.`);
  }
  const sp = copies.SP!, cpc = copies.CPC!;
  const doc: ReimbDoc<T> = { at: sp.at < cpc.at ? sp.at : cpc.at, d: { SP: sp, CPC: cpc } };
  const bytes = Buffer.byteLength(JSON.stringify(doc));
  await d.docs.write('main', name, doc, { job: name, at: d.now() });
  const rows = { SP: sp.rows.length, CPC: cpc.rows.length };
  d.log.info({ cache: name, rows, bytes, at: doc.at, kept }, 'reimbursement cache saved');
  if (bytes > BIG_BYTES) d.log.warn({ cache: name, bytes }, 'reimbursement cache is over 5 MB: tell the team (no redesign yet)');
  return { rows: rows.SP + rows.CPC, keptOld: kept.length > 0, details: { ...details, rows, bytes, at: doc.at, kept } };
}
