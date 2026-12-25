/* EVERY AMAZON CALL IS WRITTEN DOWN — sellora.amazon_calls (migration 0022, 24 Dec 2026, Vishesh), kept 30 days: when, which
 * API, whose account, which operation, Amazon's answer, how long it took, and which job or page asked.
 *
 *   calls.watch(call, send)   sends one call with `send()` and gives its answer back untouched (or lets its error through),
 *                             then notes it. Used by core/ads/login.ts adsCall_; an SP-API call is recorded the same way:
 *                               calls.watch({ api: 'SP-API', brand, method, path, payload }, () => urlFetch(…))
 *                             (core/amazon/client.ts fetchRaw: it also gives the operation's name and which try this is)
 *   askedBy(who, run)         everything `run` calls is noted as asked by `who`: the job runner says job:<name>, the door
 *                             route:<name>
 *   isSlowDown(status)        Amazon's "slow down": 429, and only 429, on both APIs. (425 from Ads = this very report was
 *                             asked for already; 5xx = trouble at Amazon; no answer = the network.)
 *   calls.close()             before the process ends: saves what is waiting, for 3 seconds at most
 *
 * NOTING NEVER GETS IN THE WAY: a note is a line in memory. Saving happens afterwards, on its own: a few seconds later, many
 * rows at once, never two saves at a time. Nobody waits for it and it never throws. When the database does not take the rows
 * (not reachable, or the table is not made yet) they wait here, at most WAITING_MAX (then the oldest go), it asks again a
 * minute later (10 minutes when the table is missing), and the log says so ONCE, and once more when it works again.
 * Rows older than KEEP_DAYS are deleted after a save, once a day.
 *
 * NEVER WRITTEN DOWN: a key, a token, a web address, a query, what was sent or what came back. The operation is Amazon's name
 * for the call (writes.ts); a call not named there is its method and path, every part that is not a plain word as {id}.
 * NOT COUNTED: the logins (another server, no limit of the API) and the download of a finished report (a plain file). A
 * write refused by AMAZON_WRITES never reaches here: it was not sent. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { AmazonCallsError, type AmazonApi, type AmazonCallRow, type AmazonCallsStore } from '../db/amazon-calls.ts';
import type { HttpResponse } from '../gas/url-fetch.ts';
import { knownAdsRead, knownRead } from './writes.ts';
import type { Brand } from './types.ts';

export const KEEP_DAYS = 30;
/** How long after a call its row is saved (with the others made meanwhile), and how many rows go in one save. */
export const SAVE_AFTER_MS = 3000;
export const SAVE_AT_ONCE = 500;
export const WAITING_MAX = 2000;
export const TRY_AGAIN_MS = 60_000;
export const TRY_AGAIN_MISSING_MS = 10 * 60_000;
const DAY_MS = 86_400_000;

export const isSlowDown = (status: number | null | undefined): boolean => status === 429;

export interface AmazonCall { api: AmazonApi; brand: Brand; method: string; path: string; payload?: unknown;
  /** SP-API: Amazon's name for the call (core/amazon/operations.ts); not given = operationOf below. */
  operation?: string;
  /** SP-API: 1 = the first time this call is sent, 2 = asked again after "slow down" … Not given = not in the row. */
  tryNo?: number;
  /** SP-API: how long the limiter made it wait before it was sent, or would have (gateway.ts). Not given = not in the row. */
  waitMs?: number }

/* ---- who asked ---- */

const asking = new AsyncLocalStorage<string>();
export const askedBy = <T>(who: string, run: () => T): T => asking.run(who, run);
export const whoAsked = (): string | null => asking.getStore() ?? null;

/* ---- what a row says about a call ---- */

/** The parts of a path that are the same for every call: a plain word (listings, productAds) or a version (v2, 2021-08-01). */
const FIXED = /^(?:[a-z][A-Za-z]{1,40}|v\d{1,2}|\d{4}-\d{2}-\d{2})$/;

export function operationOf(api: AmazonApi, method: string, path: string): string {
  const known = api === 'Ads API' ? knownAdsRead(method, path) : knownRead(method, path);
  if (known) return known;
  return (method.toUpperCase() + ' ' + path.split(/[?#]/)[0]!.split('/').map(p => (!p || FIXED.test(p) ? p : '{id}')).join('/')).slice(0, 200);
}

/** Which report is asked for: Ads' configuration.reportTypeId, SP-API's reportType. */
export function reportTypeOf(payload: unknown): string | null {
  const p = payload as { reportType?: unknown; configuration?: { reportTypeId?: unknown } } | null | undefined;
  const t = p?.configuration?.reportTypeId ?? p?.reportType;
  return typeof t === 'string' && /^\w{1,100}$/.test(t) ? t : null;
}

function rateLimitOf(r: HttpResponse | undefined): number | null {
  const h = r ? Object.entries(r.getHeaders()).find(([k]) => k.toLowerCase() === 'x-amzn-ratelimit-limit') : undefined;
  const n = h ? Number(h[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/* ---- the recorder ---- */

export interface AmazonCallsDeps {
  /** null = no database settings: calls are sent and nothing is noted. */
  store: AmazonCallsStore | null;
  log?: { info(o: object, msg: string): void; warn(o: object, msg: string): void };
  now?: () => number;
}

export class AmazonCalls {
  private readonly d: AmazonCallsDeps;
  private readonly now: () => number;
  private waiting: AmazonCallRow[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private saving: Promise<void> | null = null;
  private down = false;
  private lost = 0;
  private trimmedAt = 0;
  constructor(d: AmazonCallsDeps) {
    this.d = d;
    this.now = d.now ?? Date.now;
  }

  async watch(call: AmazonCall, send: () => Promise<HttpResponse>): Promise<HttpResponse> {
    const at = this.now();
    let r: HttpResponse | undefined;
    try { return (r = await send()); } finally { this.note(call, at, r); }
  }

  private note(c: AmazonCall, at: number, r: HttpResponse | undefined): void {
    if (!this.d.store) return;
    try {
      this.waiting.push({
        id: randomUUID(), at: new Date(at).toISOString(), api: c.api, brand: c.brand, operation: c.operation ?? operationOf(c.api, c.method, c.path),
        report_type: reportTypeOf(c.payload), status: r ? r.getResponseCode() : null, ms: Math.max(0, Math.round(this.now() - at)),
        rate_limit: rateLimitOf(r), asked_by: asking.getStore()?.slice(0, 100) ?? null,
        ...(c.tryNo ? { try_no: c.tryNo } : {}), ...(c.waitMs === undefined ? {} : { wait_ms: c.waitMs }),
      });
      this.dropOldest();
      if (!this.saving) this.saveIn(SAVE_AFTER_MS);
    } catch (e) {
      this.d.log?.warn({ error: String(e).slice(0, 200) }, 'amazon_calls: a call could not be noted (the call itself is not touched)');
    }
  }

  private dropOldest(): void {
    const over = this.waiting.length - WAITING_MAX;
    if (over > 0) { this.waiting.splice(0, over); this.lost += over; }
  }

  /** One timer at a time (a longer wait already set stays), and it never keeps a finished process running. */
  private saveIn(ms: number): void {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; void this.save(); }, ms);
    this.timer.unref();
  }

  /** Saves everything that is waiting. Never throws; one save at a time. */
  private save(): Promise<void> {
    this.saving ??= this.saveAll().finally(() => {
      this.saving = null;
      if (this.waiting.length) this.saveIn(SAVE_AFTER_MS);   // noted while the last rows were being saved
    });
    return this.saving;
  }

  private async saveAll(): Promise<void> {
    const store = this.d.store!;
    while (this.waiting.length) {
      const rows = this.waiting.splice(0, SAVE_AT_ONCE);
      try {
        await store.add(rows);
      } catch (e) {
        const err = e instanceof AmazonCallsError ? e : null, error = String(e instanceof Error ? e.message : e).slice(0, 300);
        if (err?.refused) {   // these rows will never go in: leave them out, go on with the rest
          this.d.log?.warn({ rows: rows.length, error }, 'amazon_calls: the database refused these rows; they are left out');
          continue;
        }
        this.waiting.unshift(...rows);
        this.dropOldest();
        if (!this.down) {
          this.d.log?.warn({ error }, err?.missing ? 'amazon_calls: the table is not made yet (supabase/migrations/0022_amazon_calls.sql): Amazon calls go on, unrecorded'
            : 'amazon_calls: could not save; Amazon calls go on, and it is tried again every minute');
        }
        this.down = true;
        this.saveIn(err?.missing ? TRY_AGAIN_MISSING_MS : TRY_AGAIN_MS);
        return;
      }
      if (this.down) this.d.log?.info({ lost: this.lost }, 'amazon_calls: calls are recorded again');
      this.down = false;
      this.lost = 0;
    }
    await this.trim(store);
  }

  private async trim(store: AmazonCallsStore): Promise<void> {
    if (this.now() - this.trimmedAt < DAY_MS) return;
    this.trimmedAt = this.now();
    try { await store.trim(new Date(this.now() - KEEP_DAYS * DAY_MS)); } catch (e) {
      this.d.log?.warn({ error: String(e instanceof Error ? e.message : e).slice(0, 300) }, 'amazon_calls: the old rows could not be deleted; tried again in a day');
    }
  }

  async close(maxMs = 3000): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (!this.waiting.length && !this.saving) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([this.save(), new Promise<void>(r => { t = setTimeout(r, maxMs); })]);
    clearTimeout(t);
  }
}
