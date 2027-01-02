/* Start the backend: read the settings (a bad one stops the start, naming it — never its value), say which parts are
 * skipped for missing settings (names only), listen, and — ONLY when TIMERS = 1 — start the scheduled jobs (with TIMERS = 0,
 * only the read-only ones TIMERS_ONLY names: cacheMirror, jobRunsTrim). Stop cleanly. */
import { loadConfig, describeConfig, jobMailsOn, providers, switches, timersOnlyOf, ConfigError } from './core/config/env.ts';
import { createServices } from './core/services.ts';
import { buildServer } from './server.ts';
import { createLogger } from './core/lib/logger.ts';
import { Scheduler } from './core/jobs/scheduler.ts';
import { coreJobs } from './core/jobs/jobs.ts';
import { JobMails } from './core/jobs/job-mails.ts';
import { tellSlowDown } from './core/amazon/slow-down.ts';
import { moduleJobs } from './modules/index.ts';
import { mirrorSkipOf } from './core/jobs/live.ts';
import { listenAcrossProcesses, type RealtimeLike } from './core/live/realtime.ts';

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (e) {
    console.error(e instanceof ConfigError ? e.message : String(e));
    process.exit(1);
  }
  const jobLogger = createLogger(config.LOG_LEVEL);
  /* A mail when a job fails or Amazon says "slow down" too often, behind JOB_MAILS (core/jobs/job-mails.ts). */
  let mails: JobMails | null = null;
  const services = createServices(config, { logger: jobLogger, fetch: tellSlowDown(fetch, part => void mails?.slowDown(part)) });
  mails = new JobMails(services);
  services.runner.ended = run => mails.ended(run);
  const app = await buildServer(config, { services });
  app.log.info({ settings: describeConfig(config), switches: switches(config), providers: providers(config), amazonLimiter: config.AMAZON_LIMITER }, 'settings read (names only)');
  if (!config.API_KEY) app.log.warn('API_KEY is not set: every GET will answer "API_KEY is not set on the backend." (as Code.gs does)');
  for (const [part, names] of Object.entries(services.missing)) app.log.warn({ part, notSet: names }, 'skipped until these are set');
  app.log.info({ JOB_MAILS: config.JOB_MAILS, sent: jobMailsOn(config) }, jobMailsOn(config) ? 'mails about jobs are on' : 'mails about jobs are off');

  /* Live updates from OTHER server processes (Supabase Realtime), from the first open /events connection on. */
  const db = services.db;
  if (db) services.live.listenAcrossProcesses(() => listenAcrossProcesses(db as unknown as RealtimeLike, services.live, jobLogger));
  else app.log.warn('live updates reach only the pages connected to this process: no database (SUPABASE_URL, SUPABASE_SERVICE_KEY)');

  /* The core's jobs and the modules' (batch 14: modules/index.ts moduleJobs), each left out until its settings are set. */
  const core = coreJobs(services), mods = moduleJobs(services, jobLogger);
  const jobs = [...core.jobs, ...mods.jobs], left = [...core.left, ...mods.left];
  for (const l of left) app.log.warn({ job: l.job, notSet: l.missing }, 'job left out until these are set');
  const scheduler = new Scheduler({ runner: services.runner, tz: services.session.getScriptTimeZone(), timersOn: config.TIMERS === '1', only: timersOnlyOf(config),
    mirrorSkip: mirrorSkipOf(config), lastRun: job => services.jobLog.lastStart(job), logger: jobLogger });
  scheduler.start(jobs);
  services.kick = (job, ms) => scheduler.kick(job, ms);   // kwscout:run → kws, ai learn_style → style (batch 12)

  const stop = async (signal: string) => {
    app.log.info({ signal }, 'stopping');
    scheduler.stop();
    await app.close();
    services.live.close();
    await services.amazonCalls.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop('SIGTERM'));
  process.on('SIGINT', () => void stop('SIGINT'));

  await app.listen({ host: config.HOST, port: config.PORT });
}

void main();
