/* npm run erp-copy — copy the ERP's orders, catalog and stock into Sellora's tables, once, now (run it ON THE DROPLET,
 * where the settings are). The same job the server runs every hour when TIMERS = 1 (core/jobs/erp-copy.ts): one job_runs
 * row, and it never runs while another copy of it is running (its lease). Read-only on the ERP, through the ERP team's
 * endpoint (ERP_SYNC_URL + ERP_SYNC_TOKEN; GET only); no Amazon call.
 *   npm run erp-copy              only the months / catalogs / stock that changed since the last copy
 *   npm run erp-copy -- --full    everything (the first copy, or after a doubt)
 * Missing or unusable names → listed, nothing done, exit 2. Exit 0 = done (ok, kept_old or skipped), 1 = the run failed. */
import { loadConfig, ConfigError } from '../core/config/env.ts';
import { createServices } from '../core/services.ts';
import { createLogger } from '../core/lib/logger.ts';
import { erpCopyJob } from '../core/jobs/jobs.ts';

async function main(): Promise<number> {
  let config;
  try { config = loadConfig(); } catch (e) { console.error(e instanceof ConfigError ? e.message : String(e)); return 2; }
  const logger = createLogger(config.LOG_LEVEL === 'silent' ? 'info' : config.LOG_LEVEL);
  const s = createServices(config, { logger });
  const full = process.argv.includes('--full');
  const job = erpCopyJob(s, { full });
  if ('skipped' in job) {
    console.error('The orders, catalog + stock copy cannot run: not set: ' + job.missing.join(', ') + ' (they live in the droplet\'s environment).');
    return 2;
  }
  const c = s.config;
  console.log(`Copying orders (${c.ORDERS_SOURCE}), catalog (${c.CATALOG_SOURCE}) and stock (${c.STOCK_SOURCE}) into Sellora${full ? ' (everything)' : ' (only what changed)'}… read-only on every source`);
  const run = await s.runner.runJob(job.name, job.run, job);
  console.log(`status: ${run.status} · rows written ${run.rows ?? 0}` + (run.error ? ` · ${run.error}` : ''));
  for (const [part, d] of Object.entries(run.details ?? {})) if (d && typeof d === 'object') console.log(`  ${part}: ${JSON.stringify(d)}`);
  return run.status === 'failed' ? 1 : 0;
}

main().then(code => process.exit(code), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
