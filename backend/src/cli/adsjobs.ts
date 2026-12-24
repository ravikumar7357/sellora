/* npm run adsjobs — the ads timers by hand, ON THE DROPLET (batch 13). What it does: modules/ads/timers/by-hand.ts.
 * Runs in the foreground only (rule 11); Ctrl-C or a closed SSH stops it politely and gives the side-run slot back. */
import { loadConfig, ConfigError } from '../core/config/env.ts';
import { createServices } from '../core/services.ts';
import { createLogger } from '../core/lib/logger.ts';
import { alertsGone } from '../core/jobs/alert.ts';
import { adsByHand } from '../modules/ads/timers/by-hand.ts';

async function readStdin(): Promise<string> {
  let s = '';
  for await (const chunk of process.stdin) s += String(chunk);
  return s;
}

async function main(): Promise<number> {
  let config;
  try { config = loadConfig(); } catch (e) { console.error(e instanceof ConfigError ? e.message : String(e)); return 2; }
  const logger = createLogger(config.LOG_LEVEL === 'silent' ? 'info' : config.LOG_LEVEL);
  const s = createServices(config, { logger });
  const stop = new AbortController();
  for (const sig of ['SIGINT', 'SIGHUP', 'SIGTERM'] as const) process.on(sig, () => stop.abort());
  return adsByHand(s, process.argv.slice(2), { out: line => console.log(line), signal: stop.signal, stdin: readStdin }, { log: logger })
    .finally(() => s.amazonCalls.close());   // the Amazon calls noted last are saved before the process ends
}

main().finally(() => alertsGone(line => console.log(line))).then(code => process.exit(code), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
