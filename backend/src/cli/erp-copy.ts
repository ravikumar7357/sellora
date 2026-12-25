/* npm run erp-copy — copy the ERP's orders, catalog and stock into Sellora's tables, once, now (run it ON THE DROPLET,
 * where the settings are). The same job the server runs every hour when TIMERS = 1 (core/jobs/erp-copy.ts): one job_runs
 * row, and it never runs while another copy of it is running (its lease). Read-only on the ERP, through the ERP team's
 * endpoint (ERP_SYNC_URL + ERP_SYNC_TOKEN; GET only); no Amazon call.
 *   npm run erp-copy              only the months / catalogs / stock that changed since the last copy
 *   npm run erp-copy -- --full    everything (the first copy, or after a doubt)
 *   npm run erp-copy -- --compare 5   Sellora's own Amazon stock + catalog built now (NOTHING written) next to the tables,
 *                                     5 SKUs per brand (before switching STOCK_SOURCE / CATALOG_SOURCE to amazon)
 * Missing or unusable names → listed, nothing done, exit 2. Exit 0 = done (ok, kept_old or skipped), 1 = the run failed. */
import { loadConfig, ConfigError } from '../core/config/env.ts';
import { createServices } from '../core/services.ts';
import { createLogger } from '../core/lib/logger.ts';
import { erpCopyJob } from '../core/jobs/jobs.ts';
import { alertsGone } from '../core/jobs/alert.ts';
import type { Services } from '../core/services.ts';
import type { Brand } from '../core/amazon/types.ts';
import { amazonDeps, compareSources } from '../core/jobs/sources.ts';

async function main(): Promise<number> {
  let config;
  try { config = loadConfig(); } catch (e) { console.error(e instanceof ConfigError ? e.message : String(e)); return 2; }
  const logger = createLogger(config.LOG_LEVEL === 'silent' ? 'info' : config.LOG_LEVEL);
  const s = createServices(config, { logger });
  return run(s).finally(() => s.amazonCalls.close());   // the Amazon calls noted last are saved before the process ends
}

async function run(s: Services): Promise<number> {
  const ci = process.argv.indexOf('--compare');
  if (ci >= 0) return compare(s, Math.max(1, Math.min(50, Number(process.argv[ci + 1]) || 5)));
  const full = process.argv.includes('--full');
  const job = erpCopyJob(s, { full });
  if ('skipped' in job) {
    console.error('The orders, catalog + stock copy cannot run: not set: ' + job.missing.join(', ') + ' (they live in the droplet\'s environment).');
    return 2;
  }
  const c = s.config;
  console.log(`Copying orders (${c.ORDERS_SOURCE}), catalog (${c.CATALOG_SOURCE}) and stock (${c.STOCK_SOURCE}) into Sellora${full ? ' (everything)' : ' (only what changed)'}… read-only on every source`);
  const done = await s.runner.runJob(job.name, job.run, job);
  console.log(`status: ${done.status} · rows written ${done.rows ?? 0}` + (done.error ? ` · ${done.error}` : ''));
  for (const [part, d] of Object.entries(done.details ?? {})) if (d && typeof d === 'object') console.log(`  ${part}: ${JSON.stringify(d)}`);
  return done.status === 'failed' ? 1 : 0;
}

/** --compare [n]: Sellora's own Amazon stock + catalog, built NOW and written nowhere, next to what sellora.erp_stock /
 *  sellora.catalog hold (whichever source wrote them: repl, erp-sync): n SKUs per brand (core/erp/stock-amazon.ts). Asks
 *  Amazon only for reads; waits up to 30 minutes per brand for the two catalog reports. */
async function compare(s: Services, n: number): Promise<number> {
  const d = amazonDeps(s);
  if (!d) { console.error('The compare needs Sellora\'s database: not set: SUPABASE_URL, SUPABASE_SERVICE_KEY'); return 2; }
  const c = s.config;
  console.log(`Comparing ${n} SKUs per brand: amazon (built now, nothing written) vs the tables (now filled by STOCK_SOURCE=${c.STOCK_SOURCE}, CATALOG_SOURCE=${c.CATALOG_SOURCE})…`);
  for (const b of ['SP', 'CPC'] as Brand[]) {
    try { for (const l of await compareSources(d, b, Date.now, n, 30 * 60_000)) console.log(l); }
    catch (e) { console.log(`== ${b}: could not build from Amazon: ${String(e instanceof Error ? e.message : e).slice(0, 300)}`); }
  }
  return 0;
}

main().finally(() => alertsGone(line => console.log(line))).then(code => process.exit(code), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
