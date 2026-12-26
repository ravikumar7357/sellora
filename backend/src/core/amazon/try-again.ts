/* TRYING AGAIN — the one rule for every SP-API call that is tried again (client.ts: spRetry_ and limgSp_).
 *
 *   how often     at most 4 tries in all, the first one counted. Whoever calls spRetry_ / limgSp_ must not add its own tries.
 *   for what      429 (slow down), 5xx (Amazon's side), and no answer at all (the connection failed). Never another 4xx: the
 *                 same question would get the same answer.
 *   how long      about 2 s, 4 s, 8 s, each ± 20 % by chance, so calls refused together do not come back together.
 *                 Amazon's own word goes first:
 *                   Retry-After (seconds or a date)   that long, and up to 20 % more, never less. More than a minute: not tried
 *                                                     again — the answer goes back as it is, for the next run or click.
 *                   x-amzn-RateLimit-Limit on a 429   calls a second; the next place is free after 1 ÷ that. Waited for when it
 *                                                     is longer than our own wait, a minute at most.
 * The last answer goes back whatever it is, so each caller's answers and error texts are the ones it always gave. */
import type { HttpResponse } from '../gas/url-fetch.ts';

export const TRIES = 4;
export const WAITS_MS: readonly number[] = [2000, 4000, 8000];
export const SPREAD = 0.2;
export const ASKED_MAX_MS = 60_000;

export interface TryAgainDeps {
  sleep: (ms: number) => Promise<void>;
  /** 0 ≤ n < 1 (Math.random). */
  random: () => number;
  now: () => number;
}

/** The errors that mean "sent, and no answer came". A refused change, missing keys or a failed login are not among them. */
const lost = new WeakSet<object>();

/** Marks a failure of `sending` as "no answer came"; the error itself is not changed. */
export async function markLost<T>(sending: Promise<T>): Promise<T> {
  try { return await sending; } catch (e) {
    if (typeof e === 'object' && e !== null) lost.add(e);
    throw e;
  }
}

const header = (r: HttpResponse, name: string): string => {
  const h = Object.entries(r.getHeaders()).find(([k]) => k.toLowerCase() === name);
  return h ? String(h[1]).trim() : '';
};

/** Retry-After in ms: whole or part seconds, or a date. null = not given, or it says nothing (0, a date gone by, not readable). */
function retryAfterMs(r: HttpResponse, now: number): number | null {
  const v = header(r, 'retry-after');
  if (!v) return null;
  const ms = /^\d+(\.\d+)?$/.test(v) ? Number(v) * 1000 : Date.parse(v) - now;
  return ms > 0 ? ms : null;
}

/** How long to wait after try number `tryNo` (1, 2, 3). null = do not try again. `r` null = no answer came. */
export function waitAfter(tryNo: number, r: HttpResponse | null, d: Pick<TryAgainDeps, 'random' | 'now'>): number | null {
  const code = r ? r.getResponseCode() : 0;
  if (tryNo >= TRIES || (r && code !== 429 && code < 500)) return null;
  const by = d.random();
  const later = (ms: number) => Math.round(ms * (1 + SPREAD * by));
  const own = Math.round(WAITS_MS[tryNo - 1]! * (1 - SPREAD + 2 * SPREAD * by));
  if (!r) return own;
  const asked = retryAfterMs(r, d.now());
  if (asked !== null) return asked > ASKED_MAX_MS ? null : later(asked);
  const rate = code === 429 ? Number(header(r, 'x-amzn-ratelimit-limit')) : 0;
  return rate > 0 ? Math.max(own, later(Math.min(1000 / rate, ASKED_MAX_MS))) : own;
}

/** Asks, and asks again by the rule above. `ask` gets the number of the try (1 to 4). */
export async function tryAgain(ask: (tryNo: number) => Promise<HttpResponse>, d: TryAgainDeps): Promise<HttpResponse> {
  for (let tryNo = 1; ; tryNo++) {
    let r: HttpResponse | null = null, failed: unknown;
    try { r = await ask(tryNo); } catch (e) {
      if (typeof e !== 'object' || e === null || !lost.has(e)) throw e;
      failed = e;
    }
    const wait = waitAfter(tryNo, r, d);
    if (wait === null) {
      if (r) return r;
      throw failed;
    }
    await d.sleep(wait);
  }
}
