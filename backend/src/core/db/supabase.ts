/* THE DATABASE: Supabase (Postgres), schema "sellora" (supabase/migrations). The server key never leaves the
 * backend. Without SUPABASE_URL + SUPABASE_SERVICE_KEY the backend still starts (Step 1 needs no data); createDb then
 * answers null and anything that needs the database says so. */
import { createClient } from '@supabase/supabase-js';
import type { Config } from '../config/env.ts';

export const DB_SCHEMA = 'sellora';

export function createDb(cfg: Pick<Config, 'SUPABASE_URL' | 'SUPABASE_SERVICE_KEY'>) {
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_SERVICE_KEY) return null;
  return createClient(cfg.SUPABASE_URL, cfg.SUPABASE_SERVICE_KEY, {
    db: { schema: DB_SCHEMA },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type Db = NonNullable<ReturnType<typeof createDb>>;
