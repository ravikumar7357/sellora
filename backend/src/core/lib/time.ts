/* THE TWO CLOCKS SELLORA USES.
 *
 *   US Pacific (America/Los_Angeles) — Amazon.com's day. Every sales figure, "yesterday", "today", report windows and the
 *                                      Orders workbooks' dates are Pacific days (Code.gs ORDERS_PT). It has summer time:
 *                                      one day a year has 23 hours, one has 25.
 *   India (Asia/Kolkata, IST)        — the team's day: when a job should run, what "this morning" means. +05:30, no
 *                                      summer time.
 *
 * A "day" is always the string YYYY-MM-DD. Never use the server's own timezone (the container runs in UTC) and never add
 * 24 hours to move a Pacific day: use addDays() on the string and dayRangeUtc() for the instants. */

export const PACIFIC = 'America/Los_Angeles';
export const IST = 'Asia/Kolkata';

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

interface Wall { year: number; month: number; day: number; hour: number; minute: number; second: number }

/** The wall-clock time in `tz` at instant `at`. */
export function wallClock(tz: string, at: Date = new Date()): Wall {
  const parts: Record<string, number> = {};
  for (const p of fmt(tz).formatToParts(at)) if (p.type !== 'literal') parts[p.type] = Number(p.value);
  return { year: parts.year!, month: parts.month!, day: parts.day!, hour: parts.hour! % 24, minute: parts.minute!, second: parts.second! };
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** YYYY-MM-DD in `tz` at instant `at`. */
export function dayIn(tz: string, at: Date = new Date()): string {
  const w = wallClock(tz, at);
  return `${pad(w.year, 4)}-${pad(w.month)}-${pad(w.day)}`;
}
export const pacificDay = (at: Date = new Date()) => dayIn(PACIFIC, at);
export const istDay = (at: Date = new Date()) => dayIn(IST, at);

/** The hour 0–23 in `tz` at `at` (Amazon's hourly sales are Pacific hours). */
export const hourIn = (tz: string, at: Date = new Date()) => wallClock(tz, at).hour;

/** Minutes `tz` is ahead of UTC at instant `at` (Pacific: −480 in winter, −420 in summer; IST: +330). */
export function offsetMinutes(tz: string, at: Date = new Date()): number {
  const w = wallClock(tz, at);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
function parseDay(day: string): [number, number, number] {
  const m = DAY_RE.exec(day);
  if (!m) throw new Error(`not a day (YYYY-MM-DD): ${day}`);
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) throw new Error(`no such day: ${day}`);
  return [y, mo, d];
}

/** day ± n calendar days (no clock involved). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = parseDay(day);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** The instant a day starts in `tz` (midnight there; correct on summer-time change days). */
export function startOfDayUtc(tz: string, day: string): Date {
  const [y, m, d] = parseDay(day);
  const guess = Date.UTC(y, m - 1, d);
  // two passes: the offset at the guess can differ from the offset at the true midnight on a change day
  let t = guess - offsetMinutes(tz, new Date(guess)) * 60000;
  t = guess - offsetMinutes(tz, new Date(t)) * 60000;
  return new Date(t);
}

/** [start, end) of a day in `tz`, as instants. 24 hours long, except 23 / 25 on Pacific's change days. */
export function dayRangeUtc(tz: string, day: string): { start: Date; end: Date; hours: number } {
  const start = startOfDayUtc(tz, day), end = startOfDayUtc(tz, addDays(day, 1));
  return { start, end, hours: (end.getTime() - start.getTime()) / 3600000 };
}

/** Days from `a` to `b` inclusive, as strings. */
export function daysBetween(a: string, b: string): string[] {
  const out: string[] = [];
  for (let d = a; d <= b && out.length < 5000; d = addDays(d, 1)) out.push(d);
  return out;
}
