/* The change log module (owner: Vansh; NEW 21 Dec 2026, no Apps Script original): the "Change Log" tab of the manager's sheet,
 * kept in Sellora's own Supabase (sellora.change_log, migration 0012) through core's store (core/db/change-log.ts). People add,
 * edit and delete rows from Sales → Parent Listing Review → Change log. Nothing here talks to Amazon or to Firebase.
 *
 *   GET  ?route=chlog:list[&brand=SP|CPC]          → { ok, rows }            (newest change date first)
 *   POST ?route=chlog:add     { change }           → { ok, row }
 *   POST ?route=chlog:edit    { id, change }       → { ok, row }             (only the fields given change)
 *   POST ?route=chlog:delete  { id }               → { ok, id }
 * Table not made yet (0012 not run) or no database settings → { ok:false, setup:false, error: CHLOG_NOT_SET_UP }: the page shows
 * "Change log not set up yet", not an error. Every other refusal is { ok:false, error } in plain words. */
import type { RouteContext, RouteHandler } from '../../core/router/registry.ts';
import { CHANGE_STATUSES, CHANGE_TYPES, ChangeLogMissing, type ChangeIn, type ChangeLogStore } from '../../core/db/change-log.ts';

export const CHLOG_NOT_SET_UP = 'Change log not set up yet: migration 0012_change_log.sql has not been run on Supabase.';
const ASIN = /^[A-Z0-9]{10}$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MAX = { what: 2000, why: 2000, notes: 4000 };

type Out = { ok: true; [k: string]: unknown } | { ok: false; error: string; setup?: false };
const no = (error: string): Out => ({ ok: false, error });
const text = (v: unknown) => (v == null ? '' : String(v)).trim();
const realDay = (d: string) => DAY.test(d) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;

/** A change from the page, checked; whole = every required field must be there (add), else only the ones given (edit). */
export function chlogCheck_(raw: unknown, whole: boolean): { ok: true; c: Partial<ChangeIn> } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Missing parameter: change.' };
  const r = raw as Record<string, unknown>, c: Partial<ChangeIn> = {};
  const has = (k: string) => r[k] !== undefined;
  if (whole || has('brand')) {
    const b = text(r.brand).toUpperCase();
    if (!b) return { ok: false, error: 'Missing parameter: brand.' };
    if (b !== 'SP' && b !== 'CPC') return { ok: false, error: 'Brand must be SP (Ridhi) or CPC, not "' + b.slice(0, 20) + '".' };
    c.brand = b;
  }
  if (whole || has('asin')) {
    const a = text(r.asin).toUpperCase();
    if (!a) return { ok: false, error: 'Missing parameter: asin.' };
    if (!ASIN.test(a)) return { ok: false, error: 'That is not an ASIN: "' + a.slice(0, 20) + '".' };
    c.asin = a;
  }
  if (has('parent_asin')) {
    const p = text(r.parent_asin).toUpperCase();
    if (p && !ASIN.test(p)) return { ok: false, error: 'The parent is not an ASIN: "' + p.slice(0, 20) + '".' };
    c.parent_asin = p || null;
  } else if (whole) c.parent_asin = null;
  if (whole || has('change_date')) {
    const d = text(r.change_date);
    if (!d) return { ok: false, error: 'Missing parameter: change_date.' };
    if (!realDay(d)) return { ok: false, error: 'The date must be a real day written yyyy-MM-dd, not "' + d.slice(0, 20) + '".' };
    c.change_date = d;
  }
  if (whole || has('change_type')) {
    const t = text(r.change_type);
    if (!t) return { ok: false, error: 'Missing parameter: change_type.' };
    if (!(CHANGE_TYPES as readonly string[]).includes(t)) return { ok: false, error: 'Change type must be one of: ' + CHANGE_TYPES.join(', ') + '.' };
    c.change_type = t as ChangeIn['change_type'];
  }
  if (whole || has('what')) {
    const w = text(r.what);
    if (!w) return { ok: false, error: 'Missing parameter: what (what changed).' };
    if (w.length > MAX.what) return { ok: false, error: '"What changed" is too long (' + w.length + ' characters, at most ' + MAX.what + ').' };
    c.what = w;
  }
  for (const k of ['why', 'notes'] as const) {
    if (!has(k)) { if (whole) c[k] = null; continue; }
    const v = text(r[k]);
    if (v.length > MAX[k]) return { ok: false, error: '"' + k + '" is too long (' + v.length + ' characters, at most ' + MAX[k] + ').' };
    c[k] = v || null;
  }
  if (whole || has('status')) {
    const s = text(r.status) || (whole ? 'Planned' : '');
    if (!(CHANGE_STATUSES as readonly string[]).includes(s)) return { ok: false, error: 'Status must be one of: ' + CHANGE_STATUSES.join(', ') + '.' };
    c.status = s as ChangeIn['status'];
  }
  if (!whole && !Object.keys(c).length) return { ok: false, error: 'Nothing to change.' };
  return { ok: true, c };
}

/** Runs a store call; a table that is not there (or no database) is "not set up yet". */
async function withStore(store: ChangeLogStore | null, run: (s: ChangeLogStore) => Promise<Out>): Promise<Out> {
  if (!store) return { ok: false, setup: false, error: CHLOG_NOT_SET_UP };
  try { return await run(store); }
  catch (e) {
    if (e instanceof ChangeLogMissing) return { ok: false, setup: false, error: CHLOG_NOT_SET_UP };
    return no('Could not reach the change log: ' + ((e as Error).message || String(e)));
  }
}
const idOf = (v: unknown) => text(v);

export async function chlogList_(store: ChangeLogStore | null, q: RouteContext['query']): Promise<Out> {
  const b = text(q.brand).toUpperCase();
  if (b && b !== 'SP' && b !== 'CPC' && b !== 'ALL') return no('Brand must be SP (Ridhi), CPC or ALL, not "' + b.slice(0, 20) + '".');
  return withStore(store, async s => ({ ok: true, rows: await s.list(b === 'SP' || b === 'CPC' ? { brand: b } : {}) }));
}
export async function chlogAdd_(store: ChangeLogStore | null, body: Record<string, unknown>, by: string | null): Promise<Out> {
  const ck = chlogCheck_(body.change, true);
  if (!ck.ok) return no(ck.error);
  return withStore(store, async s => ({ ok: true, row: await s.add(ck.c as ChangeIn, by) }));
}
export async function chlogEdit_(store: ChangeLogStore | null, body: Record<string, unknown>, by: string | null): Promise<Out> {
  const id = idOf(body.id);
  if (!id) return no('Missing parameter: id.');
  const ck = chlogCheck_(body.change, false);
  if (!ck.ok) return no(ck.error);
  return withStore(store, async s => {
    const row = await s.edit(id, ck.c, by);
    return row ? { ok: true, row } : no('No change with that id (it may have been deleted).');
  });
}
export async function chlogDelete_(store: ChangeLogStore | null, body: Record<string, unknown>): Promise<Out> {
  const id = idOf(body.id);
  if (!id) return no('Missing parameter: id.');
  return withStore(store, async s => ((await s.drop(id)) ? { ok: true, id } : no('No change with that id (it may have been deleted).')));
}

const route = (key: string, run: (ctx: RouteContext) => Promise<unknown>): RouteHandler => ({ key, module: 'changelog', replaces: 'NEW — no Apps Script function', handle: run });

export const routes: RouteHandler[] = [
  route('chlog:list', c => chlogList_(c.services.changeLog, c.query)),
  route('POST chlog:add', c => chlogAdd_(c.services.changeLog, c.body, c.who?.email || null)),
  route('POST chlog:edit', c => chlogEdit_(c.services.changeLog, c.body, c.who?.email || null)),
  route('POST chlog:delete', c => chlogDelete_(c.services.changeLog, c.body)),
];

export const MODULE = { name: 'changelog', owner: 'Vansh', routes };
