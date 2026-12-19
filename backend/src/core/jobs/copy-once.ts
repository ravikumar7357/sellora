/* THE ONE-TIME DATA COPY (10 Dec 2026) — what no other tool copies from old Sellora: the change logs, the kept AI answers,
 * the house style, the AI log and this month's AI spend, and the reimbursement screens' Firestore data. Run by hand ON THE
 * DROPLET on switch day, after the freeze (docs/runbook.md, "The one-time data copy"): `sellora copy-once`.
 * Already covered elsewhere (not here): the caches (cache mirror), the timers' stored values (adsjobs state:copy), orders and
 * catalog (erp-copy).
 *
 * READ-ONLY ON EVERYTHING OLD: Apps Script is only asked through routes the page already uses (GET ?key=…), Firestore only
 * read (GET) with a signed-in person's token, and the hand exports are files. No Amazon call, no Claude call.
 *
 *   part        reads                                                 writes
 *   limg        ?limg=history (the whole LIMG_LOG list)               listing_changes, log LIMG_LOG, kind image
 *   lfix        ?lfix=history (the whole LFIX_LOG list)               listing_changes, log LFIX_LOG, kind from paths[0]
 *                                                                     (create … → create; flat file … / JSON_LISTINGS_FEED … →
 *                                                                     feed; else attr — what listing/writes.ts writes)
 *   feed        ?lfeed=log (the "Sent" sheet's last 100 rows: all       listing_changes, log LFEED_SENT, kind feed (the 12
 *               lfeed:log ever shows)                                  cells, rebuilt from the answer)
 *   sai         file SAI_KEEP.json (the Script Property's value)       ai_saved, kind sales_insight, one row per brand-week
 *   style       ?ai=ask&task=style_get → style (lmAiStyle)             cache_doc, store lm, name lmAiStyle
 *   stylework   file lmAiStyleWork.csv (that tab, downloaded)          cache_doc, store lm, name lmAiStyleWork
 *   ailog       file ai-log.csv (the "AI log" tab, downloaded)         ai_calls, one row per sheet row
 *   usage       ?ai=ask&task=status → monthUsd (AI_USAGE_<yyyyMM>)     ai_calls, ONE opening row: monthUsd less this month's
 *                                                                     rows of ai-log.csv (so the month is not counted twice)
 *   reimbdata   Firestore reimbData (chunks, put back together as      reimb_uploads (migration 0008)
 *               the page's rbUploadsLoad does)
 *   reimbcases  Firestore reimbCases                                  reimb_cases (migration 0008)
 *   adhist      ?cache=matchAds, ?cache=adsDay, ?cache=monthAds        cache_doc, the same names, MERGED (19 Dec 2026, Fill from
 *               (old Sellora's ad history: Amazon keeps only ~95 days) Amazon; core/jobs/ad-history.ts): Sellora's own days win,
 *                                                                     old Sellora's fill the rest. Run it NOW, before old Sellora
 *                                                                     is turned off: sellora copy-once --only adhist (only when
 *                                                                     named: a plain copy-once leaves it out)
 *
 * SAFE TO RUN TWICE: an old log row gets a copy_key (<log>:<hash of the row>#<how many identical rows came before it>); a
 * key that is there is never written again. A kept answer, a style, an upload or a case record already here and NEWER (or
 * written here by another job) is kept. The opening row is worked out again on each run.
 * --dry-run: the same reads, then only counts (found / would add / already there / kept); nothing is written.
 * A part that misses a setting is skipped with the NAMES; a part that fails does not stop the others. */
import { createHash } from 'node:crypto';
import type { AppsScriptAsk } from './side-run.ts';
import { askAppsScript } from './side-run.ts';
import type { ListingChangesStore, CopiedChange, ChangeKind, ChangeLogName } from '../db/listing-changes.ts';
import type { AiCallStore, CopiedAiCall } from '../db/ai-calls.ts';
import type { AiSavedStore } from '../db/ai-saved.ts';
import type { CacheDocStore } from '../gas/cache-doc.ts';
import type { ReimbCopyStore, ReimbUploadPart, ReimbCaseRow } from '../db/reimb-copy.ts';
import { listDocuments, type FirestoreRead } from '../lib/firestore-rest.ts';
import { parseCsv } from '../lib/csv.ts';
import { dayIn, startOfDayUtc } from '../lib/time.ts';
import { AD_HISTORY, mergeAdHistory } from './ad-history.ts';
import { MIRROR_JOB } from './cache-mirror.ts';

export const COPY_ONCE_JOB = 'copyOnce';
export const COPY_PARTS = ['limg', 'lfix', 'feed', 'sai', 'style', 'stylework', 'ailog', 'usage', 'reimbdata', 'reimbcases', 'adhist'] as const;
export type CopyPart = (typeof COPY_PARTS)[number];
/** What a plain `sellora copy-once` copies: every part but adhist, which runs only when named (--only adhist). */
export const DEFAULT_PARTS: readonly CopyPart[] = COPY_PARTS.filter(p => p !== 'adhist');
/** The hand exports, by part (their names in the copy-in folder). */
export const COPY_FILES = { sai: 'SAI_KEEP.json', stylework: 'lmAiStyleWork.csv', ailog: 'ai-log.csv' } as const;
/** The token for Firestore: typed at the keyboard for one run (sellora copy-once --id-token), never kept. */
export const ID_TOKEN_NAME = 'COPY_ID_TOKEN';
const DB_NAMES = ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'];
const ASK_NAMES = ['APPS_SCRIPT_URL', 'API_KEY'];

export interface CopyDeps {
  dryRun: boolean;
  only?: CopyPart[];
  /** Apps Script's GET door; null when APPS_SCRIPT_URL / API_KEY are not set. */
  ask: AppsScriptAsk | null;
  changes: ListingChangesStore | null;
  aiCalls: AiCallStore | null;
  aiSaved: AiSavedStore | null;
  docs: CacheDocStore | null;
  reimb: ReimbCopyStore | null;
  /** Firestore with a person's token; null when no token was given. */
  firestore: FirestoreRead | null;
  /** A hand export by its file name; null when it is not there. */
  readFile(name: string): Promise<string | null>;
  /** Where the hand exports are looked for (for the messages). */
  fromDir: string;
  tz: string;
  now?: () => number;
  /** How the AI log's dates are written, when the file cannot tell (d/M/yyyy or M/d/yyyy). */
  dates?: 'dmy' | 'mdy';
}

export interface PartResult {
  part: CopyPart;
  status: 'done' | 'skipped' | 'failed';
  found: number;
  /** Written (or, with --dry-run, would be written). */
  added: number;
  /** Already here, the same. */
  there: number;
  /** Here and newer (or written here by another job): left as it is. */
  kept: number;
  notes: string[];
  missing?: string[];
  error?: string;
}

export interface CopyResult { dryRun: boolean; parts: PartResult[]; added: number; failed: CopyPart[] }

type J = Record<string, unknown>;
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 32);
const round4 = (n: number) => Math.round(n * 10000) / 10000;
const ms = (v: unknown): number => (typeof v === 'number' ? v : Number.isFinite(Number(v)) && String(v).trim() !== '' ? Number(v) : Date.parse(String(v ?? '')));

export async function copyOnce(d: CopyDeps): Promise<CopyResult> {
  const want = new Set<CopyPart>(d.only?.length ? d.only : DEFAULT_PARTS);
  const out: PartResult[] = [];
  const csvCache = new Map<string, string | null>();
  const file = async (name: string) => { if (!csvCache.has(name)) csvCache.set(name, await d.readFile(name)); return csvCache.get(name)!; };

  for (const part of COPY_PARTS) {
    if (!want.has(part)) continue;
    const r: PartResult = { part, status: 'done', found: 0, added: 0, there: 0, kept: 0, notes: [] };
    try {
      const missing = missingFor(part, d);
      if (missing.length) { r.status = 'skipped'; r.missing = missing; out.push(r); continue; }
      await PARTS[part](d, r, file);
    } catch (e) {
      r.status = 'failed';
      r.error = String(e instanceof Error ? e.message : e).slice(0, 300);
    }
    out.push(r);
  }
  return { dryRun: d.dryRun, parts: out, added: out.reduce((s, p) => s + p.added, 0), failed: out.filter(p => p.status === 'failed').map(p => p.part) };
}

function missingFor(part: CopyPart, d: CopyDeps): string[] {
  const m: string[] = [];
  const route = ['limg', 'lfix', 'feed', 'style', 'usage', 'adhist'].includes(part);
  if (route && !d.ask) m.push(...ASK_NAMES);
  const store = { limg: d.changes, lfix: d.changes, feed: d.changes, sai: d.aiSaved, style: d.docs, stylework: d.docs, ailog: d.aiCalls,
    usage: d.aiCalls, reimbdata: d.reimb, reimbcases: d.reimb, adhist: d.docs }[part];
  if (!store) m.push(...DB_NAMES);
  if ((part === 'reimbdata' || part === 'reimbcases') && !d.firestore) m.push(ID_TOKEN_NAME);
  return m;
}

type FileRead = (name: string) => Promise<string | null>;
const PARTS: Record<CopyPart, (d: CopyDeps, r: PartResult, file: FileRead) => Promise<void>> = {
  limg: (d, r) => propertyLog(d, r, 'LIMG_LOG', { limg: 'history' }),
  lfix: (d, r) => propertyLog(d, r, 'LFIX_LOG', { lfix: 'history' }),
  feed: feedLog,
  sai: saiKeep,
  style: style,
  stylework: styleWork,
  ailog: aiLog,
  usage: usage,
  reimbdata: reimbData,
  reimbcases: reimbCases,
  adhist: adHistory,
};

/* ------------------------------------------------------------------ the change logs */

async function askOk(d: CopyDeps, q: Record<string, string>): Promise<J> {
  const a = await askAppsScript(d.ask!, q) as J;
  if (a.ok !== true) throw new Error('Apps Script answered: ' + String(a.error ?? a.reason ?? JSON.stringify(a)).slice(0, 200));
  return a;
}

/** The sent_at of each row, oldest first: its own time; one that cannot be read takes the row before it (so the order holds). */
function timesOf(atOf: (i: number) => unknown, n: number, nowMs: number, notes: string[]): string[] {
  const t: number[] = [];
  const firstGood = Array.from({ length: n }, (_, i) => ms(atOf(i))).find(x => Number.isFinite(x));
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const x = ms(atOf(i));
    if (Number.isFinite(x)) { t.push(x); continue; }
    bad++;
    t.push(i ? t[i - 1]! : firstGood ?? nowMs);
  }
  if (bad) notes.push(`${bad} row(s) had a time that could not be read: each sorts with the row before it`);
  return t.map(x => new Date(x).toISOString());
}

/** copy keys for rows (oldest first): the hash of the row + how many identical rows came before it. */
function keysOf(log: string, rows: unknown[]): string[] {
  const seen = new Map<string, number>();
  return rows.map(row => {
    const h = hash(row), n = seen.get(h) ?? 0;
    seen.set(h, n + 1);
    return `${log}:${h}#${n}`;
  });
}

async function putChanges(d: CopyDeps, r: PartResult, rows: CopiedChange[]): Promise<void> {
  r.found = rows.length;
  if (!rows.length) { r.notes.push('nothing in Apps Script'); return; }
  const have = await d.changes!.copyKeys();
  const fresh = rows.filter(x => !have.has(x.copyKey));
  r.there = rows.length - fresh.length;
  r.added = d.dryRun ? fresh.length : await d.changes!.copyIn(fresh);
}

export function lfixKind(row: J): ChangeKind {
  const p = String(((row.paths as unknown[]) ?? [])[0] ?? '');
  if (/^create /.test(p)) return 'create';
  if (/^(flat file |JSON_LISTINGS_FEED )/.test(p)) return 'feed';
  return 'attr';
}

async function propertyLog(d: CopyDeps, r: PartResult, log: Extract<ChangeLogName, 'LIMG_LOG' | 'LFIX_LOG'>, q: Record<string, string>) {
  const a = await askOk(d, q);
  const list = (Array.isArray(a.rows) ? a.rows : []) as J[];
  const oldest = list.slice().reverse();                      // the Property list is newest first
  const times = timesOf(i => oldest[i]!.at, oldest.length, (d.now ?? Date.now)(), r.notes);
  const keys = keysOf(log, oldest);
  await putChanges(d, r, oldest.map((row, i) => ({
    log, kind: log === 'LIMG_LOG' ? 'image' : lfixKind(row), row,
    brand: row.brand as string | undefined, sku: row.sku as string | undefined, who: row.by as string | undefined,
    status: row.status as string | undefined, submissionId: row.submissionId as string | undefined,
    sentAt: times[i]!, copyKey: keys[i]!,
  })));
}

/** One lfeed:log answer row → the 12 cells of the sheet row (LFEED_LOG_COLS), as the reader reads them back. */
export function feedCells(x: J): unknown[] {
  return [x.at, x.by, x.brand, x.pt, x.way, x.n, x.partial, x.full, x.result, x.feedId, x.skus, JSON.stringify(x.each ?? [])];
}

async function feedLog(d: CopyDeps, r: PartResult) {
  const a = await askOk(d, { lfeed: 'log' });
  const list = (Array.isArray(a.rows) ? a.rows : []) as J[];
  if (list.length >= 100) r.notes.push('Apps Script gave 100 rows, the most lfeed:log ever shows: older rows stay in the old "Sent" sheet');
  const oldest = list.slice().reverse().map(feedCells);
  const times = timesOf(i => oldest[i]![0], oldest.length, (d.now ?? Date.now)(), r.notes);
  const keys = keysOf('LFEED_SENT', oldest);
  await putChanges(d, r, oldest.map((row, i) => ({
    log: 'LFEED_SENT', kind: 'feed', row, brand: String(row[2] ?? ''), sku: String(row[10] ?? '').split(', ')[0] || undefined,
    who: String(row[1] ?? ''), status: String(row[8] ?? '').slice(0, 200), feedId: String(row[9] ?? ''),
    sentAt: times[i]!, copyKey: keys[i]!,
  })));
}

/* ------------------------------------------------------------------ the kept answers and the house style */

async function needFile(d: CopyDeps, r: PartResult, file: FileRead, name: string): Promise<string | null> {
  const text = await file(name);
  if (text == null) { r.status = 'skipped'; r.missing = [`${d.fromDir.replace(/\/$/, '')}/${name} (exported by hand: docs/runbook.md)`]; }
  return text;
}

async function saiKeep(d: CopyDeps, r: PartResult, file: FileRead) {
  const text = await needFile(d, r, file, COPY_FILES.sai);
  if (text == null) return;
  let all: J;
  try { all = JSON.parse(text.trim() || '{}') as J; } catch { throw new Error(COPY_FILES.sai + ' is not JSON (paste the value of SAI_KEEP exactly)'); }
  if (!all || typeof all !== 'object' || Array.isArray(all)) throw new Error(COPY_FILES.sai + ' is not a JSON object');
  const here = await d.aiSaved!.all('sales_insight');
  for (const [key, v] of Object.entries(all)) {
    r.found++;
    const h = here[key] as J | undefined;
    if (h && JSON.stringify(h) === JSON.stringify(v)) { r.there++; continue; }
    if (h && ms(h.at) > ms((v as J)?.at)) { r.kept++; r.notes.push(`${key}: a newer answer is here, kept`); continue; }
    if (!d.dryRun) await d.aiSaved!.put('sales_insight', key, v);
    r.added++;
  }
  if (!r.found) r.notes.push('SAI_KEEP was empty');
}

/** Writes one Listing-cache tab, unless it is the same, or another job here wrote it (then it is kept). */
async function putLm(d: CopyDeps, r: PartResult, name: string, value: unknown) {
  r.found = 1;
  const doc = (await d.docs!.list('lm')).find(x => x.name === name);
  if (doc && doc.job !== COPY_ONCE_JOB) { r.kept = 1; r.notes.push(`${name} was written here by ${doc.job ?? 'another job'}: kept`); return; }
  if (doc && JSON.stringify(await d.docs!.read('lm', name)) === JSON.stringify(value)) { r.there = 1; return; }
  if (!d.dryRun) await d.docs!.write('lm', name, value, { job: COPY_ONCE_JOB });
  r.added = 1;
}

async function style(d: CopyDeps, r: PartResult) {
  const a = await askOk(d, { ai: 'ask', task: 'style_get' });
  const tab = a.style as J | undefined;
  const learnt = tab && typeof tab === 'object' && (Object.keys(tab).some(k => k !== 'guides') || Object.keys((tab.guides as J) ?? {}).length);
  if (!learnt) { r.notes.push('no house style learnt in Apps Script'); return; }
  const l = a.learning as J | null;
  if (l && !l.finished && !l.stopped) r.notes.push('WARNING: a style learning is still running in Apps Script (it must not be at switch time)');
  await putLm(d, r, 'lmAiStyle', tab);
}

async function styleWork(d: CopyDeps, r: PartResult, file: FileRead) {
  const text = await needFile(d, r, file, COPY_FILES.stylework);
  if (text == null) return;
  // lmGet_: column A's cells joined, each without one leading '
  const s = parseCsv(text).map(row => String(row[0] ?? '').replace(/^'/, '')).join('');
  if (!s.trim()) { r.notes.push(COPY_FILES.stylework + ' is empty'); return; }
  let v: unknown;
  try { v = JSON.parse(s); } catch { throw new Error(COPY_FILES.stylework + ': the cells do not join into JSON (download the lmAiStyleWork tab itself)'); }
  await putLm(d, r, 'lmAiStyleWork', v);
}

/* ------------------------------------------------------------------ the AI log and this month's spend */

const AI_LOG_HEAD = ['time', 'route', 'model', 'input tokens', 'output tokens', 'cache read', 'cache write', 'US$', 'who', 'result'];

interface ParsedLog { rows: CopiedAiCall[]; unreadable: number }

/** "2026-12-09 10:00:00", "2026-12-09T10:00:00", "9/12/2026 10:00:00" (dmy) or "12/9/2026 10:00:00" (mdy) → its parts. */
function dateParts(s: string, order: 'dmy' | 'mdy' | null): number[] | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
  if (m) return [+m[1]!, +m[2]!, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0)];
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
  if (!m || !order) return null;
  const [a, b] = [+m[1]!, +m[2]!];
  return [+m[3]!, order === 'dmy' ? b : a, order === 'dmy' ? a : b, +m[4]!, +m[5]!, +(m[6] ?? 0)];
}

/** d/M or M/d? From a day over 12 in the file; else the --dates the person gave; else it cannot tell. */
function slashOrder(times: string[], given?: 'dmy' | 'mdy'): 'dmy' | 'mdy' | null | 'none' {
  const slash = times.map(t => /^(\d{1,2})\/(\d{1,2})\/\d{4}/.exec(t.trim())).filter((m): m is RegExpExecArray => !!m);
  if (!slash.length) return 'none';
  const dmy = slash.some(m => +m[1]! > 12), mdy = slash.some(m => +m[2]! > 12);
  if (dmy && mdy) throw new Error('the AI log\'s dates are written both d/M and M/d: export it again');
  if (dmy) return 'dmy';
  if (mdy) return 'mdy';
  return given ?? null;
}

function parseAiLog(text: string, d: CopyDeps): ParsedLog {
  const all = parseCsv(text).filter(row => row.some(c => c.trim() !== ''));
  if (!all.length) return { rows: [], unreadable: 0 };
  const head = all[0]!.map(c => c.trim().toLowerCase());
  if (head.slice(0, AI_LOG_HEAD.length).join('|') !== AI_LOG_HEAD.map(c => c.toLowerCase()).join('|'))
    throw new Error(COPY_FILES.ailog + ' is not the "AI log" tab (its first row is: ' + all[0]!.slice(0, 10).join(', ').slice(0, 120) + ')');
  const body = all.slice(1);
  const order = slashOrder(body.map(row => row[0] ?? ''), d.dates);
  if (order === null) throw new Error('the AI log\'s dates could be d/M/yyyy or M/d/yyyy: run again with --dates dmy or --dates mdy');
  let unreadable = 0;
  const keys = keysOf('AILOG', body);
  const rows: CopiedAiCall[] = [];
  body.forEach((c, i) => {
    const p = dateParts(c[0] ?? '', order === 'none' ? null : order);
    if (!p) { unreadable++; return; }
    const [y, mo, da, h, mi, se] = p as [number, number, number, number, number, number];
    const day = `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
    const at = new Date(startOfDayUtc(d.tz, day).getTime() + ((h * 60 + mi) * 60 + se) * 1000);
    if (Number.isNaN(at.getTime())) { unreadable++; return; }
    const route = c[1] ?? '', who = c[8] ?? '', result = c[9] ?? '';
    const b = /\b(SP|CPC|ALL)\b/.exec(route)?.[1] ?? /^page \((SP|CPC)\b/.exec(who)?.[1] ?? null;
    const num = (v: string | undefined) => Number(String(v ?? '').replace(/,/g, '')) || 0;
    rows.push({
      at: at.toISOString(), route, model: c[2] ?? '', brand: b,
      user_email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(who.trim()) ? who.trim().toLowerCase() : null, who: who || null,
      in_tokens: num(c[3]), out_tokens: num(c[4]), cache_tokens: num(c[5]), cache_write_tokens: num(c[6]),
      usd: num(String(c[7] ?? '').replace(/^\$/, '')), ok: result.trim() === 'ok', note: result, copy_key: keys[i]!,
    });
  });
  return { rows, unreadable };
}

async function aiLog(d: CopyDeps, r: PartResult, file: FileRead) {
  const text = await needFile(d, r, file, COPY_FILES.ailog);
  if (text == null) return;
  const p = parseAiLog(text, d);
  r.found = p.rows.length;
  if (p.unreadable) r.notes.push(`${p.unreadable} row(s) without a time that could be read: left out`);
  if (!p.rows.length) { r.notes.push('the AI log was empty'); return; }
  const have = await d.aiCalls!.copyKeys();
  const fresh = p.rows.filter(x => !have.has(x.copy_key));
  r.there = p.rows.length - fresh.length;
  r.added = d.dryRun ? fresh.length : await d.aiCalls!.copyIn(fresh, 'keep');
}

/** The month (script time zone) as AI_USAGE_<yyyyMM> and its first moment. */
export function monthOf(nowMs: number, tz: string): { key: string; start: string } {
  const day = dayIn(tz, new Date(nowMs));
  return { key: 'AI_USAGE_' + day.slice(0, 7).replace('-', ''), start: startOfDayUtc(tz, day.slice(0, 7) + '-01').toISOString() };
}

async function usage(d: CopyDeps, r: PartResult, file: FileRead) {
  const a = await askOk(d, { ai: 'ask', task: 'status' });
  const monthUsd = Number(a.monthUsd) || 0;
  const m = monthOf((d.now ?? Date.now)(), d.tz);
  const text = await file(COPY_FILES.ailog);
  let logged = 0;
  if (text == null) r.notes.push(`${COPY_FILES.ailog} is not there: the opening row is the whole month's spend`);
  else for (const x of parseAiLog(text, d).rows) if (x.at >= m.start) logged += x.usd;
  const usd = round4(monthUsd - logged);
  const key = m.key + ':opening';
  r.found = 1;
  r.notes.push(`${m.key} in Apps Script $${monthUsd}; this month's copied AI log rows $${round4(logged)}; opening row $${Math.max(0, usd)}`);
  const have = await d.aiCalls!.copyKeys();
  if (usd <= 0 && !have.has(key)) { r.notes.push('nothing to carry over'); r.found = 0; return; }
  const row: CopiedAiCall = {
    at: m.start, route: 'opening balance', model: '', brand: null, user_email: null, who: 'copy-once',
    in_tokens: 0, out_tokens: 0, cache_tokens: 0, cache_write_tokens: 0, usd: Math.max(0, usd), ok: true,
    note: `${m.key} carried over from Apps Script ($${monthUsd}), less this month's copied AI log rows ($${round4(logged)})`, copy_key: key,
  };
  if (!d.dryRun) await d.aiCalls!.copyIn([row], 'replace');
  if (have.has(key)) r.there = 1; else r.added = 1;
  if (have.has(key) && !d.dryRun) r.notes.push('the opening row was worked out again');
}

/* ------------------------------------------------------------------ the reimbursement screens' Firestore data */

/** The page's rbUploadsLoad: per brand_report, chunk 0 and the chunks of the SAME upload with n < of; all there, or none. */
export function wholeUploads(docs: { id: string; data: J }[], notes: string[]): ReimbUploadPart[][] {
  const by = new Map<string, { id: string; data: J }[]>();
  for (const x of docs) { const k = String(x.data.brand) + '_' + String(x.data.report); by.set(k, [...(by.get(k) ?? []), x]); }
  const out: ReimbUploadPart[][] = [];
  for (const [key, list] of by) {
    const head = list.find(p => p.data.n === 0);
    if (!head) { notes.push(`${key}: no chunk 0, left out`); continue; }
    const of = Number(head.data.of);
    const parts = list.filter(p => p.data.uploadedAt === head.data.uploadedAt && Number(p.data.n) < of).sort((a, z) => Number(a.data.n) - Number(z.data.n));
    if (parts.length !== of) { notes.push(`${key}: ${parts.length} of ${of} chunks (an upload broken off): left out`); continue; }
    out.push(parts.map(p => ({
      id: p.id, key, part: Number(p.data.n), brand: String(head.data.brand), report: String(head.data.report), parts: of,
      uploaded_ms: Number(head.data.uploadedAt), rows: (p.data.rows as unknown[]) ?? [],
      trail: p.data.n === 0 ? (head.data.trail ?? []) : null, meta: p.data.n === 0 ? (head.data.meta ?? {}) : null,
    })));
  }
  return out;
}

async function reimbData(d: CopyDeps, r: PartResult) {
  const docs = await listDocuments(d.firestore!, 'reimbData');
  const uploads = wholeUploads(docs, r.notes);
  const here = await d.reimb!.uploadStamps();
  for (const parts of uploads) {
    const p0 = parts[0]!, h = here.get(p0.key);
    r.found++;
    if (h === p0.uploaded_ms) { r.there++; continue; }
    if (h != null && h > p0.uploaded_ms) { r.kept++; r.notes.push(`${p0.key}: a newer upload is here, kept`); continue; }
    if (!d.dryRun) await d.reimb!.putUpload(parts);
    r.added++;
    r.notes.push(`${p0.key}: ${parts.reduce((s, p) => s + p.rows.length, 0)} rows in ${parts.length} part(s)`);
  }
  if (!docs.length) r.notes.push('nothing in Firestore reimbData');
}

async function reimbCases(d: CopyDeps, r: PartResult) {
  const docs = await listDocuments(d.firestore!, 'reimbCases');
  const here = await d.reimb!.caseStamps();
  const write: ReimbCaseRow[] = [];
  for (const x of docs) {
    r.found++;
    const up = Number.isFinite(Number(x.data.up)) && x.data.up != null ? Number(x.data.up) : null;
    if (here.has(x.id)) {
      const h = here.get(x.id) ?? 0;
      if (h === (up ?? 0)) { r.there++; continue; }
      if (h > (up ?? 0)) { r.kept++; r.notes.push(`${x.id}: a newer record is here, kept`); continue; }
    }
    const s = (k: string) => (x.data[k] == null ? null : String(x.data[k]));
    write.push({ id: x.id, brand: s('brand'), type: s('type'), item_key: s('itemKey'), status: s('status'), up_ms: up, data: x.data });
  }
  r.added = write.length;
  if (!d.dryRun && write.length) await d.reimb!.putCases(write);
  if (!docs.length) r.notes.push('nothing in Firestore reimbCases');
}

/* ------------------------------------------------------------------ the old ad history (19 Dec 2026, Fill from Amazon) */

/** matchAds, adsDay, monthAds from old Sellora, merged into Sellora's (core/jobs/ad-history.ts). found / added / there / kept
 *  count day (month) × ad type cells; the notes say how far back each one goes now. */
async function adHistory(d: CopyDeps, r: PartResult) {
  const list = await d.docs!.list('main');
  for (const name of AD_HISTORY) {
    const a = await askAppsScript(d.ask!, { cache: name }) as J;
    if (a.ok !== true) {
      if (/^nothing cached for /.test(String(a.error ?? ''))) { r.notes.push(`${name}: nothing in old Sellora`); continue; }
      throw new Error(`Apps Script answered for ${name}: ` + String(a.error ?? JSON.stringify(a)).slice(0, 200));
    }
    const doc = list.find(x => x.name === name);
    const here = doc ? await d.docs!.read('main', name) : null;
    const m = mergeAdHistory(name, a.data, here, doc?.job ?? null, [MIRROR_JOB, COPY_ONCE_JOB]);
    r.found += m.found; r.added += m.added; r.there += m.there; r.kept += m.kept;
    if (m.changed && !d.dryRun) await d.docs!.write('main', name, m.value, { job: m.ours ? doc!.job! : COPY_ONCE_JOB });
    r.notes.push(`${name}: ${m.changed ? (d.dryRun ? 'would write' : 'written') : 'nothing new'} (old ${m.found} cells: added ${m.added}, same ${m.there}, Sellora's kept ${m.kept})`);
    for (const s of m.span) r.notes.push('  ' + s);
  }
}
