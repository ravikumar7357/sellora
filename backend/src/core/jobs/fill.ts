/* FILL FROM AMAZON (19 Dec 2026, agreed with the team): new Sellora builds ALL its data itself, from Amazon (our keys) and
 * from its own tables — nothing is copied from old Sellora by the cache mirror any more. Old Sellora (Apps Script) keeps
 * running for the team, with the SAME Amazon keys, until switch day; then it is turned off and Amazon's limits are new
 * Sellora's alone.
 *
 *   TIMERS = 1 and FILL_FROM_AMAZON = 1   every job runs on its own and writes the REAL names (the old "live or side" rule
 *                                         of core/jobs/live.ts is not asked: nothing here waits for MIRROR_SKIP, nor for the
 *                                         two holds that only matter the day Apps Script's timers are turned OFF —
 *                                         NIGHTLY_ERP_BUILDS_SHOPSKU and LIVE_PAGE_READS_SELLORA, docs/runbook.md).
 *                                         LEFT OUT: the cache mirror (off), style (Claude, costs money, started by a person).
 *   TIMERS = 1, FILL_FROM_AMAZON not 1    THE HARD KILL SWITCH: no job that calls Amazon runs. Only the job_runs trim.
 *   TIMERS = 0                            nothing runs on its own (PCs, tests), as before.
 * AMAZON_WRITES and MAIL_OUT are not touched: every Amazon call these jobs make is a read; a mail is only logged.
 *
 * Each planned Amazon job asks THE GATE (stored value FILL_STATE in sellora.job_cursor) before every run:
 *   not started   `sellora fill start` has not been made → the run does nothing (one job_runs row, a note).
 *   paused        THE SOFT KILL SWITCH, no restart: `sellora fill pause` → every Amazon job does nothing at its next run
 *                 (a tick already running finishes, at most ~5 minutes); `sellora fill resume` → they go on from their state.
 *   its wave      THE FIRST FILLS ARE SPREAD, not all at once (both backends share Amazon's limits until switch day): each
 *                 job opens FILL_WAVE_HOURS × its wave after the start (FILL_WAVES). The cheap ones first, the heavy first
 *                 fills one wave each: match (2 years of Business Reports), the reimbursement reads (18 months), then lm
 *                 (every listing) and live (every 15 minutes), then the nightly + v2 (53 weeks of sessions, one report per
 *                 tick) and apm (it reads lm's A+ tabs).
 * THE CLEAN START (`sellora fill start`, once): the caches that ADD onto what is already there are emptied, so they hold
 * only what Sellora read from Amazon itself (FILL_CLEAR), and their real stored values that say "already read" are
 * forgotten (FILL_FORGET); the Shopify parts are taken out of daily and recent (Shopify is not in new Sellora). Every other
 * cache is replaced whole at its job's first pass. The old ad history is copied ONCE by `sellora copy-once --only adhist`. */
import type { JobDef } from './scheduler.ts';
import type { Config } from '../config/env.ts';
import type { PropertyStore } from '../gas/properties.ts';
import { getJson, setJson } from '../gas/properties.ts';
import { storeOf, type CacheDocStore } from '../gas/cache-doc.ts';
import { MIRROR_JOB } from './cache-mirror.ts';

export const FILL_KEY = 'FILL_STATE';
export const FILL_WAVE_HOURS = 6;

/** The wave of each job (a job not named here is wave 0). */
export const FILL_WAVES: Readonly<Record<string, number>> = {
  erpCopy: 0, ent: 0, dec: 0, kws: 0,
  match: 1, reimbPaid: 1, reimbLedger: 1, reimbInbound: 1,
  lm: 2, live: 2,
  nightly: 3, v2: 3, apm: 3,
};

/** Never planned in fill mode, and why. */
export const FILL_LEFT_OUT: Readonly<Record<string, string>> = {
  [MIRROR_JOB]: 'the cache mirror is off: Sellora fills its caches from Amazon itself (FILL_FROM_AMAZON=1)',
  style: 'the house-style learning calls Claude (it costs money) and is started by a person, not a data feed',
};

/** Emptied by the clean start: caches a job adds onto (it keeps what is there), so a mirrored copy would stay for good. */
export const FILL_CLEAR = ['sessions', 'matchBiz', 'shopCPC', 'adsAsin', 'v2_adsAsin'] as const;
/** Real stored values that say "this was read already" about a cleared cache: forgotten, so it is read again. */
export const FILL_FORGET = ['MATCH_STATE', 'NIGHTLY_STATE'] as const;
/** Caches whose Shopify part (d.SHOP) the clean start takes out; their jobs never ask Shopify in fill mode. */
export const FILL_NO_SHOP = ['daily', 'recent'] as const;
/** The settings that reach Shopify: blank for every timer in fill mode (no Shopify call, ever). */
export const SHOPIFY_NAMES = ['SHOPIFY_TOKEN', 'SHOPIFY_STORE', 'CPC_SHOPIFY_TOKEN', 'CPC_SHOPIFY_STORE'] as const;

export interface FillState { startedAt?: string; paused?: string | null; pausedBy?: string; cleared?: string[] }

export const fillOn = (cfg: Pick<Config, 'FILL_FROM_AMAZON'>): boolean => cfg.FILL_FROM_AMAZON === '1';

/** The config a timer sees: in fill mode the Shopify settings are blank, so no part asks Shopify. */
export function timerConfig<C extends Config>(cfg: C): C {
  if (!fillOn(cfg)) return cfg;
  const out = { ...cfg } as Record<string, unknown>;
  for (const n of SHOPIFY_NAMES) out[n] = undefined;
  return out as C;
}

export const fillState = (props: PropertyStore): Promise<FillState> => getJson<FillState>(props, FILL_KEY, {});

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

/** When a job's wave opens (ms), or null before the start. */
export function waveOpens(st: FillState, job: string): number | null {
  if (!st.startedAt) return null;
  return Date.parse(st.startedAt) + (FILL_WAVES[job] ?? 0) * FILL_WAVE_HOURS * 3_600_000;
}

/** null = run now; else why not (the run does nothing and says so). */
export async function fillGate(props: PropertyStore, job: string, nowMs: number): Promise<string | null> {
  const st = await fillState(props);
  if (!st.startedAt) return 'waiting for the clean start: sellora fill start (docs/runbook.md "Fill from Amazon")';
  if (st.paused) return 'paused since ' + st.paused + ' (sellora fill pause): sellora fill resume to go on';
  const opens = waveOpens(st, job)!;
  if (nowMs < opens) return 'first fills are spread: wave ' + (FILL_WAVES[job] ?? 0) + ' opens ' + iso(opens);
  return null;
}

export interface PlanDeps { config: Pick<Config, 'TIMERS' | 'FILL_FROM_AMAZON'>; props: PropertyStore | null; now?: () => number }

/** The jobs the scheduler gets, and the ones left out with why (src/index.ts). TIMERS ≠ 1: as given (nothing runs anyway).
 *  Fill mode: all but FILL_LEFT_OUT, each Amazon job behind the gate. Otherwise (the kill switch): only the jobs that make
 *  no Amazon call (noAmazon), never the mirror. */
export function planJobs(jobs: readonly JobDef[], d: PlanDeps): { jobs: JobDef[]; left: { job: string; missing: string[] }[] } {
  if (d.config.TIMERS !== '1') return { jobs: [...jobs], left: [] };
  const left: { job: string; missing: string[] }[] = [], out: JobDef[] = [];
  const now = d.now ?? Date.now;
  for (const j of jobs) {
    if (!fillOn(d.config)) {
      if (j.noAmazon && j.name !== MIRROR_JOB) out.push(j);
      else left.push({ job: j.name, missing: ['FILL_FROM_AMAZON is not 1: the kill switch is on, no job that calls Amazon runs'] });
      continue;
    }
    const why = FILL_LEFT_OUT[j.name];
    if (why) { left.push({ job: j.name, missing: [why] }); continue; }
    if (j.noAmazon) { out.push(j); continue; }
    const props = d.props;
    if (!props) { left.push({ job: j.name, missing: ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] }); continue; }
    out.push({
      ...j,
      run: async () => {
        const not = await fillGate(props, j.name, now());
        return not ? { details: { note: 'fill: ' + not } } : j.run();
      },
    });
  }
  return { jobs: out, left };
}

/* ------------------------------------------------------------------ the commands (sellora fill …) */

export interface FillCmdDeps { props: PropertyStore; docs: CacheDocStore; now: () => number; out: (line: string) => void }

/** sellora fill start [--dry-run] [--again]: the clean start, then the waves begin. */
export async function fillStart(d: FillCmdDeps, o: { dryRun?: boolean; again?: boolean } = {}): Promise<number> {
  const st = await fillState(d.props);
  if (st.startedAt && !o.again) {
    d.out('Already started ' + st.startedAt + '. Nothing done. (--again empties the caches again and restarts the waves.)');
    return 2;
  }
  if (!d.docs.remove) { d.out('This cache store cannot delete a cache.'); return 1; }
  const say = o.dryRun ? 'would ' : '';
  const cleared: string[] = [];
  for (const n of FILL_CLEAR) {
    const there = await d.docs.stamp(storeOf(n), n);
    if (!there) { d.out(`  ${n.padEnd(12)} not there`); continue; }
    if (!o.dryRun) await d.docs.remove(storeOf(n), n);
    cleared.push(n);
    d.out(`  ${n.padEnd(12)} ${say}empty (last written ${there.written_at}): it is read again from Amazon`);
  }
  for (const n of FILL_NO_SHOP) {
    const doc = await d.docs.read(storeOf(n), n) as { d?: Record<string, unknown> } | null;
    if (!doc?.d || !('SHOP' in doc.d)) { d.out(`  ${n.padEnd(12)} no Shopify part`); continue; }
    if (!o.dryRun) { delete doc.d.SHOP; await d.docs.write(storeOf(n), n, doc, { job: 'fillStart' }); }
    d.out(`  ${n.padEnd(12)} ${say}take out its Shopify part (SHOP)`);
  }
  for (const k of FILL_FORGET) {
    if (await d.props.getProperty(k) == null) continue;
    if (!o.dryRun) await d.props.deleteProperty(k);
    d.out(`  ${k.padEnd(12)} ${say}forget (it would say the emptied caches were read already)`);
  }
  if (o.dryRun) { d.out('DRY RUN: nothing changed.'); return 0; }
  const startedAt = new Date(d.now()).toISOString();
  await setJson(d.props, FILL_KEY, { startedAt, paused: null, cleared } satisfies FillState);
  d.out('Started ' + startedAt + '. The waves open every ' + FILL_WAVE_HOURS + ' hours from now: sellora fill status.');
  return 0;
}

export async function fillPause(d: FillCmdDeps, pause: boolean): Promise<number> {
  const st = await fillState(d.props);
  if (pause && st.paused) { d.out('Already paused since ' + st.paused + '.'); return 0; }
  if (!pause && !st.paused) { d.out('Not paused.'); return 0; }
  st.paused = pause ? new Date(d.now()).toISOString() : null;
  await setJson(d.props, FILL_KEY, st);
  d.out(pause
    ? 'PAUSED: every job that calls Amazon does nothing from its next run (a tick already running finishes, at most ~5 minutes). sellora fill resume to go on.'
    : 'Resumed: each job goes on from its own state at its next run.');
  return 0;
}

/** The oldest and newest yyyy-MM-dd (or yyyy-MM) key or value in a cache, looked for a few levels down. */
export function dateSpan(v: unknown, depth = 5): { from: string; to: string } | null {
  let from = '', to = '';
  const see = (s: string) => {
    if (!/^\d{4}-\d{2}(-\d{2})?$/.test(s) || s < '2000') return;
    if (!from || s < from) from = s;
    if (!to || s > to) to = s;
  };
  const walk = (x: unknown, n: number) => {
    if (n < 0 || x == null) return;
    if (typeof x === 'string') { see(x); return; }
    if (Array.isArray(x)) { for (const y of x.slice(0, 2000)) walk(y, n - 1); return; }
    if (typeof x === 'object') for (const [k, y] of Object.entries(x as Record<string, unknown>)) { see(k); walk(y, n - 1); }
  };
  walk(v, depth);
  return from ? { from, to } : null;
}

/** The caches the page reads, in the order of docs/runbook.md "Fill from Amazon" (the Listing part tabs: lmMeta names them). */
export const FILL_CACHES = [
  'daily', 'weekly', 'dailyAsin', 'ads', 'adsAsin', 'adsAsinDay', 'srchTerm', 'targeting', 'adGroup', 'placement', 'sessions',
  'v2_weekly', 'v2_dailyAsin', 'v2_adsAsin', 'v2_adsAsinDay', 'matchBiz', 'matchAds', 'adsDay', 'monthAds', 'monthAsin', 'monthWip',
  'recent', 'shopCPC', 'amzPage', 'amzWip', 'kwScout', 'returns', 'adEntities', 'stSettled', 'stRecent', 'tgtSettled', 'tgtRecent',
  'plcSettled', 'plcRecent', 'lmMeta', 'lmAplus_SP', 'lmAplus_CPC', 'lmAplus_Mods_SP', 'lmAplus_Mods_CPC', 'reimbPaid',
  'reimbLedger', 'reimbInbound',
] as const;

/** sellora fill status: the mode, the start, the pause, each wave, and each cache (who wrote it, when, how far back). */
export async function fillStatus(d: FillCmdDeps & { config: Pick<Config, 'TIMERS' | 'FILL_FROM_AMAZON'> }): Promise<number> {
  const st = await fillState(d.props), now = d.now();
  d.out(`TIMERS=${d.config.TIMERS}  FILL_FROM_AMAZON=${d.config.FILL_FROM_AMAZON}  →  `
    + (d.config.TIMERS !== '1' ? 'nothing runs on its own here'
      : fillOn(d.config) ? 'every Amazon job fills the caches by itself' : 'THE KILL SWITCH: no job calls Amazon'));
  d.out('started   ' + (st.startedAt ?? 'NOT YET (sellora fill start)') + (st.paused ? '   PAUSED since ' + st.paused : ''));
  if (st.startedAt) {
    const byWave = new Map<number, string[]>();
    for (const [job, w] of Object.entries(FILL_WAVES)) byWave.set(w, [...(byWave.get(w) ?? []), job]);
    for (const [w, jobs] of [...byWave.entries()].sort((a, b) => a[0] - b[0])) {
      const at = waveOpens(st, jobs[0]!)!;
      d.out(`wave ${w}    ${at <= now ? 'open since' : 'opens'} ${iso(at)}: ${jobs.join(', ')}`);
    }
  }
  const all = await d.docs.list();
  const meta = new Map(all.map(x => [x.name, x]));
  const names = [...FILL_CACHES, ...all.map(x => x.name).filter(n => /^lm(Listings|Catalog)_/.test(n)).sort()];
  d.out('cache                 written (UTC)      by              size    from .. to');
  for (const n of names) {
    const m = meta.get(n);
    if (!m) { d.out(`${n.padEnd(21)} —`); continue; }
    const span = /^lm(Listings|Catalog)_/.test(n) ? null : dateSpan(await d.docs.read(m.store, n));
    d.out(`${n.padEnd(21)} ${String(m.written_at).slice(0, 16).replace('T', ' ')}  ${String(m.job ?? '—').padEnd(15)} `
      + `${String(Math.round(m.size_bytes / 1024)).padStart(6)}k  ${span ? span.from + ' .. ' + span.to : ''}`);
  }
  return 0;
}
