/* THE DATABASE: Supabase (Postgres), schema "sellora" (supabase/migrations 0001, 0002) — Sellora's own Supabase project.
 * The server key never leaves the backend. Without SUPABASE_URL + SUPABASE_SERVICE_KEY the backend still starts; createDb
 * then answers null and anything that needs the database says which names are missing (core/services.ts).
 * `fetch` is for tests only: they pass a fake, so no test reaches a real database. */
import { createClient } from '@supabase/supabase-js';
import type { Config } from '../config/env.ts';

export const DB_SCHEMA = 'sellora';

export function createDb(cfg: Pick<Config, 'SUPABASE_URL' | 'SUPABASE_SERVICE_KEY'>, opts: { fetch?: typeof fetch } = {}) {
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_SERVICE_KEY) return null;
  return createClient(cfg.SUPABASE_URL, cfg.SUPABASE_SERVICE_KEY, {
    db: { schema: DB_SCHEMA },
    auth: { persistSession: false, autoRefreshToken: false },
    ...(opts.fetch ? { global: { fetch: opts.fetch } } : {}),
  });
}

export type Db = NonNullable<ReturnType<typeof createDb>>;
