/* WHO IS WRITING — one check, whoIs(token) → { email } or { why }, from the provider chosen in .env (AUTH_PROVIDER;
 * docs/providers.md). The door (POST) and the live routes call it; nothing else knows which provider it is.
 *
 *   firebase (default)  Code.gs writerOf_, ported unchanged (auth/writer-of.ts): Google says whose Firebase ID token it is,
 *                       Firestore perms/<email> says whether they may save.
 *   supabase            for after the freeze: Supabase Auth says whose access token it is (GET <SUPABASE_URL>/auth/v1/user),
 *                       sellora.perms says whether they may save (core/db/perms.ts, migration 0004). The SAME answers and
 *                       texts as the Firebase check, in the same order:
 *                         no token → 'no token sent' · setting missing → '<NAME> not set' · Auth refuses → 'token not
 *                         accepted (<status>)' · no perms row → '<email> has no rights on record (404)' · anything throws →
 *                         'check failed: …'. AUTH_ALWAYS_ALLOW and the 10-minute memory per token (its SHA-256) as well.
 *   none                local only: nobody is signed in — and the door refuses every POST
 *                       ("Saving is switched off on this backend (AUTH_PROVIDER=none)."). GETs work as before. */
import { createHash } from 'node:crypto';
import type { Config } from '../config/env.ts';
import type { PermsStore } from '../db/perms.ts';
import { createWriterOf, type Writer } from './writer-of.ts';

export type WhoIs = (token: unknown) => Promise<Writer>;

export const SAVING_OFF = 'Saving is switched off on this backend (AUTH_PROVIDER=none).';

export interface SupabaseWhoIsOptions {
  url: string | undefined;
  /** The key Supabase Auth is asked with (the backend's service key: it never leaves the backend). */
  apiKey: string | undefined;
  perms: PermsStore | null;
  alwaysAllow?: string[];
  fetch?: typeof fetch;
  now?: () => number;
  ttlMs?: number;
}

export function createSupabaseWhoIs(opts: SupabaseWhoIsOptions): WhoIs {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const ttl = opts.ttlMs ?? 600_000;
  const allow = new Set((opts.alwaysAllow ?? []).map(e => e.trim().toLowerCase()).filter(Boolean));
  const cache = new Map<string, { at: number; who: Writer }>();

  return async function whoIs(token: unknown): Promise<Writer> {
    const t = String(token ?? '');
    if (!t) return { why: 'no token sent' };
    if (!opts.url) return { why: 'SUPABASE_URL not set' };
    if (!opts.apiKey) return { why: 'SUPABASE_SERVICE_KEY not set' };
    const ck = createHash('sha256').update(t).digest('base64url').slice(0, 40);
    const hit = cache.get(ck);
    if (hit && now() - hit.at < ttl) return hit.who;

    let who: Writer;
    try {
      const r = await doFetch(opts.url.replace(/\/+$/, '') + '/auth/v1/user', { headers: { apikey: opts.apiKey, Authorization: 'Bearer ' + t } });
      const email = r.status === 200 ? String(((await r.json()) as { email?: string }).email ?? '').toLowerCase() : '';
      if (!email) who = { why: `token not accepted (${r.status})` };
      else if (allow.has(email)) who = { email };
      else if (!opts.perms) who = { why: `${email} has no rights on record (SUPABASE_URL, SUPABASE_SERVICE_KEY not set)` };
      else who = (await opts.perms.hasRights(email)) ? { email } : { why: `${email} has no rights on record (404)` };
    } catch (e) {
      who = { why: 'check failed: ' + String(e instanceof Error ? e.message : e).slice(0, 80) };
    }
    cache.set(ck, { at: now(), who });
    if (cache.size > 5000) cache.delete(cache.keys().next().value!);
    return who;
  };
}

/** The sign-in check for AUTH_PROVIDER. */
export function createWhoIs(cfg: Config, deps: { perms: PermsStore | null; fetch?: typeof fetch }): WhoIs {
  const alwaysAllow = (cfg.AUTH_ALWAYS_ALLOW ?? '').split(',');
  if (cfg.AUTH_PROVIDER === 'none') return async () => ({ why: 'sign-in is switched off (AUTH_PROVIDER=none)' });
  if (cfg.AUTH_PROVIDER === 'supabase') {
    return createSupabaseWhoIs({ url: cfg.SUPABASE_URL, apiKey: cfg.SUPABASE_SERVICE_KEY, perms: deps.perms, alwaysAllow, ...(deps.fetch ? { fetch: deps.fetch } : {}) });
  }
  return createWriterOf({ webKey: cfg.FIREBASE_WEB_KEY, projectId: cfg.FIREBASE_PROJECT_ID, alwaysAllow, ...(deps.fetch ? { fetch: deps.fetch } : {}) });
}
