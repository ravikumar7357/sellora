/* LIVE VS LAST YEAR'S FIGURES THROUGH THIS BACKEND (17 Dec 2026) — a NEW route (no Apps Script one).
 *
 *   GET ?route=live:page[&day=yyyy-MM-dd][&days=1…800]   → page_data's own answer ({ ok, day, daily, hours, ads, … })
 *
 * WHY: the page called Supabase's page_data straight from the browser with a key in a public file, so anyone could read the
 * whole sales and ad-spend history. On new Sellora the page asks here instead (the door's API key, after sign-in) and this
 * backend calls page_data with the service role (core/db/live-figures.ts). The answer is unchanged, so the page draws the
 * same. Once old Sellora stops calling page_data itself, the anonymous right is taken away (migration 0021).
 * LIGHT: an answer of 10 days or fewer is kept for 60 seconds in this server's memory (the same figures Sellora-Backend
 * writes every 10 minutes), so many pages and people opening at once cost one database call. Read only. */
import type { LiveFiguresStore } from '../../core/db/live-figures.ts';
import type { ScriptCache } from '../../core/gas/script-cache.ts';

type J = Record<string, unknown>;
const DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const LIVE_PAGE_KEEP_S = 60;

export async function livePage(store: LiveFiguresStore | null, day: unknown, days: unknown, cache?: Pick<ScriptCache, 'get' | 'put'>): Promise<unknown> {
  const d = day == null || String(day).trim() === '' ? null : String(day).trim();
  if (d !== null && !DAY_RE.test(d)) return { ok: false, error: 'day must be yyyy-MM-dd (a Pacific day), or left out for today.' };
  const n = days == null || String(days).trim() === '' ? 800 : Math.floor(Number(days));
  if (!Number.isFinite(n) || n < 1 || n > 800) return { ok: false, error: 'days must be a whole number from 1 to 800.' };
  if (!store) return { ok: false, error: 'Sellora\'s database is not connected on this server, so the live figures cannot be read.' };
  const key = 'livepage:' + (d ?? 'today') + ':' + n;
  if (n <= 10 && cache) { const kept = cache.get(key); if (kept) return JSON.parse(kept) as J; }
  const out = await store.pageData(d, n);
  if (out == null) return { ok: false, error: 'page_data answered nothing.' };
  if (n <= 10 && cache && (out as J).ok) { try { cache.put(key, JSON.stringify(out), LIVE_PAGE_KEEP_S); } catch { /* too large: answered anyway */ } }
  return out;
}
