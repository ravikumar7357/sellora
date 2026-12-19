/* npm run copy-once — THE ONE-TIME DATA COPY (core/jobs/copy-once.ts). Run it ON THE DROPLET on switch day, after the
 * freeze: `sellora copy-once …` (docs/runbook.md, "The one-time data copy").
 *
 *   npm run copy-once -- --dry-run                     read everything, count, write nothing
 *   npm run copy-once                                  copy every part
 *   npm run copy-once -- --only limg,lfix,feed         only these parts (limg lfix feed sai style stylework ailog usage
 *                                                      reimbdata reimbcases adhist)
 *   npm run copy-once -- --only adhist                 old Sellora's ad history (matchAds, adsDay, monthAds), merged — only
 *                                                      when named; run it while old Sellora still runs (Fill from Amazon)
 *   npm run copy-once -- --from /copy-in               where the hand exports are (default /copy-in, the droplet's
 *                                                      /opt/sellora/copy-in mounted read-only)
 *   npm run copy-once -- --dates dmy                   the AI log's dates are d/M/yyyy (or mdy), when the file cannot tell
 * Firestore (reimbdata, reimbcases) needs COPY_ID_TOKEN: a signed-in person's token for this run only (`sellora copy-once
 * --id-token` asks for it on the keyboard). Never kept, never printed.
 * Read-only on Apps Script, Firestore and the files; no Amazon call, no Claude call. Missing settings → the part is skipped
 * with the NAMES. Exit 0 = done, 1 = a part failed, 2 = refused (bad words, nothing could run, already running). */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadConfig, ConfigError } from '../core/config/env.ts';
import { createServices } from '../core/services.ts';
import { createLogger } from '../core/lib/logger.ts';
import { COPY_ONCE_JOB, COPY_PARTS, ID_TOKEN_NAME, copyOnce, type CopyPart, type CopyResult } from '../core/jobs/copy-once.ts';

const USAGE = 'copy-once [--dry-run] [--only ' + COPY_PARTS.join(',') + '] [--from <folder>] [--dates dmy|mdy]';

async function main(argv: string[]): Promise<number> {
  let dryRun = false, only: CopyPart[] | undefined, from = '/copy-in', dates: 'dmy' | 'mdy' | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--dry-run') dryRun = true;
    else if (a === '--only') {
      const list = String(argv[++i] ?? '').split(',').map(x => x.trim()).filter(Boolean);
      const bad = list.filter(x => !(COPY_PARTS as readonly string[]).includes(x));
      if (!list.length || bad.length) { console.error('Unknown part: ' + (bad.join(', ') || '(none given)') + '\n' + USAGE); return 2; }
      only = list as CopyPart[];
    } else if (a === '--from') from = String(argv[++i] ?? '');
    else if (a === '--dates') {
      const v = argv[++i];
      if (v !== 'dmy' && v !== 'mdy') { console.error('--dates dmy or --dates mdy\n' + USAGE); return 2; }
      dates = v;
    } else { console.error('Not understood: ' + a + '\n' + USAGE); return 2; }
  }
  if (!from) { console.error('--from needs a folder\n' + USAGE); return 2; }

  let config;
  try { config = loadConfig(); } catch (e) { console.error(e instanceof ConfigError ? e.message : String(e)); return 2; }
  const logger = createLogger(config.LOG_LEVEL === 'silent' ? 'info' : config.LOG_LEVEL);
  const s = createServices(config, { logger });
  const token = String(process.env[ID_TOKEN_NAME] ?? '').trim();

  const deps = {
    dryRun, ...(only ? { only } : {}), ...(dates ? { dates } : {}),
    ask: config.APPS_SCRIPT_URL && config.API_KEY ? { url: config.APPS_SCRIPT_URL, apiKey: config.API_KEY, fetch: s.fetch } : null,
    changes: s.listingChanges, aiCalls: s.aiCalls, aiSaved: s.aiSaved, docs: s.cacheDocs, reimb: s.reimbCopy,
    firestore: token ? { projectId: config.FIREBASE_PROJECT_ID, idToken: token } : null,
    readFile: async (name: string) => {
      try { return await readFile(join(from, name), 'utf8'); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
    },
    fromDir: from, tz: config.SCRIPT_TZ,
  };

  console.log(dryRun
    ? 'DRY RUN: reading old Sellora and counting; nothing is written.'
    : 'Copying old Sellora\'s data into Sellora\'s tables… (read-only on Apps Script and Firestore; no Amazon call)');
  let res: CopyResult | null = null;
  if (dryRun) res = await copyOnce(deps);
  else {
    const run = await s.runner.runJob(COPY_ONCE_JOB, async () => {
      res = await copyOnce(deps);
      return { rows: res.added, details: { parts: res.parts.map(p => ({ part: p.part, status: p.status, found: p.found, added: p.added, there: p.there, kept: p.kept })), failed: res.failed } };
    }, { leaseMs: 60 * 60_000 });
    if (run.status === 'skipped') { console.error('Not run: ' + (run.error ?? 'another copy is running')); return 2; }
    if (!res) { console.error('The copy failed: ' + (run.error ?? 'unknown')); return 1; }
  }
  const r = res as CopyResult;
  for (const p of r.parts) {
    const counts = `found ${p.found} · ${dryRun ? 'would add' : 'added'} ${p.added} · already there ${p.there} · kept (newer here) ${p.kept}`;
    console.log(`${p.part.padEnd(10)} ${p.status.padEnd(7)} ` + (p.status === 'skipped' ? 'not set / not there: ' + (p.missing ?? []).join(', ') : p.status === 'failed' ? p.error : counts));
    for (const n of p.notes) console.log('           ' + n);
  }
  console.log(`${dryRun ? 'would add' : 'added'} ${r.added} in all` + (r.failed.length ? ` · FAILED: ${r.failed.join(', ')}` : ''));
  if (r.failed.length) return 1;
  return r.parts.length && r.parts.every(p => p.status === 'skipped') ? 2 : 0;
}

main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
