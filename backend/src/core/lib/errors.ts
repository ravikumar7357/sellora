/* Errors with an HTTP status and a body the apps already understand: { ok: false, error }.
 * Apps Script answers every failure with HTTP 200 and ok:false; the pages read `ok`, never the status. The new backend
 * keeps that for every ported route. The one exception is a route that is not ported yet: 501, so it can never be
 * mistaken for a real answer. */

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(message: string, opts: { status?: number; code?: string; cause?: unknown } = {}) {
    super(message, opts.cause === undefined ? undefined : { cause: opts.cause });
    this.name = 'AppError';
    this.status = opts.status ?? 200;
    this.code = opts.code ?? 'error';
  }
}

/** A route, Amazon call or job that exists in Apps Script but is not built here yet. */
export class NotPortedError extends AppError {
  constructor(what = 'not ported yet') {
    super(what, { status: 501, code: 'not_ported' });
    this.name = 'NotPortedError';
  }
}

export const NOT_PORTED_BODY = Object.freeze({ ok: false as const, error: 'not ported yet' });

/** The answer body for any error. Messages are cut like Apps Script's (300 characters). */
export function errorBody(err: unknown, max = 300): { ok: false; error: string } {
  const msg = err instanceof Error ? err.message : String(err);
  return { ok: false, error: msg.slice(0, max) };
}

export function statusOf(err: unknown): number {
  return err instanceof AppError ? err.status : 200;
}
