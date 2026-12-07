/* A token bucket: `burst` requests may go at once, then one more every 1/rate seconds. reserve() never blocks; it says
 * how long the caller must wait for its turn (and books that turn), so callers queue fairly in the order they asked. */
export class TokenBucket {
  private tokens: number;
  private last: number;
  readonly rate: number;
  readonly burst: number;
  private readonly now: () => number;
  constructor(rate: number, burst: number, now: () => number = Date.now) {
    this.rate = rate;
    this.burst = burst;
    this.now = now;
    if (!(rate > 0) || !(burst >= 1)) throw new Error('a bucket needs rate > 0 and burst ≥ 1');
    this.tokens = burst;
    this.last = now();
  }

  /** Milliseconds to wait before sending. 0 = send now. */
  reserve(): number {
    const t = this.now();
    this.tokens = Math.min(this.burst, this.tokens + ((t - this.last) / 1000) * this.rate);
    this.last = t;
    this.tokens -= 1;
    return this.tokens >= 0 ? 0 : Math.ceil((-this.tokens / this.rate) * 1000);
  }
}
