/* THE NAMES THE RULES ALLOW IN MIRROR_SKIP TODAY (CLAUDE.md rule 4): every cache of every timer, except of the four that may not run here yet.
 * `sellora health` on the server (infra/server/sellora) asks the running version for it, so a new timer is known there without a new copy of
 * that file. A name outside it hands a cache to a timer nobody agreed on, or to none: the cache mirror stops copying it. */
import { ADS_TIMERS } from './jobs.ts';

/** nightly, v2 and live write ads caches that the mirror still copies (rule 12: they move at switch time); style costs money. */
export const NOT_YET: readonly string[] = ['nightly', 'v2', 'live', 'style'];

export const AGREED_NAMES: readonly string[] = ADS_TIMERS.filter(t => !NOT_YET.includes(t.name)).flatMap(t => [...t.writes]);

/** The names in MIRROR_SKIP that are not among them. */
export function outsideRules(skip: readonly string[]): string[] {
  const ok = new Set(AGREED_NAMES);
  return skip.filter(n => !ok.has(n));
}
