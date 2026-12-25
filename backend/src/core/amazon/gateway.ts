/* TAKING TURNS AT AMAZON'S SP-API, so that all pages and jobs together stay inside Amazon's limits (limits.ts).
 *
 *   SpApiLimiter   one bucket (token-bucket.ts) per brand + operation: Amazon counts per selling account, so Ridhi and CPC never
 *                  wait for each other. EVERY SP-API call passes it, in core/amazon/client.ts fetchRaw. The setting AMAZON_LIMITER:
 *                    off       as if it were not there
 *                    measure   nothing waits; it says how long the call WOULD have waited (the default)
 *                    on        the call waits its turn: a click (asked by route:…) before a background job (job:… or no name),
 *                              at most HOLD_MAX_MS (60 s): then it is sent anyway, and the log says so
 *                  take() never throws: if anything goes wrong here the call goes at once.
 *                  It knows this process only: Apps Script and a command run by hand use the same Amazon limits, unseen.
 *   SpApiGateway   the limiter (always on) with retries of its own: 429 and 500/502/503/504, up to `maxRetries` times, waiting
 *                  longer each time (1 s, 2 s, 4 s… plus a little jitter). NOT USED by the calls of today: they are sent through
 *                  client.ts, which has Code.gs's own retries (SpApi.gs spRetry_, limgSp_), and each of their tries takes its
 *                  turn there. Putting this one around fetchRaw would retry the retries and wait twice. */
import { HOLD_MAX_MS, TokenBucket } from './token-bucket.ts';
import { limitOf, type Limit } from './limits.ts';
import type { Brand, SpApiRequest, SpApiResponse, SpApiTransport } from './types.ts';

export { HOLD_MAX_MS };
export type LimiterMode = 'off' | 'measure' | 'on';

export interface LimiterOptions {
  mode: LimiterMode;
  limitOf?: (operation: string) => Limit;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: { warn(o: object, msg: string): void };
}

export class SpApiLimiter {
  private readonly buckets = new Map<string, TokenBucket>();
  private readonly o: LimiterOptions;
  constructor(o: LimiterOptions) { this.o = o; }

  private bucket(brand: Brand, operation: string): TokenBucket {
    /* the record's names say a little more: "listInventory (AWD)", "putListingsItem (mode=VALIDATION_PREVIEW)" — the same operation */
    const op = operation.replace(/ \(.*$/, ''), k = brand + ' ' + op;
    let b = this.buckets.get(k);
    if (!b) {
      const l = (this.o.limitOf ?? limitOf)(op);
      this.buckets.set(k, b = new TokenBucket(l.rate, l.burst, this.o.now, this.o.sleep));
    }
    return b;
  }

  /** Before a call is sent. The milliseconds it waited (on) or would have waited (measure); HOLD_MAX_MS or more = sent without
   *  a free place. undefined = off. Only `on` gives a promise: in the other two nothing waits, not even for a moment. */
  take(brand: Brand, operation: string, askedBy: string | null): number | undefined | Promise<number | undefined> {
    if (this.o.mode !== 'on' && this.o.mode !== 'measure') return undefined;
    try {
      const b = this.bucket(brand, operation), click = askedBy?.startsWith('route:') ?? false;
      if (this.o.mode === 'measure') return b.reserve(click);
      return b.turn(click).then(t => {
        if (t.forced) this.o.log?.warn({ brand, operation, askedBy, waitedMs: t.waitedMs }, 'Amazon limiter: waited the longest allowed; the call is sent anyway');
        return t.waitedMs;
      }).catch(() => undefined);
    } catch { return undefined; }
  }
}

const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);

export interface GatewayOptions {
  transport: SpApiTransport;
  maxRetries?: number;
  baseDelayMs?: number;
  limitOf?: (operation: string) => Limit;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

export class SpApiGateway {
  private readonly limiter: SpApiLimiter;
  private readonly o: Required<Omit<GatewayOptions, 'limitOf' | 'now'>>;

  constructor(opts: GatewayOptions) {
    const sleep = opts.sleep ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)));
    this.o = { transport: opts.transport, maxRetries: opts.maxRetries ?? 3, baseDelayMs: opts.baseDelayMs ?? 1000, sleep, random: opts.random ?? Math.random };
    this.limiter = new SpApiLimiter({ mode: 'on', sleep, ...(opts.limitOf ? { limitOf: opts.limitOf } : {}), ...(opts.now ? { now: opts.now } : {}) });
  }

  async call<T = unknown>(req: SpApiRequest): Promise<SpApiResponse<T>> {
    for (let attempt = 0; ; attempt++) {
      await this.limiter.take(req.brand, req.operation, null);
      const res = await this.o.transport.send(req);
      if (!RETRY_STATUS.has(res.status) || attempt >= this.o.maxRetries) return res as SpApiResponse<T>;
      const backoff = this.o.baseDelayMs * 2 ** attempt;
      await this.o.sleep(backoff + Math.floor(this.o.random() * backoff * 0.25));
    }
  }
}
