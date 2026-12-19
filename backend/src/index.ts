/* Start the backend: read the settings (a bad one stops the start, naming it — never its value), say which parts are
 * skipped for missing settings (names only), listen, and — ONLY when TIMERS = 1 — start the scheduled jobs (which ones: core/jobs/fill.ts, FILL_FROM_AMAZON). Stop cleanly. */
import { loadConfig, describeConfig, providers, switches, ConfigError } from './core/config/env.ts';
import { createServices } from './core/services.ts';
import { buildServer } from './server.ts';
import { createLogger } from './core/lib/logger.ts';
import { Scheduler } from './core/jobs/scheduler.ts';
import { coreJobs } from './core/jobs/jobs.ts';
import { moduleJobs } from './modules/index.ts';
import { mirrorSkipOf } from './core/jobs/live.ts';
import { fillOn, planJobs } from './core/jobs/fill.ts';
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
  const services = createServices(config, { logger: jobLogger });
  const app = await buildServer(config, { services });
  app.log.info({ settings: describeConfig(config), switches: switches(config), providers: providers(config) }, 'settings read (names only)');
  if (!config.API_KEY) app.log.warn('API_KEY is not set: every GET will answer "API_KEY is not set on the backend." (as Code.gs does)');
  for (const [part, names] of Object.entries(services.missing)) app.log.warn({ part, notSet: names }, 'skipped until these are set');

  /* Live updates from OTHER server processes (Supabase Realtime), from the first open /events connection on. */
  const db = services.db;
  if (db) services.live.listenAcrossProcesses(() => listenAcrossProcesses(db as unknown as RealtimeLike, services.live, jobLogger));
  else app.log.warn('live updates reach only the pages connected to this process: no database (SUPABASE_URL, SUPABASE_SERVICE_KEY)');

  /* The core's jobs and the modules' (batch 14: modules/index.ts moduleJobs), each left out until its settings are set. */
  const core = coreJobs(services), mods = moduleJobs(services, jobLogger);
  /* FILL FROM AMAZON (core/jobs/fill.ts): with TIMERS = 1, fill mode keeps every Amazon job behind its gate (no mirror, no
   * style); otherwise the kill switch keeps only the jobs that never call Amazon. */
  const plan = planJobs([...core.jobs, ...mods.jobs], { config, props: services.props });
  const jobs = plan.jobs, left = [...core.left, ...mods.left, ...plan.left];
  for (const l of left) app.log.warn({ job: l.job, notSet: l.missing }, 'job left out until these are set');
  const scheduler = new Scheduler({ runner: services.runner, tz: services.session.getScriptTimeZone(), timersOn: config.TIMERS === '1',
    mirrorSkip: mirrorSkipOf(config), fill: fillOn(config), logger: jobLogger });
  scheduler.start(jobs);
  services.kick = (job, ms) => scheduler.kick(job, ms);   // kwscout:run → kws, ai learn_style → style (batch 12)

  const stop = async (signal: string) => {
    app.log.info({ signal }, 'stopping');
    scheduler.stop();
    await app.close();
    services.live.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop('SIGTERM'));
  process.on('SIGINT', () => void stop('SIGINT'));

  await app.listen({ host: config.HOST, port: config.PORT });
}

void main();
