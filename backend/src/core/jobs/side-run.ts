/* THE GATE FOR A SIDE RUN BY HAND (batch 13, 8 Dec 2026 — the team's rule; core/jobs/live.ts says what a side run is).
 *
 * A side run uses the SAME Amazon keys as the live Apps Script timers, so it must never make old Sellora fail (shared rate
 * limits and report quotas, port-map risk 1). So a by-hand side run starts only when:
 *   1. Apps Script's SAME pass is already done today — the job says how to tell, by asking Apps Script read-only (?cacheState,
 *      or the `at` of a cache it writes), through askAppsScript below; and
 *   2. no other side run is going: ONE side run at a time, of any job — a lease "side-run" in sellora.job_cursor, held for
 *      15 minutes and taken again before every tick, so a run that was killed (SSH closed hard) frees it within 15 minutes.
 * --force skips both checks (and says so). A side run stopped politely (Ctrl-C, SSH closed: SIGINT / SIGHUP) gives the slot
 * back at once; running it again carries on from its side state.
 * noAmazon (batch 12d, additive): a timer that makes no Amazon call (style: Claude only) is refused with the same words
 * but WITHOUT "a side run now would share Amazon's limits with it" (it would not); every other timer's text is unchanged. */
import type { LeaseStore, Lease } from '../gas/lock.ts';
import { urlFetch, type FetchLike } from '../gas/url-fetch.ts';

export const SIDE_RUN_LEASE = 'side-run';
export const SIDE_RUN_HOLD_MS = 15 * 60_000;

export interface SideCheck { done: boolean; why: string }

export interface AppsScriptAsk { url: string; apiKey: string; fetch?: FetchLike; timeoutMs?: number }

/** GET <APPS_SCRIPT_URL>?key=…&<query> → the JSON answer. Read-only (the routes the pages use). The key never appears in an
 *  error. */
export async function askAppsScript(a: AppsScriptAsk, query: Record<string, string>): Promise<Record<string, unknown>> {
  const hide = (s: string) => (a.apiKey ? s.split(a.apiKey).join('[hidden]').split(encodeURIComponent(a.apiKey)).join('[hidden]') : s);
  const u = new URL(a.url);
  u.searchParams.set('key', a.apiKey);
  for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
  try {
    const r = await urlFetch(u.toString(), { muteHttpExceptions: true, timeoutMs: a.timeoutMs ?? 120_000 }, a.fetch);
    try { return JSON.parse(r.getContentText()) as Record<string, unknown>; }
    catch { throw new Error(`Apps Script's answer (${r.getResponseCode()}) was not JSON`); }
  } catch (e) {
    throw new Error(hide(String(e instanceof Error ? e.message : e)).slice(0, 300));
  }
}

export interface SideSlot {
  /** Take the slot again before the next tick. false = another side run took it (stop). */
  renew(): Promise<boolean>;
  release(): Promise<void>;
}

export type SideGate = { ok: true; slot: SideSlot; notes: string[] } | { ok: false; why: string };

export async function openSideRun(o: { leases: LeaseStore | null; force?: boolean; appsScriptDone: () => Promise<SideCheck>; holdMs?: number; noAmazon?: boolean }): Promise<SideGate> {
  const notes: string[] = [], hold = o.holdMs ?? SIDE_RUN_HOLD_MS;
  if (o.force) notes.push('--force: NOT checked that Apps Script\'s pass is done, nor that no other side run is going');
  else {
    let c: SideCheck;
    try { c = await o.appsScriptDone(); } catch (e) { c = { done: false, why: 'could not ask Apps Script: ' + String(e instanceof Error ? e.message : e) }; }
    if (!c.done) return { ok: false, why: c.why + (o.noAmazon ? '.' : ' — a side run now would share Amazon\'s limits with it.') + ' Try again once it is done, or add --force.' };
    notes.push(c.why);
  }
  let lease: Lease | null = null;
  if (o.leases) {
    lease = await o.leases.tryLock(SIDE_RUN_LEASE, hold);
    if (!lease && !o.force) {
      return { ok: false, why: 'Another side run is going (one at a time, of any job). If one was stopped hard, its slot frees itself within '
        + Math.round(hold / 60_000) + ' minutes. Or add --force.' };
    }
    if (!lease) notes.push('--force: another side run holds the slot; running anyway');
  }
  const leases = o.leases;
  return {
    ok: true, notes,
    slot: {
      async renew() {
        if (!leases || !lease) return true;
        await leases.release(lease).catch(() => undefined);
        lease = await leases.tryLock(SIDE_RUN_LEASE, hold);
        return !!lease;
      },
      async release() {
        if (leases && lease) await leases.release(lease).catch(() => undefined);
        lease = null;
      },
    },
  };
}
