/* For the suites that run the old .gs beside Sellora: Sellora tries an SP-API call again by its own rule now
 * (core/amazon/try-again.ts: 4 tries in all, on 429, 5xx or no answer), the .gs by its old one (429 only, 1.5 s × try).
 * gsTryAgain gives the sandbox's limgSp_ the new rule, so everything else is still compared exactly: answers, calls, clock.
 * Importing this file also takes the chance out of the waits (Math.random = 0.5): 2 s, 4 s, 8 s. Tests only. */
import assert from 'node:assert/strict';
import vm from 'node:vm';

Math.random = () => 0.5;

const OWN_LOOP = 'if (code === 429 && a < 3)';

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
type Sandbox = any;

/** Call it once limgSp_ is in the sandbox. A .gs limgSp_ is asked once at a time from here (its own loop is taken out). */
export function gsTryAgain(ctx: Sandbox): void {
  const text = String(ctx.limgSp_);
  if (text.includes('UrlFetchApp')) {
    assert.ok(text.includes(OWN_LOOP), 'ListingImages.gs limgSp_ is not the one this stand-in knows');
    vm.runInContext(text.replace(OWN_LOOP, 'if (false)'), ctx);
  }
  const once = ctx.limgSp_ as (...a: unknown[]) => { code: number };
  ctx.limgSp_ = (...a: unknown[]) => {
    for (const wait of [2000, 4000, 8000]) {
      try {
        const r = once(...a);
        if (r.code !== 429 && r.code < 500) return r;
      } catch (e) {
        if (!/^Address unavailable/.test(String((e as Error).message))) throw e;
      }
      ctx.Utilities.sleep(wait);
    }
    return once(...a);
  };
}
