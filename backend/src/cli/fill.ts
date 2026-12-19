/* npm run fill — FILL FROM AMAZON BY HAND (core/jobs/fill.ts). Run it ON THE DROPLET: `sellora fill …`.
 *
 *   npm run fill -- status               the mode (TIMERS, FILL_FROM_AMAZON), the start, the pause, each wave and when it
 *                                        opens, and each cache: who wrote it last, when, its size and how far back it goes
 *   npm run fill -- start [--dry-run]    THE CLEAN START, once: empties sessions, matchBiz, shopCPC, adsAsin, v2_adsAsin,
 *                                        takes the Shopify part out of daily and recent, forgets MATCH_STATE and
 *                                        NIGHTLY_STATE, then the waves begin (6 hours apart). --dry-run only says what it
 *                                        would do. --again: the same once more (it was started already)
 *   npm run fill -- pause                THE SOFT KILL SWITCH (no restart): every job that calls Amazon does nothing from its
 *                                        next run; a tick already running finishes (at most ~5 minutes)
 *   npm run fill -- resume               they go on, each from its own state
 *   npm run fill -- old                  OLD SELLORA, READ ONLY: its nightly's lastError and the time (and error) of the
 *                                        caches its timers write, from Apps Script's ?cacheState / ?cache= (the routes the
 *                                        page uses). A line with AMAZON LIMIT = Amazon refused for too many calls: pause.
 * No Amazon call. Missing names → listed, nothing done, exit 2. Exit 0 = done, 1 = failed, 2 = refused. */
import { loadConfig, ConfigError } from '../core/config/env.ts';
import { createServices } from '../core/services.ts';
import { fillPause, fillStart, fillStatus } from '../core/jobs/fill.ts';
import { watchOld } from '../core/jobs/fill-old.ts';

const USAGE = 'fill status | fill start [--dry-run] [--again] | fill pause | fill resume | fill old';

async function main(argv: string[]): Promise<number> {
  let config;
  try { config = loadConfig(); } catch (e) { console.error(e instanceof ConfigError ? e.message : String(e)); return 2; }
  const s = createServices(config);
  const out = (line: string) => console.log(line);
  const [cmd, ...rest] = argv;
  const bad = rest.filter(a => !(cmd === 'start' && (a === '--dry-run' || a === '--again')));
  if (!cmd || bad.length) { console.error((bad.length ? 'Not understood: ' + bad.join(' ') + '\n' : '') + USAGE); return 2; }
  if (cmd === 'old') {
    if (!config.APPS_SCRIPT_URL || !config.API_KEY) { console.error('Not set: APPS_SCRIPT_URL, API_KEY (they live in the droplet\'s environment).'); return 2; }
    return watchOld({ url: config.APPS_SCRIPT_URL, apiKey: config.API_KEY, fetch: s.fetch }, out);
  }
  if (!s.props || !s.cacheDocs) { console.error('Not set: SUPABASE_URL, SUPABASE_SERVICE_KEY (they live in the droplet\'s environment).'); return 2; }
  const d = { props: s.props, docs: s.cacheDocs, now: Date.now, out };
  if (cmd === 'status') return fillStatus({ ...d, config });
  if (cmd === 'start') return fillStart(d, { dryRun: rest.includes('--dry-run'), again: rest.includes('--again') });
  if (cmd === 'pause') return fillPause(d, true);
  if (cmd === 'resume') return fillPause(d, false);
  console.error('Not understood: ' + cmd + '\n' + USAGE);
  return 2;
}

main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
