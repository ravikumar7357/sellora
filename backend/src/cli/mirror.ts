/* npm run mirror — copy every cache from old Apps Script (?cache=) into Sellora's cache_doc, once, now.
 * The same job the server runs every 15 minutes when TIMERS = 1 (core/jobs/cache-mirror.ts): one job_runs row, and it
 * never runs while another copy of it is running (its lease).
 * OFF WHEN FILL_FROM_AMAZON = 1 (19 Dec 2026, core/jobs/fill.ts): it refuses, exit 2 — it would put old Sellora's copies over
 * what Sellora read from Amazon itself. The server never plans it any more.
 * Settings come from .env (names only are ever printed). Missing names → listed, nothing done, exit 2.
 * Exit 0 = done (some names may be empty: that is Apps Script having nothing cached yet), 1 = the run failed. */
import { loadConfig, ConfigError } from '../core/config/env.ts';
import { createServices } from '../core/services.ts';
import { createLogger } from '../core/lib/logger.ts';
import { cacheMirrorJob } from '../core/jobs/jobs.ts';
import { fillOn } from '../core/jobs/fill.ts';

async function main(): Promise<number> {
  let config;
  try { config = loadConfig(); } catch (e) { console.error(e instanceof ConfigError ? e.message : String(e)); return 2; }
  const logger = createLogger(config.LOG_LEVEL === 'silent' ? 'info' : config.LOG_LEVEL);
  if (fillOn(config)) {
    console.error('The cache mirror is off: FILL_FROM_AMAZON=1, Sellora fills its caches from Amazon itself (docs/runbook.md "Fill from Amazon"). Nothing copied.');
    return 2;
  }
  const s = createServices(config, { logger });
  const job = cacheMirrorJob(s);
  if ('skipped' in job) {
    console.error('The cache mirror cannot run: not set: ' + job.missing.join(', ') + ' (put them in .env).');
    return 2;
  }
  console.log('Copying every cache from Apps Script into cache_doc… (read-only on Apps Script; no Amazon call)');
  const run = await s.runner.runJob(job.name, job.run, job);
  const d = (run.details ?? {}) as { nothing?: string[]; failed?: Record<string, string>; skipped?: string[] };
  console.log(`status: ${run.status}`
    + (run.status === 'ok' ? ` · copied ${run.rows} · empty in Apps Script ${d.nothing?.length ?? 0} · skipped ${d.skipped?.length ?? 0}` : '')
    + (run.error ? ` · ${run.error}` : ''));
  for (const [name, err] of Object.entries(d.failed ?? {})) console.log(`  failed ${name}: ${err}`);
  return run.status === 'ok' || run.status === 'kept_old' ? 0 : run.status === 'skipped' ? 0 : 1;
}

main().then(code => process.exit(code), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
