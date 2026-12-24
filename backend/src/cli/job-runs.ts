/* npm run job-runs — THE job_runs TRIM BY HAND (core/jobs/job-runs-trim.ts). Run it ON THE DROPLET: `sellora job-runs …`.
 *
 *   npm run job-runs -- trim --dry-run        count the rows that would be deleted; nothing is deleted, no row is written
 *   npm run job-runs -- trim                  delete finished rows older than JOB_RUNS_KEEP_DAYS days (not set = 30)
 *   npm run job-runs -- trim --days 60        … older than 60 days, this once (a whole number, 7 or more)
 * Never deleted: a row that is still running; the newest row of each job. The same job the server runs every day at 03:00
 * (India) when TIMERS = 1: one job_runs row, and it never runs while another copy of it is running (its lease).
 * No Amazon call. Missing names → listed, nothing done, exit 2. Exit 0 = done, 1 = the run failed.
 *
 *   npm run job-runs -- mail-test             A TEST OF THE MAIL THAT TELLS A JOB FAILED (core/jobs/job-mails.ts): a made-up job fails twice, two
 *                                             mails go to ALERT_TO. Only with JOB_MAILS=1. No real job, no table, no Amazon call. Exit 0 = both
 *                                             were handed to the mail service, 1 = a mail could not go (it says why), 2 = switched off or not set up */
import { loadConfig, ConfigError } from '../core/config/env.ts';
import { createServices } from '../core/services.ts';
import { createLogger } from '../core/lib/logger.ts';
import { jobRunsByHand } from '../core/jobs/job-runs-trim.ts';
import { mailTestByHand, MAIL_TEST_WORD } from '../core/jobs/job-mails.ts';

async function main(): Promise<number> {
  let config;
  try { config = loadConfig(); } catch (e) { console.error(e instanceof ConfigError ? e.message : String(e)); return 2; }
  const args = process.argv.slice(2), io = { out: (line: string) => console.log(line) };
  if (args[0] === MAIL_TEST_WORD) {
    if (args.length > 1) { io.out('job-runs ' + MAIL_TEST_WORD + ' takes no other word'); return 2; }
    return mailTestByHand(createServices(config), io);     // it says everything itself: no log lines in between
  }
  const logger = createLogger(config.LOG_LEVEL === 'silent' ? 'info' : config.LOG_LEVEL);
  const s = createServices(config, { logger });
  return jobRunsByHand(s, args, io, logger);
}

main().then(code => process.exit(code), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
