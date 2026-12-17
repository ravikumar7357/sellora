/* npm run keywords — THE SEARCH TERMS FROM DATADIVE, BY HAND (modules/listing/st-dd-hand.ts). Run it ON THE DROPLET:
 * `sellora keywords <SKU|ASIN> [--brand SP|CPC] [--niche <id>] [--refresh] [--raw]`.
 * Reads only (DataDive GET, Sellora's own copies); writes only Sellora's DataDive cache. Nothing is sent to Amazon. Missing
 * DD_API_KEY → named, nothing done, exit 2. Exit 0 = done, 1 = DataDive could not be read. */
import { loadConfig, ConfigError } from '../core/config/env.ts';
import { createServices } from '../core/services.ts';
import { createLogger } from '../core/lib/logger.ts';
import { listingDeps } from '../modules/listing/plumbing.ts';
import { keywordsByHand } from '../modules/listing/st-dd-hand.ts';

async function main(): Promise<number> {
  let config;
  try { config = loadConfig(); } catch (e) { console.error(e instanceof ConfigError ? e.message : String(e)); return 2; }
  const logger = createLogger(config.LOG_LEVEL === 'silent' ? 'info' : config.LOG_LEVEL);
  const s = createServices(config, { logger });
  return keywordsByHand(listingDeps(s, logger), process.argv.slice(2), line => console.log(line));
}

main().then(code => process.exit(code), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
