/* THE DATADIVE PASS-THROUGH — Research.gs ddProxy_. Translated line for line (batch 3, 7 Dec 2026).
 *
 *   GET ?dd=/v1/<path>   → { ok:true, data:<DataDive's JSON> } or { ok:false, error }
 *
 * Forwards ONE GET to DataDive with the server's DD_API_KEY, so the page never sees the key. GET only, /v1/ only. The key
 * is a setting on the droplet (never in a file, never in a log). The Keywords page (research/keywords.js) reads two paths:
 * /v1/niches?pageSize=50 and /v1/niches/<id>/keywords. Whether a DataDive read costs credits is not known here, so the
 * parity examples for this route run only with PARITY_DD=1 (tools/parity.ts). */
import { urlFetch } from '../../core/gas/url-fetch.ts';
import type { J, ResearchDeps } from './plumbing.ts';

export const DD_BASE = 'https://api.datadive.tools';
/** UrlFetchApp's own time limit is about a minute; a DataDive call that hangs answers "DataDive fetch failed" after it. */
export const DD_FETCH_TIMEOUT_MS = 60_000;

export async function ddProxy_(d: ResearchDeps, pathIn: unknown): Promise<J> {
  const path = String(pathIn || '');
  if (path.indexOf('/v1/') !== 0) return { ok: false, error: 'Only /v1/ paths are allowed (got "' + path.slice(0, 40) + '").' };
  const key = String(d.config.DD_API_KEY ?? '');
  if (!key) return { ok: false, error: 'DD_API_KEY is not set on the backend (Script Properties).' };
  let resp;
  try {
    resp = await urlFetch(DD_BASE + path, {
      method: 'get', muteHttpExceptions: true,
      headers: { accept: 'application/json', 'x-api-key': key },
      timeoutMs: DD_FETCH_TIMEOUT_MS,
    }, d.fetch);
  } catch (e) { return { ok: false, error: 'DataDive fetch failed: ' + ((e as Error)?.message || e) }; }
  const code = resp.getResponseCode(), text = resp.getContentText();
  if (code >= 300) return { ok: false, error: 'DataDive ' + code + ': ' + String(text).slice(0, 300) };
  let body: J; try { body = JSON.parse(text); } catch { return { ok: false, error: 'DataDive returned non-JSON.' }; }
  return { ok: true, data: body };
}
