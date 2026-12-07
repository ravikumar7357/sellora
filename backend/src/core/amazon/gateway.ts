/* THE ONE WAY TO AMAZON'S SP-API. Every module calls gateway.call(); nothing calls a transport directly. It:
 *   - waits its turn per brand + operation (token bucket, limits.ts), so two screens can never together go over Amazon's limit;
 *   - retries what Amazon says to retry: 429 (too many requests) and 500/502/503/504, up to `maxRetries` times, waiting
 *     longer each time (1 s, 2 s, 4 s… plus a little jitter); a 4xx other than 429 is returned at once, never retried;
 *   - returns Amazon's answer as it is (status, headers, body) — turning it into Code.gs's answer shape is the module's job.
 * Code.gs's own retry loop is in SpApi.gs (spCall_ / limgSp_); this is the same idea in one place. */
import { TokenBucket } from './token-bucket.ts';
import { limitOf, type Limit } from './limits.ts';
import type { SpApiRequest, SpApiResponse, SpApiTransport } from './types.ts';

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
  private buckets = new Map<string, TokenBucket>();
  private readonly o: Required<Omit<GatewayOptions, 'transport'>> & { transport: SpApiTransport };

  constructor(opts: GatewayOptions) {
    this.o = {
      transport: opts.transport,
      maxRetries: opts.maxRetries ?? 3,
      baseDelayMs: opts.baseDelayMs ?? 1000,
      limitOf: opts.limitOf ?? limitOf,
      now: opts.now ?? Date.now,
      sleep: opts.sleep ?? (ms => new Promise(r => setTimeout(r, ms))),
      random: opts.random ?? Math.random,
    };
  }

  private bucket(req: SpApiRequest): TokenBucket {
    const k = req.brand + ' ' + req.operation;
    let b = this.buckets.get(k);
    if (!b) {
      const l = this.o.limitOf(req.operation);
      b = new TokenBucket(l.rate, l.burst, this.o.now);
      this.buckets.set(k, b);
    }
    return b;
  }

  async call<T = unknown>(req: SpApiRequest): Promise<SpApiResponse<T>> {
    for (let attempt = 0; ; attempt++) {
      const wait = this.bucket(req).reserve();
      if (wait > 0) await this.o.sleep(wait);
      const res = await this.o.transport.send(req);
      if (!RETRY_STATUS.has(res.status) || attempt >= this.o.maxRetries) return res as SpApiResponse<T>;
      const backoff = this.o.baseDelayMs * 2 ** attempt;
      await this.o.sleep(backoff + Math.floor(this.o.random() * backoff * 0.25));
    }
  }
}
