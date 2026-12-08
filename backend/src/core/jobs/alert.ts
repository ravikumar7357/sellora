/* Notifications.gs jobAlert_ — A BACKGROUND JOB FAILED, TELL A PERSON (batch 13, 8 Dec 2026; in core by Vansh's decision:
 * the nightly and AmazonMatch use it now, ListingMatch and FixStatus later).
 *
 *   jobAlert_(s, job, msg)   mails ALERT_TO (comma-separated; not set → MAIL_FROM, the account the script "runs as":
 *                            Session.getEffectiveUser().getEmail(), core/gas/session.ts) the subject "ERP job failed: <job>".
 *                            The same job and message mail at most ONCE EVERY SIX HOURS (the script cache, keyed by an MD5 of
 *                            job + the first 200 characters), so a job failing every ten minutes does not fill the inbox.
 *                            NEVER THROWS: a mail that cannot go is written to the log.
 * Through core's MailApp: with MAIL_OUT ≠ 1 nothing is sent, the log says so (core/gas/mail.ts).
 * One wording change: the old body ended "Apps Script → Executions has the full log."; here the full story is in the server's
 * log and sellora.job_runs, and the mail says that. */
import { createHash } from 'node:crypto';
import type { MailApp } from '../gas/mail.ts';
import type { ScriptCache } from '../gas/script-cache.ts';
import type { Config } from '../config/env.ts';

export interface AlertDeps {
  config: Pick<Config, 'ALERT_TO'>;
  mail: Pick<MailApp, 'sendEmail'>;
  scriptCache: Pick<ScriptCache, 'get' | 'put'>;
  session: { effectiveUserEmail(): string };
  log?: { warn(o: object, msg: string): void };
  now?: () => Date;
}

const SIX_HOURS_S = 6 * 3600;

/** Utilities.base64EncodeWebSafe(Utilities.computeDigest(MD5, …)). */
const md5WebSafe = (s: string) => createHash('md5').update(s, 'utf8').digest('base64').replace(/\+/g, '-').replace(/\//g, '_');

export async function jobAlert_(d: AlertDeps, job: string, msg: unknown): Promise<void> {
  try {
    const text = String(msg ?? '').slice(0, 1500);
    const ck = 'alert_' + md5WebSafe(job + '|' + text.slice(0, 200));
    if (d.scriptCache.get(ck)) return;
    d.scriptCache.put(ck, '1', SIX_HOURS_S);
    const to = String(d.config.ALERT_TO ?? '').trim() || d.session.effectiveUserEmail();
    if (!to) return;
    await d.mail.sendEmail(to, 'ERP job failed: ' + job, job + ' failed at ' + (d.now ?? (() => new Date()))().toISOString() + '\n\n' + text
      + '\n\nThis mail repeats at most once every 6 hours for the same problem. The server\'s log and sellora.job_runs have the full story.');
  } catch (e) {
    d.log?.warn({ job, error: String(e instanceof Error ? e.message : e).slice(0, 200) }, 'jobAlert_ could not send');
  }
}
