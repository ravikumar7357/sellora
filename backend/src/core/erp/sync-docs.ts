/* THE ERP CONNECTION — READ-ONLY, through the ERP team's endpoint ERP_SYNC (docs/erp-sync-endpoint-2026-12-10.md).
 * The FabriCrush Inventory app's documents (orders, catalog, stock) are read with two GET calls and nothing else:
 *
 *   GET <ERP_SYNC_URL>/docs?ids=idx/ord_SP,ord/SP_2026-12_0[&since=…]     the documents themselves
 *   GET <ERP_SYNC_URL>/list?set=ord|cat|inv&brand=SP|CPC                 what exists in one set, with update times, no payload
 *
 * THIS FILE IS THE ONLY WAY TO THE ERP, AND IT CAN ONLY READ:
 *   - ErpSync has TWO methods, docs() and list(); every request is a GET to one of those two addresses under ERP_SYNC_URL
 *     (https, ending in /erp-sync); a redirect is never followed;
 *   - the token ERP_SYNC_TOKEN goes ONLY in the Authorization header: never in an address, a log line, an error or a
 *     job_runs row (every error text has it replaced by [hidden] before it is thrown);
 *   - test/erp-readonly.test.ts fails if any code path sends anything else, if this file grows a write word, or if any
 *     other file reads the two settings.
 *
 * THE ANSWER IS CHECKED, NEVER TRUSTED HALF WAY (the spec: "every id you send comes back in exactly one of docs, missing,
 * unchanged or notDone; if it does not, treat the answer as broken"):
 *   docs        `json` arrives as TEXT and is parsed here ('' = no json → null, as InvSync.gs invGet_)
 *   missing     asked for, does not exist — NOT an error, handed to the caller
 *   unchanged   left out because of `since` — handed to the caller with its update time
 *   notDone     the answer was full: asked again for exactly those, until none is left (each round must settle one)
 *   anything else (an id in two lists, in none, one never asked for, json that is not text or not JSON) → kind 'broken'.
 *
 * WHAT CAN GO WRONG, by `kind` (ErpSyncError):
 *   settings  ERP_SYNC_URL / ERP_SYNC_TOKEN not set or not usable            (the copy is left out before this is reached)
 *   token     401 / 403: the token is refused — names ERP_SYNC_TOKEN         (the whole run stops: nothing else would work)
 *   busy      429 again after waiting: Retry-After is waited (core's sleep, at most 120 s), 3 tries a request, 6 waits a run
 *   down      no answer, a time-out (75 s; their front door waits 60), or any other status
 *   refused   200 with ok:false: their sentence is in the message
 *   broken    see above
 * For the caller every one of these means: that part fails and Sellora keeps its old copy.
 *
 * SPEED (their limits: 2 requests at once, 60 a minute): ONE request at a time (a queue in here) and at least 1.2 s from
 * one request to the next, so never more than 50 a minute. At most 10 ids a call (their rule of thumb; never over 50).
 * A quiet hour is 8 requests; a first full load is a few hundred at most, a few minutes — inside the job's 50-minute lease.
 * `ship` documents are not used by Sellora: they cannot be asked for here. */
import { erpSyncBase } from '../config/env.ts';

export type ErpBrand = 'SP' | 'CPC';
export type ErpSet = 'ord' | 'cat' | 'inv';
export const ERP_SETS: readonly ErpSet[] = ['ord', 'cat', 'inv'];
export const IDS_PER_CALL = 10;
export const MIN_GAP_MS = 1200;
export const TRIES_WHEN_BUSY = 3;
export const WAITS_PER_RUN = 6;
const RETRY_AFTER_DEFAULT_S = 60, RETRY_AFTER_MAX_S = 120, TIMEOUT_MS = 75_000;
/** The spec's id rule, without `ship` (not used). */
const ID_RE = /^(idx|ord|cat|catedit|inv)\/[A-Za-z0-9_.-]{1,120}$/;

export type ErpSyncProblem = 'settings' | 'token' | 'busy' | 'down' | 'refused' | 'broken';
export class ErpSyncError extends Error {
  readonly kind: ErpSyncProblem;
  constructor(kind: ErpSyncProblem, message: string) { super(message); this.name = 'ErpSyncError'; this.kind = kind; }
}

export interface SyncDoc {
  /** '<coll>/<id>', e.g. 'ord/SP_2026-12_0'. */
  path: string;
  /** The document's json, parsed — null when it holds none. */
  json: unknown;
  /** The store's update time for this version (ISO), as the endpoint gave it. */
  updateTime: string | null;
  /** The app's own save stamp (ms). */
  at: number | null;
  bytes: number;
}
export interface DocsAnswer {
  docs: Map<string, SyncDoc>;
  missing: Set<string>;
  /** path → its update time (left out because of `since`). */
  unchanged: Map<string, string | null>;
}
export interface ListAnswer {
  /** The set's index document (idx/<set>_<brand>) — null when the set does not exist. */
  index: { id: string; updateTime: string | null } | null;
  /** Every chunk document of the set: id without the collection, e.g. 'SP_2026-12_0'. */
  docs: { id: string; bytes: number; updateTime: string | null }[];
}

export type ErpFetch = (url: string, init: { method: 'GET'; headers: Record<string, string>; redirect: 'error'; signal?: AbortSignal }) => Promise<Response>;
export interface ErpSyncOptions {
  fetch?: ErpFetch;
  /** core's sleep (Services.sleep). Tests pass one that does not wait. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  timeoutMs?: number;
}

const SETTINGS = 'the ERP copy needs ERP_SYNC_URL (https, ending in /erp-sync) and ERP_SYNC_TOKEN';
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const textOrNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** Retry-After (seconds, or a date) → how long to wait: 60 s when it says nothing, never under 1 s or over 120 s. */
export function retryAfterMs(header: string | null, now: number): number {
  const h = String(header ?? '').trim();
  let s = RETRY_AFTER_DEFAULT_S;
  if (/^\d+(\.\d+)?$/.test(h)) s = Number(h);
  else if (h && !Number.isNaN(Date.parse(h))) s = (Date.parse(h) - now) / 1000;
  return Math.round(Math.min(RETRY_AFTER_MAX_S, Math.max(1, s)) * 1000);
}

export class ErpSync {
  readonly #base: string;
  readonly #token: string;
  readonly #fetch: ErpFetch;
  readonly #sleep: (ms: number) => Promise<void>;
  readonly #now: () => number;
  readonly #timeoutMs: number;
  #tail: Promise<unknown> = Promise.resolve();
  #lastSent = 0;
  #waits = 0;
  #sent = 0;

  constructor(url: string | undefined, token: string | undefined, opts: ErpSyncOptions = {}) {
    const base = erpSyncBase(url);
    if (!base || !token || !/^[\x21-\x7e]{1,4096}$/.test(token)) throw new ErpSyncError('settings', SETTINGS);
    this.#base = base;
    this.#token = token;
    this.#fetch = opts.fetch ?? ((u, i) => fetch(u, i));
    this.#sleep = opts.sleep ?? (ms => new Promise<void>(r => setTimeout(r, Math.max(0, ms))));
    this.#now = opts.now ?? Date.now;
    this.#timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  }

  /** How many requests this connection has sent (for the run's details). */
  get sent(): number { return this.#sent; }

  /** The documents asked for ('<coll>/<id>'), each in exactly one of docs / missing / unchanged. With `since` (an ISO time
   *  or ms), a document not newer than that comes back in `unchanged` with no body. */
  async docs(ids: string[], o: { since?: string } = {}): Promise<DocsAnswer> {
    const want = [...new Set(ids)];
    for (const id of want) if (typeof id !== 'string' || !ID_RE.test(id)) throw new ErpSyncError('refused', 'not an ERP document Sellora reads: ' + String(id).slice(0, 80));
    const out: DocsAnswer = { docs: new Map(), missing: new Set(), unchanged: new Map() };
    const since = o.since ? '&since=' + encodeURIComponent(o.since) : '';
    for (let i = 0; i < want.length; i += IDS_PER_CALL) {
      let ask = want.slice(i, i + IDS_PER_CALL);
      while (ask.length) {
        const what = 'docs ' + ask[0] + (ask.length > 1 ? ' and ' + (ask.length - 1) + ' more' : '');
        ask = this.#settle(ask, await this.#get('docs', 'ids=' + ask.join(',') + since, what), out, what);
      }
    }
    return out;
  }

  /** What exists in one set of one brand: the index and every chunk, with update times and sizes, no payload. */
  async list(set: ErpSet, brand: ErpBrand): Promise<ListAnswer> {
    if (!ERP_SETS.includes(set)) throw new ErpSyncError('refused', 'not a set Sellora reads: ' + String(set).slice(0, 20));
    if (brand !== 'SP' && brand !== 'CPC') throw new ErpSyncError('refused', 'not a brand: ' + String(brand).slice(0, 20));
    const what = `list ${set} ${brand}`;
    const body = await this.#get('list', `set=${set}&brand=${brand}`, what);
    const broken = (why: string) => this.#broken(what, why);
    if (body.set !== set || body.brand !== brand) throw broken('it answers for another set or brand');
    let index: ListAnswer['index'] = null;
    if (body.index != null) {
      if (!isObj(body.index) || body.index.id !== `${set}_${brand}`) throw broken('its index is not ' + `${set}_${brand}`);
      index = { id: `${set}_${brand}`, updateTime: textOrNull(body.index.updateTime) };
    }
    if (body.docs != null && !Array.isArray(body.docs)) throw broken('"docs" is not a list');
    const chunk = set === 'ord' ? new RegExp(`^${brand}_\\d{4}-\\d{2}_\\d+$`) : new RegExp(`^${brand}_\\d+$`);
    const seen = new Set<string>(), docs: ListAnswer['docs'] = [];
    for (const d of (body.docs ?? []) as unknown[]) {
      if (!isObj(d) || typeof d.id !== 'string' || !chunk.test(d.id)) throw broken('it names ' + String(isObj(d) ? d.id : d).slice(0, 60) + ', which is not a chunk of this set');
      if (seen.has(d.id)) throw broken(d.id + ' is listed twice');
      seen.add(d.id);
      docs.push({ id: d.id, bytes: Number(d.bytes) || 0, updateTime: textOrNull(d.updateTime) });
    }
    return { index, docs };
  }

  /** One /docs answer → what is settled goes into `out`; the ids still to ask (notDone) are returned. */
  #settle(asked: string[], answer: Record<string, unknown>, out: DocsAnswer, what: string): string[] {
    const broken = (why: string) => this.#broken(what, why);
    const want = new Set(asked), where = new Map<string, string>();
    const list = (k: string): unknown[] => {
      const v = answer[k];
      if (v == null) return [];
      if (!Array.isArray(v)) throw broken(`"${k}" is not a list`);
      return v;
    };
    const place = (path: unknown, k: string): string => {
      if (typeof path !== 'string' || !want.has(path)) throw broken(`"${k}" names ${String(path).slice(0, 80)}, which was not asked for`);
      if (where.has(path)) throw broken(`${path} is in both "${where.get(path)}" and "${k}"`);
      where.set(path, k);
      return path;
    };
    const pathOf = (d: unknown, k: string): string => {
      if (!isObj(d) || typeof d.coll !== 'string' || typeof d.id !== 'string') throw broken(`an entry of "${k}" has no coll / id`);
      return place(d.coll + '/' + d.id, k);
    };
    for (const d of list('docs')) {
      const path = pathOf(d, 'docs'), o = d as Record<string, unknown>;
      if (typeof o.json !== 'string') throw broken(`${path}: "json" is not text`);
      let json: unknown = null;
      if (o.json) { try { json = JSON.parse(o.json); } catch { throw broken(`${path}: "json" is not JSON`); } }
      const at = Number(o.at);
      out.docs.set(path, { path, json, updateTime: textOrNull(o.updateTime), at: Number.isFinite(at) && at > 0 ? at : null, bytes: Number(o.bytes) || o.json.length });
    }
    for (const p of list('missing')) out.missing.add(place(p, 'missing'));
    for (const d of list('unchanged')) out.unchanged.set(pathOf(d, 'unchanged'), textOrNull((d as Record<string, unknown>).updateTime));
    const notDone = new Set(list('notDone').map(p => place(p, 'notDone')));
    for (const id of asked) if (!where.has(id)) throw broken(`${id} came back in none of docs / missing / unchanged / notDone`);
    if (notDone.size === asked.length) throw broken('nothing was answered: every id came back notDone');
    return asked.filter(id => notDone.has(id));
  }

  #broken(what: string, why: string): ErpSyncError {
    return new ErpSyncError('broken', this.#hide(`the ERP endpoint's answer is broken (${what}): ${why} — tell the ERP team`).slice(0, 400));
  }

  /** The one request this connection can make: GET <base>/docs?… or <base>/list?… — one at a time, in the order asked. */
  #get(path: 'docs' | 'list', query: string, what: string): Promise<Record<string, unknown>> {
    const url = `${this.#base}/${path}?${query}`;
    const run = () => this.#send(url, what);
    const p = this.#tail.then(run, run);
    this.#tail = p.catch(() => undefined);
    return p;
  }

  async #send(url: string, what: string): Promise<Record<string, unknown>> {
    if (!url.startsWith(this.#base + '/docs?') && !url.startsWith(this.#base + '/list?')) throw new ErpSyncError('refused', 'the ERP connection only reads /docs and /list');
    for (let tries = 1; ; tries++) {
      const gap = this.#lastSent + MIN_GAP_MS - this.#now();
      if (this.#lastSent && gap > 0) await this.#sleep(gap);
      this.#lastSent = this.#now();
      this.#sent++;
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), this.#timeoutMs);
      let res: Response, text: string;
      try {
        res = await this.#fetch(url, {
          method: 'GET',
          headers: { authorization: 'Bearer ' + this.#token, accept: 'application/json', 'accept-encoding': 'gzip' },
          redirect: 'error',
          signal: ctl.signal,
        });
        text = await res.text();
      } catch (e) {
        throw new ErpSyncError('down', `the ERP endpoint did not answer (${what}): ` + this.#hide(String(e instanceof Error ? e.message : e)).slice(0, 200));
      } finally { clearTimeout(t); }
      if (res.status === 429) {
        if (tries >= TRIES_WHEN_BUSY || this.#waits >= WAITS_PER_RUN) throw new ErpSyncError('busy', `the ERP endpoint says slow down (429) and still did after waiting (${what})`);
        this.#waits++;
        await this.#sleep(retryAfterMs(res.headers.get('retry-after'), this.#now()));
        continue;
      }
      if (res.status === 401 || res.status === 403) {
        throw new ErpSyncError('token', `the ERP endpoint refused the token (${res.status}): check ERP_SYNC_TOKEN — TEST and LIVE each have their own, and ERP_SYNC_URL must be the address it belongs to`);
      }
      if (res.status !== 200) {
        throw new ErpSyncError('down', `the ERP endpoint answered ${res.status} (${what})` + (res.status === 404 ? ' — is ERP_SYNC_URL the base ending in /erp-sync?' : '')
          + ': ' + this.#hide(text).replace(/\s+/g, ' ').slice(0, 160));
      }
      let answer: unknown;
      try { answer = JSON.parse(text); } catch { throw this.#broken(what, 'it is not JSON'); }
      if (!isObj(answer)) throw this.#broken(what, 'it is not an object');
      if (answer.ok !== true) throw new ErpSyncError('refused', `the ERP endpoint said no (${what}): ` + this.#hide(String(answer.error ?? 'ok is not true')).replace(/\s+/g, ' ').slice(0, 200));
      return answer;
    }
  }

  #hide(s: string): string { return s.split(this.#token).join('[hidden]'); }
}

/** The ERP connection from the settings — the ONLY place ERP_SYNC_URL / ERP_SYNC_TOKEN are read (besides the settings
 *  list, core/config/env.ts). null when they are not set or not usable: the copy is then left out, with the names. */
export function erpSyncFrom(cfg: { ERP_SYNC_URL?: string | undefined; ERP_SYNC_TOKEN?: string | undefined }, opts: ErpSyncOptions = {}): ErpSync | null {
  try { return new ErpSync(cfg.ERP_SYNC_URL, cfg.ERP_SYNC_TOKEN, opts); } catch { return null; }
}
