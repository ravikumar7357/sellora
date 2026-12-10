/* npm run job-runs — THE job_runs TRIM BY HAND (core/jobs/job-runs-trim.ts). Run it ON THE DROPLET: `sellora job-runs …`.
 *
 *   npm run job-runs -- trim --dry-run        count the rows that would be deleted; nothing is deleted, no row is written
 *   npm run job-runs -- trim                  delete finished rows older than JOB_RUNS_KEEP_DAYS days (not set = 30)
 *   npm run job-runs -- trim --days 60        … older than 60 days, this once (a whole number, 7 or more)
 * Never deleted: a row that is still running; the newest row of each job. The same job the server runs every day at 03:00
 * (India) when TIMERS = 1: one job_runs row, and it never runs while another copy of it is running (its lease).
 * No Amazon call. Missing names → listed, nothing done, exit 2. Exit 0 = done, 1 = the run failed. */
import { loadConfig, ConfigError } from '../core/config/env.ts';
import { createServices } from '../core/services.ts';
import { createLogger } from '../core/lib/logger.ts';
import { jobRunsByHand } from '../core/jobs/job-runs-trim.ts';

async function main(): Promise<number> {
  let config;
  try { config = loadConfig(); } catch (e) { console.error(e instanceof ConfigError ? e.message : String(e)); return 2; }
  const logger = createLogger(config.LOG_LEVEL === 'silent' ? 'info' : config.LOG_LEVEL);
  const s = createServices(config, { logger });
  return jobRunsByHand(s, process.argv.slice(2), { out: line => console.log(line) }, logger);
}

main().then(code => process.exit(code), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
