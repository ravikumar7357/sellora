/* THE ERP CONNECTION — READ-ONLY. The ERP's Supabase project keeps a copy of the FabriCrush Inventory app's Firestore
 * documents in the table core.fs_docs (project, path, coll, doc_id, value jsonb, update_time, bytes, seen_at, first_seen,
 * gone_at, fp; primary key (project, path)). Sellora reads the inventory app's documents (project = 'fabricrush-inventory')
 * and skips the ones that are gone (gone_at set).
 *
 * THE KEY ERP_SUPABASE_KEY CAN ALSO WRITE, so this file is the ONLY way to the ERP and it can only SELECT:
 *   - it speaks to the database's web API directly with GET requests — there is no Supabase client here, so there is no
 *     insert / update / upsert / delete / rpc to call by mistake;
 *   - ErpDocs has ONE method, get(); the request function refuses any method but GET, and any address but
 *     <ERP_SUPABASE_URL>/rest/v1/fs_docs;
 *   - test/erp-readonly.test.ts fails if any code path sends anything else to the ERP project, if this file grows a write
 *     word, or if any other file uses the ERP settings.
 * The key goes only in the request headers; it is never in a log line, an error or a job_runs row.
 *
 * WHAT A DOCUMENT HOLDS. InvSync.gs writes every document as { json: <text>, at: <ms> } (invPutW_), and reads back JSON.parse
 * of `json` (invGet_). The mirror's `value` is that document; get() accepts it as plain fields ({ json: '…' }), as
 * Firestore's typed fields ({ json: { stringValue: '…' } }) or wrapped in { fields: … }, and hands back the parsed json. */

export const ERP_PROJECT = 'fabricrush-inventory';
export const ERP_TABLE = 'fs_docs';
export const ERP_SCHEMA = 'core';
const IDS_PER_REQUEST = 5;        // a chunk document is up to ~700 KB: a few at a time

export interface ErpDoc {
  coll: string;
  id: string;
  /** The document's json, parsed — null when it holds none (as invGet_). */
  json: unknown;
  /** The mirror's update_time (changes each time the ERP rewrites the document). */
  updateTime: string | null;
}

export type ErpFetch = (url: string, init: { method: 'GET'; headers: Record<string, string>; signal?: AbortSignal }) => Promise<Response>;

/** The document's json from the mirror's value (see the header). */
export function docJson(value: unknown, where: string): unknown {
  let v = value as Record<string, unknown> | null;
  if (v == null) return null;
  if (typeof v === 'object' && !Array.isArray(v) && v.fields && typeof v.fields === 'object') v = v.fields as Record<string, unknown>;
  if (typeof v !== 'object' || Array.isArray(v)) throw new Error(`ERP document ${where}: its value is not an object`);
  const j = v.json as unknown;
  if (j == null) return null;
  const text = typeof j === 'string' ? j : typeof j === 'object' && typeof (j as { stringValue?: unknown }).stringValue === 'string' ? (j as { stringValue: string }).stringValue : null;
  if (text == null) throw new Error(`ERP document ${where}: "json" is neither text nor a Firestore string`);
  if (!text) return null;
  try { return JSON.parse(text); } catch { throw new Error(`ERP document ${where}: "json" is not JSON`); }
}

export class ErpDocs {
  readonly #base: string;
  readonly #key: string;
  readonly #fetch: ErpFetch;
  readonly #timeoutMs: number;

  constructor(url: string, key: string, opts: { fetch?: ErpFetch; timeoutMs?: number } = {}) {
    if (!url || !key) throw new Error('the ERP connection needs ERP_SUPABASE_URL and ERP_SUPABASE_KEY');
    this.#base = url.replace(/\/+$/, '') + '/rest/v1/' + ERP_TABLE;
    this.#key = key;
    this.#fetch = opts.fetch ?? ((u, i) => fetch(u, i));
    this.#timeoutMs = opts.timeoutMs ?? 120_000;
  }

  /** The documents <coll>/<id> that exist and are not gone, by id. A missing id is simply not in the answer. */
  async get(coll: string, ids: string[]): Promise<Map<string, ErpDoc>> {
    const out = new Map<string, ErpDoc>();
    const want = [...new Set(ids)];
    for (let i = 0; i < want.length; i += IDS_PER_REQUEST) {
      const part = want.slice(i, i + IDS_PER_REQUEST);
      const q = new URLSearchParams();
      q.set('select', 'coll,doc_id,value,update_time');
      q.set('project', 'eq.' + ERP_PROJECT);
      q.set('coll', 'eq.' + coll);
      q.set('doc_id', 'in.(' + part.map(x => '"' + x.replace(/["\\]/g, '') + '"').join(',') + ')');
      q.set('gone_at', 'is.null');
      for (const r of await this.#select(q)) {
        const id = String(r.doc_id ?? '');
        if (r.coll !== coll || !part.includes(id)) continue;
        out.set(id, { coll, id, json: docJson(r.value, coll + '/' + id), updateTime: r.update_time == null ? null : String(r.update_time) });
      }
    }
    return out;
  }

  /** The one request this connection can make: GET <url>/rest/v1/fs_docs?…, schema core. */
  async #select(q: URLSearchParams): Promise<Record<string, unknown>[]> {
    const url = this.#base + '?' + q.toString();
    if (!url.startsWith(this.#base + '?')) throw new Error('the ERP connection only reads ' + ERP_SCHEMA + '.' + ERP_TABLE);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), this.#timeoutMs);
    let res: Response;
    try {
      res = await this.#fetch(url, {
        method: 'GET',
        headers: { apikey: this.#key, authorization: 'Bearer ' + this.#key, 'accept-profile': ERP_SCHEMA, accept: 'application/json' },
        signal: ctl.signal,
      });
    } catch (e) {
      throw new Error('the ERP database did not answer: ' + this.#hide(String(e instanceof Error ? e.message : e)).slice(0, 200));
    } finally { clearTimeout(t); }
    const text = await res.text();
    if (!res.ok) throw new Error(`the ERP database answered ${res.status}: ` + this.#hide(text).slice(0, 200));
    let rows: unknown;
    try { rows = JSON.parse(text); } catch { throw new Error('the ERP database answer was not JSON'); }
    if (!Array.isArray(rows)) throw new Error('the ERP database answer was not a list');
    return rows as Record<string, unknown>[];
  }

  #hide(s: string): string { return s.split(this.#key).join('[hidden]'); }
}

/** The ERP connection from the settings — the ONLY place ERP_SUPABASE_URL / ERP_SUPABASE_KEY are read. null when not set. */
export function erpDocsFrom(cfg: { ERP_SUPABASE_URL?: string | undefined; ERP_SUPABASE_KEY?: string | undefined }, fetchFn?: ErpFetch): ErpDocs | null {
  if (!cfg.ERP_SUPABASE_URL || !cfg.ERP_SUPABASE_KEY) return null;
  return new ErpDocs(cfg.ERP_SUPABASE_URL, cfg.ERP_SUPABASE_KEY, fetchFn ? { fetch: fetchFn } : {});
}
