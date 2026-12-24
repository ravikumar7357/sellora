/* Notifications.gs jobAlert_ — A BACKGROUND JOB FAILED, TELL A PERSON (batch 13, 8 Dec 2026; in core by Vansh's decision:
 * the nightly and AmazonMatch use it now, ListingMatch and FixStatus later).
 *
 *   jobAlert_(s, job, msg)   mails ALERT_TO (comma-separated; not set → MAIL_FROM, the account the script "runs as":
 *                            Session.getEffectiveUser().getEmail(), core/gas/session.ts) the subject "New Sellora: job failed: <job>".
 *                            The same job and message mail at most ONCE EVERY SIX HOURS (the script cache, keyed by an MD5 of
 *                            job + the first 200 characters), so a job failing every ten minutes does not fill the inbox.
 *                            NEVER THROWS: a mail that cannot go is written to the log.
 *   startAlert(s, job, msg)  WHAT A JOB CALLS: jobAlert_, not waited for. The job goes on at once, however slow or dead the mail service is.
 *   alertsGone()             for a command that ends its own process: waits for the alerts still on their way, each of which gives up by itself.
 *   mailOnce_(d, m)          what sends it, and the mails of job-mails.ts: one mail per key in six hours, at most JOB_MAILS_AN_HOUR of all
 *                            kinds in one hour (the rest is only in the log), and a mail that could not go does not count as sent.
 * Through services.jobMail (core/gas/mail.ts): with JOB_MAILS ≠ 1 and MAIL_OUT ≠ 1 nothing is sent, the log says so.
 * Three changes from Apps Script. The old body ended "Apps Script → Executions has the full log."; here the full story is in the server's
 * log and sellora.job_runs, and the mail says that. The old subject was "ERP job failed: <job>"; old Sellora still sends that one, so this one
 * says New Sellora. And the error's text goes through mailSafe (mail-text.ts), so no key or raw answer reaches an inbox. */
import { createHash } from 'node:crypto';
import type { MailApp } from '../gas/mail.ts';
import type { ScriptCache } from '../gas/script-cache.ts';
import type { Config } from '../config/env.ts';
import { mailSafe } from './mail-text.ts';

export interface AlertDeps {
  config: Pick<Config, 'ALERT_TO'>;
  mail: Pick<MailApp, 'sendEmail'>;
  scriptCache: Pick<ScriptCache, 'get' | 'put' | 'remove'>;
  session: { effectiveUserEmail(): string };
  log?: { warn(o: object, msg: string): void };
  now?: () => Date;
  /** The key values a mail may never hold (config/env.ts secretValues). */
  hide?: readonly string[];
}

const SIX_HOURS_S = 6 * 3600;
/** A database that is down makes every job fail: this many mails in one hour, no more. */
export const JOB_MAILS_AN_HOUR = 10;

/** Utilities.base64EncodeWebSafe(Utilities.computeDigest(MD5, …)). */
const md5WebSafe = (s: string) => createHash('md5').update(s, 'utf8').digest('base64').replace(/\+/g, '-').replace(/\//g, '_');

/** sent · quiet: one with this key went out in the last six hours · full: this hour's mails are used up · nobody: no address is set. */
export type MailOutcome = 'sent' | 'quiet' | 'full' | 'nobody';

/** One mail per key in six hours. Throws when the mail could not go; it may then be tried again at once. */
export async function mailOnce_(d: AlertDeps, m: { key: string; subject: string; body: string }): Promise<MailOutcome> {
  const ck = 'alert_' + md5WebSafe(m.key), at = (d.now ?? (() => new Date()))().getTime();
  if (d.scriptCache.get(ck)) return 'quiet';
  const to = String(d.config.ALERT_TO ?? '').trim() || d.session.effectiveUserEmail();
  if (!to) return 'nobody';
  const hour = 'alerts_in_' + Math.floor(at / 3600_000), n = Number(d.scriptCache.get(hour)) || 0;
  if (n >= JOB_MAILS_AN_HOUR) {
    d.log?.warn({ subject: m.subject, anHour: JOB_MAILS_AN_HOUR }, 'job mail left out: enough went out this hour');
    return 'full';
  }
  d.scriptCache.put(ck, '1', SIX_HOURS_S);
  d.scriptCache.put(hour, String(n + 1), 3600);
  try { await d.mail.sendEmail(to, m.subject, m.body); } catch (e) { d.scriptCache.remove(ck); throw e; }
  return 'sent';
}

export async function jobAlert_(d: AlertDeps, job: string, msg: unknown): Promise<void> {
  try {
    const text = String(msg ?? '').slice(0, 1500);
    await mailOnce_(d, { key: job + '|' + text.slice(0, 200), subject: 'New Sellora: job failed: ' + job,
      body: job + ' failed at ' + (d.now ?? (() => new Date()))().toISOString() + '\n\n' + mailSafe(text, d.hide, 1500)
        + '\n\nThis mail repeats at most once every 6 hours for the same problem. The server\'s log and sellora.job_runs have the full story.' });
  } catch (e) {
    d.log?.warn({ job, error: mailSafe(e instanceof Error ? e.message : e, d.hide, 200) }, 'jobAlert_ could not send');
  }
}

const onTheirWay = new Set<Promise<void>>();

/** jobAlert_ for a job: it answers nothing, so there is nothing a job could wait for. */
export function startAlert(d: AlertDeps, job: string, msg: unknown): void {
  const p = jobAlert_(d, job, msg).finally(() => { onTheirWay.delete(p); });
  onTheirWay.add(p);
}

/** Every alert that was started has gone or was given up on (core/gas/smtp.ts SMTP_LIMIT_MS each). `say` hears it when there is something to wait for. */
export async function alertsGone(say?: (line: string) => void): Promise<void> {
  if (onTheirWay.size) say?.('Waiting for the mail about this to go (less than a minute)…');
  while (onTheirWay.size) await Promise.all(onTheirWay);
}
