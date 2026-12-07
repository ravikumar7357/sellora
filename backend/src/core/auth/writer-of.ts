/* WHO IS WRITING — the port of Code.gs writerOf_(idToken), the same checks in the same order:
 *
 *   1. no token                              → { why: 'no token sent' }
 *   2. FIREBASE_WEB_KEY not set              → { why: 'FIREBASE_WEB_KEY not set' }
 *   3. Google's accounts:lookup with that key → the token's email, or { why: 'token not accepted (<status>)' }
 *   4. Firestore perms/<email>, read WITH THE PERSON'S OWN TOKEN (so this backend holds no database key):
 *        200 → { email }    otherwise → { why: '<email> has no rights on record (<status>)' }
 *      Code.gs also accepts one owner email without a perms record; here that list is the setting AUTH_ALWAYS_ALLOW.
 *   5. anything throws                       → { why: 'check failed: …' }
 * Each answer is kept 10 minutes per token (by its SHA-256, never the token itself), so a burst of saves costs one check. */
import { createHash } from 'node:crypto';

export interface Writer { email?: string; why?: string }

export interface WriterOfOptions {
  webKey: string | undefined;
  projectId: string;
  alwaysAllow?: string[];
  fetch?: typeof fetch;
  now?: () => number;
  ttlMs?: number;
}

export function createWriterOf(opts: WriterOfOptions): (idToken: unknown) => Promise<Writer> {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const ttl = opts.ttlMs ?? 600_000;
  const allow = new Set((opts.alwaysAllow ?? []).map(e => e.trim().toLowerCase()).filter(Boolean));
  const cache = new Map<string, { at: number; who: Writer }>();

  return async function writerOf(idToken: unknown): Promise<Writer> {
    const token = String(idToken ?? '');
    if (!token) return { why: 'no token sent' };
    if (!opts.webKey) return { why: 'FIREBASE_WEB_KEY not set' };
    const ck = createHash('sha256').update(token).digest('base64url').slice(0, 40);
    const hit = cache.get(ck);
    if (hit && now() - hit.at < ttl) return hit.who;

    let who: Writer;
    try {
      const r = await doFetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(opts.webKey), {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: token }),
      });
      const users = r.status === 200 ? ((await r.json()) as { users?: { email?: string }[] }).users ?? [] : [];
      const email = String(users[0]?.email ?? '').toLowerCase();
      if (!email) who = { why: `token not accepted (${r.status})` };
      else {
        const f = await doFetch(`https://firestore.googleapis.com/v1/projects/${opts.projectId}/databases/(default)/documents/perms/`
          + encodeURIComponent(email), { headers: { Authorization: 'Bearer ' + token } });
        who = f.status === 200 || allow.has(email) ? { email } : { why: `${email} has no rights on record (${f.status})` };
      }
    } catch (e) {
      who = { why: 'check failed: ' + String(e instanceof Error ? e.message : e).slice(0, 80) };
    }
    cache.set(ck, { at: now(), who });
    if (cache.size > 5000) cache.delete(cache.keys().next().value!);
    return who;
  };
}
