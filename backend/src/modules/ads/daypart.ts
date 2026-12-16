/* DAYPARTING'S OWN DATA IN NEW SELLORA'S SUPABASE (16 Dec 2026) — NEW routes (no Apps Script ones).
 *
 * WHY: the Dayparting page kept its uploaded hourly report (adsHourly/{brand}_{n}) and its schedule (adsDaypart/{brand}) in
 * the shared data store the old page and the ERP share. Rule (Vishesh, 16 Dec): Amazon data lands in new Sellora's Supabase
 * first and the page reads it from there through the backend. So on the new backend the page saves and reads them here:
 *   GET  ?route=daypart:get                          → { ok, hourly: { SP, CPC }, sched: { SP, CPC } } (null = none yet)
 *   POST ?route=daypart:hourly  { brand, rec }       → { ok, brand, rows }   one brand's whole hourly upload, replaced
 *   POST ?route=daypart:sched   { brand, rec }       → { ok, brand }         one brand's schedule record, replaced
 * Stored as two cache documents per brand in the "ads" cache store (sellora.cache_doc, no new table): dpHourly_<B> and
 * dpSched_<B>. The page's own record is kept as it sends it (the page builds the trail, the merge and the chunks' content).
 * A save needs a signed-in person (the door has checked the write key; who.email is the person). Nothing here calls Amazon:
 * sending a schedule to Amazon stays the page's own Apply, unchanged. */
import type { CacheDocStore } from '../../core/gas/cache-doc.ts';
import type { Writer } from '../../core/auth/writer-of.ts';
import type { Brand } from '../../core/amazon/types.ts';

type J = Record<string, unknown>;
export const DP_NAMES = { hourly: (b: Brand) => 'dpHourly_' + b, sched: (b: Brand) => 'dpSched_' + b } as const;
/** The most an upload may hold (JSON text): sellora.cache_doc keeps it as one document. 30 days × 24 hours × a few hundred
 *  campaigns is well inside. */
export const DP_MAX_BYTES = 12 * 1024 * 1024;
const NO_DB = 'Sellora\'s database is not connected on this server, so Dayparting\'s data cannot be kept here.';

const brandOfBody = (b: unknown): Brand | null => {
  const s = String(b ?? '').trim().toUpperCase();
  return s === 'SP' || s === 'CPC' ? s : null;
};
const isObj = (v: unknown): v is J => !!v && typeof v === 'object' && !Array.isArray(v);

export async function daypartGet(store: CacheDocStore | null): Promise<J> {
  if (!store) return { ok: false, error: NO_DB };
  const out: J = { ok: true, hourly: {}, sched: {} };
  for (const b of ['SP', 'CPC'] as const) {
    const [h, s] = await Promise.all([store.read('ads', DP_NAMES.hourly(b)), store.read('ads', DP_NAMES.sched(b))]);
    (out.hourly as J)[b] = isObj(h) ? h : null;
    (out.sched as J)[b] = isObj(s) ? s : null;
  }
  return out;
}

export async function daypartPut(store: CacheDocStore | null, kind: 'hourly' | 'sched', body: J, who: Writer | null): Promise<J> {
  if (!who || !who.email) return { ok: false, error: 'Sign in again — the backend could not confirm who you are (' + (who?.why || 'no sign-in') + ').' };
  const brand = brandOfBody(body.brand);
  if (!brand) return { ok: false, error: 'Missing or unknown brand: send brand SP or CPC.' };
  const rec = body.rec;
  if (!isObj(rec)) return { ok: false, error: 'Missing rec: the ' + (kind === 'hourly' ? 'hourly upload' : 'schedule') + ' to save.' };
  if (kind === 'hourly' && !Array.isArray(rec.rows)) return { ok: false, error: 'The hourly upload has no rows.' };
  if (kind === 'hourly' && !(rec.rows as unknown[]).length) return { ok: false, error: 'The hourly upload has no rows: nothing was saved.' };
  if (rec.brand != null && brandOfBody(rec.brand) !== brand) return { ok: false, error: 'The record is for another brand than the one sent.' };
  if (!store) return { ok: false, error: NO_DB };
  const text = JSON.stringify(rec);
  if (Buffer.byteLength(text) > DP_MAX_BYTES) return { ok: false, error: 'The hourly upload is too big to keep in one go: upload fewer days.' };
  await store.write('ads', DP_NAMES[kind](brand), rec, { job: 'daypart:' + kind + ' by ' + who.email });
  return kind === 'hourly' ? { ok: true, brand, rows: (rec.rows as unknown[]).length } : { ok: true, brand };
}
