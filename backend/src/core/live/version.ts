/* WHICH VERSION IS RUNNING — GET /version, for the page's auto-reload after the freeze (docs/live-updates.md).
 *
 *   commit    SELLORA_COMMIT (the image is built with it: Dockerfile + the deploy workflow), else `git rev-parse HEAD` when
 *             running from a checkout (asked once, on the first /version), else 'unknown'
 *   builtAt   SELLORA_BUILT_AT (set with the image), else null
 *   startedAt when this process started */
import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from '../config/env.ts';

export const VERSION = '0.3.0-live';

export interface BuildInfo { version: string; commit: string; builtAt: string | null; startedAt: string }

let gitCommit: string | null | undefined;
function gitHead(): string | null {
  if (gitCommit !== undefined) return gitCommit;
  try {
    gitCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dirname(fileURLToPath(import.meta.url)), timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString().trim() || null;
  } catch { gitCommit = null; }
  return gitCommit;
}

const STARTED = new Date().toISOString();

export function buildInfo(cfg: Pick<Config, 'SELLORA_COMMIT' | 'SELLORA_BUILT_AT'>, git: () => string | null = gitHead): BuildInfo {
  return { version: VERSION, commit: cfg.SELLORA_COMMIT ?? git() ?? 'unknown', builtAt: cfg.SELLORA_BUILT_AT ?? null, startedAt: STARTED };
}
