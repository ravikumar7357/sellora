/* One logger for the server and the jobs (pino, JSON lines).
 *
 * NEVER LOG A SECRET. The apps send the shared key as ?key=… and the signed-in person's Firebase token as idToken, so:
 *   - every request is logged as method + path + the NAMES of its query parameters, never their values;
 *   - any field named like a secret (key, token, secret, password, authorization, cookie…) is replaced by "[hidden]"
 *     wherever it appears in a logged object. */
import { pino, type LoggerOptions, type Logger } from 'pino';

const SECRET_FIELD = /^(key|apikey|api_key|write_?key|id_?token|token|access_?token|refresh_?token|secret|client_?secret|password|authorization|cookie|service_?key)$/i;

export const REDACT_PATHS = [
  'key', 'idToken', 'token', 'secret', 'password', 'authorization',
  '*.key', '*.idToken', '*.token', '*.secret', '*.password', '*.authorization',
  'req.headers.authorization', 'req.headers.cookie', 'headers.authorization', 'headers.cookie',
];

/** A query name as it reads; one with a bad % code (e.g. "%zz") cannot be decoded and becomes "(unreadable)". */
function readName(raw: string): string {
  try { return decodeURIComponent(raw); } catch { return '(unreadable)'; }
}

/** "/exec?key=abc&lh=poll" → "/exec?key&lh" (names only). Never throws: a throw here could stop the server. */
export function safeUrl(url: string): string {
  const q = url.indexOf('?');
  if (q < 0) return url;
  const names = url.slice(q + 1).split('&').filter(Boolean).map(kv => readName(kv.split('=')[0] ?? ''));
  return url.slice(0, q) + (names.length ? '?' + names.join('&') : '');
}

/** A copy of `value` with every secret-named field hidden, at any depth. */
export function hideSecrets(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(v => hideSecrets(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = SECRET_FIELD.test(k) ? '[hidden]' : hideSecrets(v, depth + 1);
  return out;
}

export function loggerOptions(level: string): LoggerOptions {
  return {
    level,
    base: { service: 'sellora-backend' },
    redact: { paths: REDACT_PATHS, censor: '[hidden]' },
    serializers: {
      req: (req: { method?: string; url?: string; id?: string }) => ({ id: req.id, method: req.method, url: safeUrl(String(req.url ?? '')) }),
      res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
    },
  };
}

export function createLogger(level = 'info'): Logger {
  return pino(loggerOptions(level));
}

export type { Logger };
