/* lmTick's SHARED PIECES (batch 12a, Vishesh): ListingMatch.gs's constants, its state LM_STATE and its small helpers. Every
 * lm-*.ts part imports from here, never from lm.ts (which imports the parts): no import cycle.
 *
 * WHERE APPS SCRIPT KEPT IT → WHERE IT IS HERE (through the timer's naming: a side run uses side_ names only):
 *   Script Properties LM_STATE, LM_USAGE, LM_TIMER_MIN   sellora.job_cursor (side_LM_STATE …)
 *   "Sellora Listing Cache" tabs lmMeta, lmListings_*, lmCatalog_*, lmAplus_<b>   sellora.cache_doc, store 'lm' (where
 *       ?cache= reads them: core/gas/cache-doc.ts LM_ROUTED)
 *   its scratch tabs lmScr_<b>_R / _K / _A, lmScr_<b>_L_<n>, lmScr_<b>_C_<n> and lmApScr_<b>   sellora.job_scratch, job
 *       'lm' (side_lm), as the names lmScr_<b>_R / K / A / L / C and lmApScr_<b>: a numbered tab (L_<n>, C_<n>) is the
 *       piece {k: n} of lmScr_<b>_L / _C, a tab Apps Script writes over (R, K, A) a piece with a fixed k (the last kept)
 *   LM_LEASE (its own 7-minute lease)   the runner's lease job:lm, 7 minutes
 *   lmBook_() (no spreadsheet: nothing is asked of Amazon)   the database settings, in the timer's needs */
import type { Brand } from '../../../core/amazon/types.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import { readAll } from '../../../core/gas/scratch.ts';
import { cacheRead_, cacheWrite_, nowStamp_, stateGet, type TimerDeps } from '../../ads/timers/deps.ts';
import type { J } from '../plumbing.ts';

/** The runner's job name (job_runs, its lease job:lm) and the scratch job: side_lm for a side run. */
export const LM_JOB = 'lm';
export const LM_KEY = 'LM_STATE';
export const LM_USAGE_KEY = 'LM_USAGE';
export const LM_TIMER_KEY = 'LM_TIMER_MIN';

export const LM_BUDGET_MS = 4.5 * 60000;
export const LM_FULL_HOURS = [13, 18];          // script time zone (Asia/Kolkata)
export const LM_EARLY_MIN = 30;                 // the reports of a full pass are asked this many minutes before its hour
export const LM_TICK_MIN = 10, LM_TICK_FULL_MIN = 5;   // the timer: every 10 minutes, every 5 while a full pass runs
export const LM_LIGHT_FROM = 9, LM_LIGHT_TO = 21, LM_LIGHT_EVERY_MIN = 15;
export const LM_BRANDS: readonly Brand[] = ['SP', 'CPC'];
export const LM_LABEL: Record<Brand, string> = { SP: 'Ridhi', CPC: 'CPC' };
export const LM_REPORTS = { L: 'GET_MERCHANT_LISTINGS_ALL_DATA', F: 'GET_MERCHANTS_LISTINGS_FYP_REPORT', S: 'GET_FBA_INVENTORY_PLANNING_DATA' } as const;
export const LM_REPORT_NAME = { L: 'All Listings report', F: 'Suppressed listings report', S: 'FBA stock report' } as const;
/** One of a brand's three reports: L All Listings, F Suppressed, S FBA stock. */
export type LmRep = keyof typeof LM_REPORTS;
export const LM_TRIES = 3;
export const LM_REPORT_WAIT_MS = 50 * 60000;    // a report Amazon has not finished after this is asked for again
export const LM_TICK_GAP_MIN = 25;              // no tick for this long while the timer is on: Apps Script is skipping it
// 12a-3, the reading
export const LM_PAGE = 20;                      // searchListingsItems: SKUs per call (Amazon's maximum)
export const LM_CAT_BATCH = 20;                 // searchCatalogItems: ASINs per call (Amazon's maximum)
export const LM_LIST_GAP_MS = 250;              // Listings Items allows 5 requests a second
export const LM_CAT_GAP_MS = 600;               // Catalog Items allows 2 requests a second
export const LM_PART_SKUS = 250;                // records per part when a brand is laid out for the first time
export const LM_PART_MAX = 1000000;             // characters per part tab (25 cells of 40,000); past this the brand is laid out in twice the parts
export const LM_LIGHT_MAX = 200;                // listings a light pass reads at most per brand
export const LM_LIGHT_OVERLAP_MS = 5 * 60000;   // a light pass asks from a little before the last one, so nothing slips between
export const LM_SCR_MAX = 1200000;              // characters per scratch piece: then it is written, a new one started, the reading goes on
export const LM_TEXT_MAX = 2000;                // Amazon's own limit for a description; bullets are cut at 500
export const LM_RANKS_MAX = 8;                  // category ranks kept per ASIN (Amazon gives one to three)
export const LM_VAR_ATTRS = ['color', 'size', 'set_name', 'style', 'pattern', 'pattern_name', 'material', 'item_shape', 'scent',
  'flavor', 'number_of_items', 'item_package_quantity', 'unit_count', 'size_name', 'color_name', 'style_name', 'team_name'];
// The spec attributes Sellora's Workspace checks (listing-workspace.js LI_WS_SPECS — keep the two lists the same): `sp` names the filled ones.
export const LM_SPEC_ATTRS = ['material', 'color', 'size', 'pattern', 'style', 'item_shape', 'number_of_items', 'theme', 'care_instructions',
  'special_feature', 'item_type_name', 'fabric_type'];

/** What every part of a tick is handed. */
export interface LmCtx {
  d: TimerDeps;
  /** The caches this tick wrote (real names; the by-hand screen shows them through the naming). */
  wrote: string[];
  /** The parts this tick reached that are not built yet (12a: the run's note). */
  missing: string[];
}

export const lmCtx = (d: TimerDeps): LmCtx => ({ d, wrote: [], missing: [] });

/* ----- the state ----- */
export const lmState_ = (x: LmCtx): Promise<J> => stateGet(x.d, LM_KEY);
/** lmSave_: Script Properties hold 9 KB a value, so the oldest errors, then notes, go first past 8,800 characters. Kept
 *  as it is (job_cursor has no such limit), so LM_STATE is the same here as there. */
export async function lmSave_(x: LmCtx, st: J): Promise<void> {
  let s = JSON.stringify(st);
  while (s.length > 8800 && st.errors && st.errors.length) { st.errors.shift(); s = JSON.stringify(st); }
  while (s.length > 8800 && st.run && st.run.errors && st.run.errors.length) { st.run.errors.shift(); s = JSON.stringify(st); }
  while (s.length > 8800 && st.notes && st.notes.length) { st.notes.shift(); s = JSON.stringify(st); }
  while (s.length > 8800 && st.run && st.run.notes && st.run.notes.length) { st.run.notes.shift(); s = JSON.stringify(st); }
  await x.d.props.setProperty(x.d.nm.state(LM_KEY), s);
}
export function lmErr_(x: LmCtx, st: J, msg: unknown): void {
  const line = '[' + lmNow_(x) + '] ' + String(msg).slice(0, 180);
  st.errors = (st.errors || []).concat([line]).slice(-8);
  if (st.run) st.run.errors = (st.run.errors || []).concat([line]).slice(-8);
}
/** Something worth knowing that is not a fault (a part layout that grew). */
export function lmNote_(x: LmCtx, st: J, msg: unknown): void {
  const line = '[' + lmNow_(x) + '] ' + String(msg).slice(0, 180);
  st.notes = (st.notes || []).concat([line]).slice(-6);
  if (st.run) st.run.notes = (st.run.notes || []).concat([line]).slice(-6);
}
/** Lines older versions filed under errors that are notes. */
export const lmIsNote_ = (line: unknown): boolean => /laid out in \d+ parts/.test(String(line));

/* ----- time ----- */
export const lmHH_ = (h: number): string => (h < 10 ? '0' : '') + h;
export const lmNow_ = (x: LmCtx): string => nowStamp_(x.d);
export const lmIso_ = (tz: string, ms: number): string => (ms ? formatDate(new Date(ms), tz, 'yyyy-MM-dd HH:mm') : '');
export const lmAddDays_ = (iso: string, n: number): string => formatDate(new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400000), 'UTC', 'yyyy-MM-dd');
/** 1234567 → '1,234,567'. */
export const lmNf_ = (n: unknown): string => String(Number(n) || 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/* ----- the tabs ----- */
export const lmTab_ = (base: string, b: string, P: number, i: number): string => base + '_' + b + '_' + P + '_' + i;
export const lmAplusTab_ = (b: string): string => 'lmAplus_' + b;
/** A+'s own scratch name: a full pass drops every lmScr_ tab when it starts. */
export const lmAplusScr_ = (b: string): string => 'lmApScr_' + b;

/** lmGet_ / lmPut_ of a cache tab (lmMeta, the part tabs, lmAplus_<b>), through the timer's naming. A tab written is named
 *  in the tick's result (its real name). */
export const lmGet_ = (x: LmCtx, name: string): Promise<J> => cacheRead_(x.d, name);
export async function lmPut_(x: LmCtx, name: string, obj: unknown): Promise<void> {
  await cacheWrite_(x.d, LM_JOB, name, obj);
  if (!x.wrote.includes(name)) x.wrote.push(name);
}
/** lmDropTab_ of a cache tab. sellora.cache_doc has no delete (core/gas/cache-doc.ts): the tab is left as it is. No lmMeta
 *  names it, so nothing reads it (Apps Script deletes it; listed in the README). */
export function lmDropTab_(x: LmCtx, name: string): void {
  x.d.log.info({ job: x.d.nm.job(LM_JOB), tab: x.d.nm.cache(name) }, 'lmTick: an older layout\'s tab is kept (no delete in sellora.cache_doc).');
}
/** A scratch name (lmScr_(b, kind) — here without Apps Script's tab number: that is the piece's k). */
export const lmScr_ = (b: string, kind: string): string => 'lmScr_' + b + '_' + kind;
export const LM_SCR_KINDS = ['R', 'K', 'A', 'L', 'C'] as const;

/** lmPut_ / lmGet_ for a scratch tab: a piece {k, v} appended under the scratch name, the last copy of each k kept. A tab
 *  Apps Script writes over (R the reports, K the SKU list, A the ASINs) is k 'v'; a numbered tab (lmScr_<b>_L_<n>,
 *  lmScr_<b>_C_<n>) is k 'n<n>' of lmScr_<b>_L / _C. null = none (lmGet_ of a tab that is not there). */
const lmScrK_ = (n?: number) => (n == null ? 'v' : 'n' + n);
export async function lmScrPut_(x: LmCtx, name: string, obj: unknown, n?: number): Promise<void> {
  await x.d.scratch.append(x.d.nm.job(LM_JOB), name, { k: lmScrK_(n), v: obj });
}
export async function lmScrGet_(x: LmCtx, name: string, n?: number): Promise<J> {
  const all = await readAll<J>(x.d.scratch, x.d.nm.job(LM_JOB), name), k = lmScrK_(n);
  const p = all.filter(q => q && q.k === k).pop();
  return p ? p.v : null;
}
/** Every numbered piece of a scratch name (Apps Script's tabs lmScr_<b>_L_<n> / _C_<n>): n → its value (the last copy). */
export async function lmScrAll_(x: LmCtx, name: string): Promise<Map<number, J>> {
  const out = new Map<number, J>();
  for (const p of await readAll<J>(x.d.scratch, x.d.nm.job(LM_JOB), name)) {
    const m = p && /^n(\d+)$/.exec(String(p.k));
    if (m) out.set(Number(m[1]), p.v);
  }
  return out;
}

/** lmDropTab_ for a scratch tab (housekeeping only: never fails the tick). */
export async function lmDropScr_(x: LmCtx, name: string): Promise<void> {
  try { await x.d.scratch.clear(x.d.nm.job(LM_JOB), name); } catch { /* housekeeping only */ }
}
/** lmDropScratch_: every lmScr_<b>_* tab of the brand. */
export async function lmDropScratch_(x: LmCtx, b: Brand): Promise<void> {
  for (const k of LM_SCR_KINDS) await lmDropScr_(x, lmScr_(b, k));
}

/* ----- the screen ----- */
/** lmNextRun_: what runs next, for the screen. */
export function lmNextRun_(st: J, nowMs: number, tz: string): string {
  const now = new Date(nowMs);
  const hour = Number(formatDate(now, tz, 'H')), today = formatDate(now, tz, 'yyyy-MM-dd');
  if (st.run) return 'now (a ' + st.run.kind + ' pass is running)';
  if (st.reset) return 'a full pass on the next tick';
  const full = LM_FULL_HOURS.filter(h => !(st.slots || {})[today + '|' + h] && h > hour)[0];
  const light = hour >= LM_LIGHT_FROM && hour < LM_LIGHT_TO
    ? lmIso_(tz, (st.lightAt || nowMs) + LM_LIGHT_EVERY_MIN * 60000)
    : today + ' ' + (hour < LM_LIGHT_FROM ? '' : 'tomorrow ') + LM_LIGHT_FROM + ':00';
  const early = (h: number) => { const m = h * 60 - LM_EARLY_MIN; return lmHH_(Math.floor(m / 60)) + ':' + lmHH_(m % 60); };
  return (full != null ? 'full pass at ' + full + ':00 (its reports asked at ' + early(full) + ') · ' : '') + 'light pass from ' + light;
}
