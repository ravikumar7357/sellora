/* THE SP-API CLIENT — the port of SpApi.gs (and ListingImages.gs limgSp_), per brand.
 *
 *   Code.gs setBrand_(b) set a global; here every call names its brand ('SP' = Ridhi, 'CPC'), with brandOf() doing
 *   setBrand_'s rule ("CPC" → CPC, anything else → SP).
 *
 *   marketplaceId_(brand)  <brand>_MARKETPLACE_ID, else ATVPDKIKX0DER
 *   spHost_(brand)         <brand>_REGION na | eu | fe → the SP-API host (na when not set)
 *   getToken_(brand)       LWA: the refresh token → an access token, kept 3000 s in the script cache, as SpApi.gs does.
 *                          Errors: "<SP|CPC> credentials missing in Script Properties." · "LWA token failed: <answer>"
 *   sp_(brand, path, method, payload)       the raw call: JSON in, JSON out; status ≥ 300 throws
 *                                           "SP-API <code> on <path> :: <answer>"
 *   spRetry_(…)            sp_, tried again when Amazon is busy or does not answer: 4 tries in all (try-again.ts, the one rule)
 *   limgSp_(…)             { code, body } — never throws on a status; tried again by the same rule
 *
 * EVERY CALL passes guardAmazonWrite first: a call that changes Amazon is refused unless AMAZON_WRITES = 1 (writes.ts).
 * EVERY CALL PASSES THE LIMITER (gateway.ts SpApiLimiter, the setting AMAZON_LIMITER = off | measure | on; not set = measure):
 * each try, per brand + operation. Only "on" makes a call wait, clicks before jobs, 60 seconds at most; it never fails a call.
 * EVERY CALL SENT IS NOTED in sellora.amazon_calls (calls.ts): when, brand, operation, who asked, Amazon's answer code, ms, its
 * limit, which try it was and how long it waited for its turn (or would have). Never a token, an address or what was sent. Noting never holds a call back or changes its
 * answer. A refused change and the login are not noted: they are not SP-API calls that were sent.
 * Tests give a fake fetch: no test ever reaches Amazon. */
import type { Config } from '../config/env.ts';
import { NotPortedError } from '../lib/errors.ts';
import { ScriptCache } from '../gas/script-cache.ts';
import { urlFetch, type FetchLike, type HttpResponse } from '../gas/url-fetch.ts';
import { AmazonCalls, whoAsked } from './calls.ts';
import { SpApiGateway, SpApiLimiter } from './gateway.ts';
import { spOperationOf } from './operations.ts';
import { markLost, tryAgain } from './try-again.ts';
import { guardAmazonWrite, type WriteGuardLog } from './writes.ts';
import { LWA_URL, SP_HOSTS, type Brand, type SpApiRequest, type SpApiResponse, type SpApiTransport } from './types.ts';

export const DEFAULT_MARKETPLACE = 'ATVPDKIKX0DER';

type SpConfig = Pick<Config, 'AMAZON_WRITES' | 'AMAZON_LIMITER' | 'SP_CLIENT_ID' | 'SP_CLIENT_SECRET' | 'SP_REFRESH_TOKEN' | 'CPC_CLIENT_ID' |
  'CPC_CLIENT_SECRET' | 'CPC_REFRESH_TOKEN' | 'SP_REGION' | 'CPC_REGION' | 'SP_MARKETPLACE_ID' | 'CPC_MARKETPLACE_ID'>;

export interface SpApiDeps {
  config: SpConfig;
  fetch?: FetchLike;
  cache?: ScriptCache;
  log?: WriteGuardLog;
  sleep?: (ms: number) => Promise<void>;
  /** 0 ≤ n < 1: the chance in the waits between tries. Not given = Math.random. */
  random?: () => number;
  /** Where each call is noted (services.amazonCalls). Not given = nothing is noted. */
  calls?: AmazonCalls;
}

const val = (cfg: SpConfig, brand: Brand, suffix: string) =>
  String((cfg as Record<string, string | undefined>)[brand + '_' + suffix] ?? '').trim();

export class SpApi {
  private readonly cfg: SpConfig;
  private readonly doFetch: FetchLike;
  private readonly cache: ScriptCache;
  private readonly log: WriteGuardLog | undefined;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly calls: AmazonCalls;
  private readonly limiter: SpApiLimiter;

  constructor(deps: SpApiDeps) {
    this.cfg = deps.config;
    this.doFetch = deps.fetch ?? fetch;
    this.cache = deps.cache ?? new ScriptCache();
    this.log = deps.log;
    this.sleep = deps.sleep ?? (ms => new Promise(r => setTimeout(r, ms)));
    this.random = deps.random ?? Math.random;
    this.calls = deps.calls ?? new AmazonCalls({ store: null });
    this.limiter = new SpApiLimiter({ mode: deps.config.AMAZON_LIMITER, ...(deps.log ? { log: deps.log } : {}) });
  }

  marketplaceId_(brand: Brand): string { return val(this.cfg, brand, 'MARKETPLACE_ID') || DEFAULT_MARKETPLACE; }

  spHost_(brand: Brand): string {
    const r = (val(this.cfg, brand, 'REGION') || 'na').toLowerCase();
    return r === 'eu' ? SP_HOSTS.eu : r === 'fe' ? SP_HOSTS.fe : SP_HOSTS.na;
  }

  async getToken_(brand: Brand): Promise<string> {
    const key = 'sp_token_' + brand, cached = this.cache.get(key);
    if (cached) return cached;
    const id = val(this.cfg, brand, 'CLIENT_ID'), secret = val(this.cfg, brand, 'CLIENT_SECRET'), refresh = val(this.cfg, brand, 'REFRESH_TOKEN');
    if (!id || !secret || !refresh) throw new Error(brand + ' credentials missing in Script Properties.');
    const resp = await urlFetch(LWA_URL, {
      method: 'post', muteHttpExceptions: true,
      payload: { grant_type: 'refresh_token', refresh_token: refresh, client_id: id, client_secret: secret },
    }, this.doFetch);
    let body: { access_token?: string } = {};
    try { body = JSON.parse(resp.getContentText() || '{}'); } catch { body = {}; }
    if (resp.getResponseCode() !== 200 || !body.access_token) throw new Error('LWA token failed: ' + resp.getContentText());
    this.cache.put(key, body.access_token, 3000);
    return body.access_token;
  }

  /** One request, after the write guard. Answers Apps Script's HTTPResponse. `tryNo` is only for the note: 1 = the first try. */
  async fetchRaw(brand: Brand, path: string, method = 'get', payload?: unknown, tryNo = 1): Promise<HttpResponse> {
    guardAmazonWrite('SP-API', this.cfg.AMAZON_WRITES === '1', method, path, this.log);
    const token = await this.getToken_(brand);
    const operation = spOperationOf(method, path), turn = this.limiter.take(brand, operation, whoAsked());
    const waitMs = turn instanceof Promise ? await turn : turn;
    return markLost(this.calls.watch({ api: 'SP-API', brand, method, path, payload, operation, tryNo, ...(waitMs === undefined ? {} : { waitMs }) }, () => urlFetch(this.spHost_(brand) + path, {
      method, muteHttpExceptions: true, headers: { 'x-amz-access-token': token }, contentType: 'application/json',
      ...(payload ? { payload: JSON.stringify(payload) } : {}),
    }, this.doFetch)));
  }

  /** fetchRaw, tried again by the one rule (try-again.ts); each try is noted with its number. */
  private fetchAgain(brand: Brand, path: string, method: string, payload: unknown): Promise<HttpResponse> {
    return tryAgain(tryNo => this.fetchRaw(brand, path, method, payload, tryNo), { sleep: this.sleep, random: this.random, now: Date.now });
  }

  /** SpApi.gs sp_. */
  async sp_<T = unknown>(brand: Brand, path: string, method = 'get', payload?: unknown): Promise<T> {
    return this.jsonOf<T>(await this.fetchRaw(brand, path, method, payload), path);
  }

  private jsonOf<T>(resp: HttpResponse, path: string): T {
    const text = resp.getContentText();
    if (resp.getResponseCode() >= 300) throw new Error('SP-API ' + resp.getResponseCode() + ' on ' + path + ' :: ' + text);
    return (text ? JSON.parse(text) : {}) as T;
  }

  /** SpApi.gs spRetry_: sp_ with the tries. */
  async spRetry_<T = unknown>(brand: Brand, path: string, method = 'get', payload?: unknown): Promise<T> {
    return this.jsonOf<T>(await this.fetchAgain(brand, path, method, payload), path);
  }

  /** ListingImages.gs limgSp_: { code, body }; body is the JSON, or { raw: first 500 characters } when it is not JSON. */
  async limgSp_<T = Record<string, unknown>>(brand: Brand, path: string, method = 'get', payload?: unknown): Promise<{ code: number; body: T }> {
    const resp = await this.fetchAgain(brand, path, method, payload);
    const text = resp.getContentText();
    let body: unknown = {};
    try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text.slice(0, 500) }; }
    return { code: resp.getResponseCode(), body: body as T };
  }
}

/** A transport for SpApiGateway (gateway.ts), on the real client: same login, same write guard. Not used today (see there). */
export class HttpSpApiTransport implements SpApiTransport {
  private readonly api: SpApi;
  constructor(api: SpApi) { this.api = api; }
  async send(req: SpApiRequest): Promise<SpApiResponse> {
    const r = await this.api.fetchRaw(req.brand, req.path, req.method, req.body);
    const text = r.getContentText();
    let body: unknown = {};
    try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text.slice(0, 500) }; }
    return { status: r.getResponseCode(), headers: r.getHeaders(), body };
  }
}

/* ---- stubs, for tests that must prove nothing reaches Amazon ---- */

/** Amazon login, as an interface (the gateway's callers can swap it). */
export interface LwaTokens {
  accessToken(brand: Brand): Promise<string>;
}

export class StubLwaTokens implements LwaTokens {
  async accessToken(brand: Brand): Promise<string> {
    throw new NotPortedError(`Amazon login for ${brand} is not available in this test`);
  }
}

export class StubSpApiTransport implements SpApiTransport {
  async send(req: SpApiRequest): Promise<SpApiResponse> {
    throw new NotPortedError(`SP-API ${req.operation} is a stub here — no request was sent to Amazon`);
  }
}

/** The rate-limited gateway. Without a transport it sits on the stub (tests). */
export function createSpApiGateway(transport: SpApiTransport = new StubSpApiTransport()): SpApiGateway {
  return new SpApiGateway({ transport });
}
