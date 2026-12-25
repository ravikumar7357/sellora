/* A token bucket with a waiting line: `burst` requests may go at once, then one more every 1/rate seconds. Who waits stands in
 * one of two lines: people's clicks, and everything else (the background jobs). A free place goes to the first click, then to
 * the first job. NOBODY WAITS LONGER THAN HOLD_MAX_MS: then the call goes anyway, without a free place ("forced").
 *
 *   reserve(click)   nothing waits: says how long this call WOULD wait, and puts it in the line on paper, so the next answer
 *                    counts it too. (Right for calls that come by themselves. A job that sends one call after the other would
 *                    be slowed down by its own waits, so for it the sum of these answers is too high.)
 *   turn(click)      really waits: the milliseconds waited, and whether it was forced
 * One bucket is used in one of the two ways, never both. It never throws and never forgets a waiting call. */
export const HOLD_MAX_MS = 60_000;

export interface Turn { waitedMs: number; forced: boolean }
interface Waiting { at: number; go?: (forced: boolean) => void }

/** Sums of fractions: 0.9999999 of a token is a token. */
const ONE = 1 - 1e-6;

export class TokenBucket {
  private tokens: number;
  private last: number;
  private clicks: Waiting[] = [];
  private others: Waiting[] = [];
  private running = false;
  readonly rate: number;
  readonly burst: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  constructor(rate: number, burst: number, now: () => number = Date.now, sleep: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms))) {
    this.rate = rate;
    this.burst = burst;
    this.now = now;
    this.sleep = sleep;
    if (!(rate > 0) || !(burst >= 1)) throw new Error('a bucket needs rate > 0 and burst ≥ 1');
    this.tokens = burst;
    this.last = now();
  }

  private get waiting(): number { return this.clicks.length + this.others.length; }

  /** Up to now: the new places go to who waits (clicks first), then who has waited HOLD_MAX_MS goes anyway. */
  private advance(): number {
    const t = this.now();
    if (t < this.last) for (const x of [...this.clicks, ...this.others]) x.at += t - this.last;   // the computer's clock was set back
    this.tokens += (Math.max(0, t - this.last) / 1000) * this.rate;
    this.last = t;
    while (this.waiting && this.tokens >= ONE) {
      this.tokens = Math.max(0, this.tokens - 1);
      (this.clicks.shift() ?? this.others.shift())!.go?.(false);
    }
    for (const line of [this.clicks, this.others]) while (line.length && t - line[0]!.at >= HOLD_MAX_MS) line.shift()!.go?.(true);
    if (!this.waiting) this.tokens = Math.min(this.burst, this.tokens);
    return t;
  }

  /** True = a place was free and is taken. */
  private free(): boolean {
    if (this.waiting || this.tokens < ONE) return false;
    this.tokens = Math.max(0, this.tokens - 1);
    return true;
  }

  /** Milliseconds this call would wait (HOLD_MAX_MS = it would be sent anyway). 0 = it goes now. Nothing waits. */
  reserve(click = false): number {
    const t = this.advance();
    if (this.free()) return 0;
    const ahead = click ? this.clicks.length : this.waiting;
    (click ? this.clicks : this.others).push({ at: t });
    return Math.min(HOLD_MAX_MS, Math.ceil(((ahead + 1 - this.tokens) / this.rate) * 1000 - 1e-6));
  }

  /** Waits for this call's turn. */
  async turn(click = false): Promise<Turn> {
    const t = this.advance();
    if (this.free()) return { waitedMs: 0, forced: false };
    const forced = await new Promise<boolean>(go => {
      (click ? this.clicks : this.others).push({ at: t, go });
      if (!this.running) void this.run();
    });
    const waitedMs = Math.max(0, Math.round(this.now() - t));
    return { waitedMs: forced ? Math.max(HOLD_MAX_MS, waitedMs) : Math.min(HOLD_MAX_MS - 1, waitedMs), forced };
  }

  /** While somebody waits: sleeps until the next place is free (or the longest wait is over), hands it out, and again. */
  private async run(): Promise<void> {
    this.running = true;
    try {
      while (this.waiting) {
        const oldest = Math.min(...[this.clicks[0], this.others[0]].filter(x => !!x).map(x => x.at));
        const place = Math.ceil(((1 - this.tokens) / this.rate) * 1000 - 1e-6);
        await this.sleep(Math.max(1, Math.min(place, oldest + HOLD_MAX_MS - this.last)));
        this.advance();
      }
    } catch {
      for (const x of [...this.clicks.splice(0), ...this.others.splice(0)]) x.go?.(true);   // never left waiting
    } finally { this.running = false; }
  }
}
