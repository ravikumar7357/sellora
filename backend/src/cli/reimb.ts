/* npm run reimb — build the reimbursement caches once, now (run it ON THE DROPLET, where the settings are). The same jobs the
 * server runs each night when TIMERS = 1 (modules/reimbursement/jobs.ts): one job_runs row each, never while another copy
 * of it is running (its lease). READS ONLY at Amazon (reports, inbound shipments); writes only cache_doc.
 *   npm run reimb                          all three: reimbPaid, reimbLedger, reimbInbound
 *   npm run reimb -- paid|ledger|inbound   one of them
 *   npm run reimb -- --full                the ledger and the shipments read 18 months again (the first run does anyway)
 *   npm run reimb -- --brand SP            read one brand; the other keeps its last good copy (never saved without one)
 * A report Amazon once said is not available for a marketplace is asked again here (the timer does not ask again).
 * It prints, per cache, each report's header line and row counts, the rows per brand and the bytes; over 5 MB, tell the team.
 * Missing names → listed, nothing done, exit 2. Exit 0 = every run ok or kept_old, 1 = a run failed (nothing saved). */
import { loadConfig, ConfigError } from '../core/config/env.ts';
import { createServices } from '../core/services.ts';
import { createLogger } from '../core/lib/logger.ts';
import { brandOf } from '../core/amazon/types.ts';
import { reimbJobs } from '../modules/reimbursement/jobs.ts';
import type { ReimbCache } from '../modules/reimbursement/plumbing.ts';

const WHICH: Record<string, ReimbCache> = { paid: 'reimbPaid', ledger: 'reimbLedger', inbound: 'reimbInbound' };

async function main(): Promise<number> {
  let config;
  try { config = loadConfig(); } catch (e) { console.error(e instanceof ConfigError ? e.message : String(e)); return 2; }
  const logger = createLogger(config.LOG_LEVEL === 'silent' ? 'info' : config.LOG_LEVEL);
  const s = createServices(config, { logger });
  const args = process.argv.slice(2);
  const bad = args.filter(a => !a.startsWith('--') && !WHICH[a] && a !== 'all' && args[args.indexOf(a) - 1] !== '--brand');
  if (bad.length) { console.error('Not understood: ' + bad.join(' ') + ' (use paid, ledger, inbound or all; --full; --brand SP|CPC)'); return 2; }
  const only = args.map(a => WHICH[a]).filter((x): x is ReimbCache => !!x);
  const bi = args.indexOf('--brand');
  const brands = bi >= 0 ? [brandOf(args[bi + 1])] : undefined;
  const full = args.includes('--full');
  const jobs = reimbJobs(s, logger, { ...(only.length ? { only } : {}), ...(brands ? { brands } : {}), ...(full ? { full } : {}), askAgain: true });
  let code = 0;
  for (const job of jobs) {
    if ('skipped' in job) {
      console.error(`${job.skipped} cannot run: not set: ${job.missing.join(', ')} (they live in the droplet's environment).`);
      return 2;
    }
  }
  for (const job of jobs) {
    if ('skipped' in job) continue;
    console.log(`Building ${job.name}${full ? ' (18 months)' : ''}${brands ? ' for ' + brands.join(', ') : ''}… reads only at Amazon; writes only cache_doc`);
    const run = await s.runner.runJob(job.name, job.run, job);
    console.log(`  status: ${run.status} · rows ${run.rows ?? 0}` + (run.error ? ` · ${run.error}` : ''));
    for (const [part, d] of Object.entries(run.details ?? {})) console.log(`  ${part}: ${JSON.stringify(d)}`);
    if (run.status === 'failed') code = 1;
  }
  return code;
}

main().then(code => process.exit(code), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
