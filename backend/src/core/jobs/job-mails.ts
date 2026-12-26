/* A MAIL WHEN A JOB FAILS (24 Dec 2026, Vishesh), behind its own switch JOB_MAILS, so that it can be on while every other mail (MAIL_OUT) stays off.
 *
 *   JOB_MAILS = 1     these mails, and jobAlert_'s (alert.ts), are sent to ALERT_TO (not set = MAIL_FROM). MAIL_OUT = 1 sends them too.
 *   JOB_MAILS = 0     (the default, everywhere) nothing is sent; the log says "mail not sent", as for any mail.
 *
 * WHEN, for the jobs the server runs by itself (src/index.ts connects this to the runner; a run by hand tells the person at the keyboard):
 *   - a run fails (it threw: job_runs says `failed`)                      "New Sellora: the job ent failed"
 *   - it fails again at its next run                                     "New Sellora: the job ent failed twice in a row"
 *   - a run ends well, but gave up on a part of its work (failedParts)     "New Sellora: the job dec could not finish everything"
 *   - Amazon answered "slow down" more than SLOW_MAX times in an hour     "New Sellora: Amazon said "slow down" 11 times in an hour"
 * Each at most once in six hours for the same job, and JOB_MAILS_AN_HOUR in one hour whatever happens (alert.ts mailOnce_). The counts live in this
 * process: a restart or a deploy starts them again. A skipped run (its lease was held) says nothing about the job, so it counts for nothing.
 *
 * NO JOB WAITS FOR A MAIL OR FAILS BY IT: the runner does not wait, nor do the jobs that call jobAlert_ themselves (alert.ts startAlert), and what goes
 * wrong here is one line in the log.
 * WHAT A MAIL SAYS: the job, when, and the error through mailSafe (mail-text.ts): no key, no customer's detail, no raw answer.
 *
 * BY HAND, to see that a mail arrives:  npm run job-runs -- mail-test   (on the droplet: sellora job-runs mail-test). A made-up job, mailTest,
 * fails twice in that one process: two mails. No real job is touched, nothing is read or written, no Amazon call. */
import type { Services } from '../services.ts';
import { jobMailsOn, missingFor, MAIL_PART, secretValues } from '../config/env.ts';
import { formatDate } from '../gas/utilities.ts';
import { recipients } from '../gas/mail.ts';
import { ScriptCache } from '../gas/script-cache.ts';
import { mailOnce_, type AlertDeps, type MailOutcome } from './alert.ts';
import { mailSafe } from './mail-text.ts';
import { JobRunner, MemoryJobRunLog, type JobRun } from './runner.ts';

/** More than this many "slow down" answers within SLOW_WINDOW_MS: a mail. */
export const SLOW_MAX = 10;
export const SLOW_WINDOW_MS = 3600_000;
export const MAIL_TEST_WORD = 'mail-test';
export const MAIL_TEST_JOB = 'mailTest';

/** What a job does, in a few words. A job that is not here is named only. */
const WHAT: Record<string, string> = {
  cacheMirror: 'copies the figures old Sellora makes', erpCopy: 'copies orders, catalog and stock from the ERP', jobRunsTrim: 'clears old lines from the job list',
  lm: 'reads the listings', apm: 'reads the A+ pages', kws: 'looks up keywords', style: 'learns the writing style',
  ent: 'reads the campaigns', match: 'collects the ad totals', matchbiz: 'collects the sales totals', dec: 'collects search terms, targeting and placements',
  windows: 'collects the 14 and 60 days', budgets: 'saves the campaign budgets', changes: 'reads what was changed at Amazon', today: 'makes Today\'s list and the ready words', nightly: 'makes the nightly figures',
  weeksave: 'saves last night\'s figures before anybody opens a page',
  v2: 'makes the weekly figures', live: 'makes Live vs Last Year', reimbPaid: 'reads the reimbursements', reimbLedger: 'reads the stock ledger', reimbInbound: 'reads the shipments',
  [MAIL_TEST_JOB]: 'a made-up job for this test, no real job failed',
};
const named = (job: string) => job + (WHAT[job] ? ' (' + WHAT[job] + ')' : '');

type Needs = Pick<Services, 'config' | 'jobMail' | 'scriptCache' | 'session' | 'log'>;

export class JobMails {
  private readonly d: AlertDeps;
  private readonly tz: string;
  private readonly now: () => Date;
  /** Failures in a row, by job. */
  private readonly inARow = new Map<string, number>();
  private slow: { at: number; part: string }[] = [];

  constructor(s: Needs, now: () => Date = () => new Date()) {
    this.now = now;
    this.tz = s.session.getScriptTimeZone();
    this.d = { config: s.config, mail: s.jobMail, scriptCache: s.scriptCache, session: s.session, log: s.log, now, hide: secretValues(s.config) };
  }

  private at(t: Date): string { return formatDate(t, this.tz, 'd MMM yyyy, HH:mm') + (this.tz === 'Asia/Kolkata' ? ' India time' : ' (' + this.tz + ')'); }

  /** Never throws. `null` = it could not go (the log says why, `why` hears it too). */
  private async send(key: string, subject: string, lines: string[], why?: (m: string) => void): Promise<MailOutcome | null> {
    try {
      return await mailOnce_(this.d, { key: 'job-mails|' + key, subject: 'New Sellora: ' + subject,
        body: lines.join('\n') + '\n\nThe whole story is in the server\'s log and in the table sellora.job_runs. A mail like this one comes at most once in 6 hours.' });
    } catch (e) {
      const error = mailSafe(e instanceof Error ? e.message : e, this.d.hide, 200);
      this.d.log?.warn({ mail: key, error }, 'job mail could not be sent');
      why?.(error);
      return null;
    }
  }

  /** The runner tells every run that ended (runner.ts `ended`). Answers what became of the mail, undefined when there was nothing to say. */
  async ended(run: JobRun, why?: (m: string) => void): Promise<MailOutcome | null | undefined> {
    if (run.status === 'skipped' || run.status === 'running') return undefined;
    const when = this.at(run.finishedAt ?? this.now()), said = (x: unknown) => mailSafe(x, this.d.hide) || 'nothing';
    if (run.status !== 'failed') {
      this.inARow.delete(run.job);
      if (!run.failedParts?.length) return undefined;
      return this.send('parts|' + run.job, `the job ${run.job} could not finish everything`, [
        `The job ${named(run.job)} ended on ${when}, but gave up on ${run.failedParts.length === 1 ? 'one part' : run.failedParts.length + ' parts'}. The pages keep the last good figures of each.`,
        '', ...run.failedParts.slice(0, 12).map(p => '- ' + said(p)), ...(run.failedParts.length > 12 ? [`- and ${run.failedParts.length - 12} more`] : [])], why);
    }
    const n = (this.inARow.get(run.job) ?? 0) + 1;
    this.inARow.set(run.job, n);
    if (n === 1) {
      return this.send('failed|' + run.job, `the job ${run.job} failed`, [
        `The job ${named(run.job)} failed on ${when}.`, '', 'It said: ' + said(run.error), '',
        'It runs again at its next time. If that fails too, another mail says so; then somebody should look.'], why);
    }
    return this.send('again|' + run.job, `the job ${run.job} failed ${n === 2 ? 'twice' : n + ' times'} in a row`, [
      `The job ${named(run.job)} failed ${n === 2 ? 'twice' : n + ' times'} in a row, the last time on ${when}. It does not mend itself, so somebody should look.`, '', 'It said: ' + said(run.error)], why);
  }

  /** Amazon said "slow down" (core/amazon/slow-down.ts names the part). */
  async slowDown(part: string): Promise<MailOutcome | null | undefined> {
    const t = this.now().getTime();
    this.slow.push({ at: t, part });
    this.slow = this.slow.filter(x => t - x.at < SLOW_WINDOW_MS);
    if (this.slow.length <= SLOW_MAX) return undefined;
    const by = new Map<string, number>();
    for (const x of this.slow) by.set(x.part, (by.get(x.part) ?? 0) + 1);
    return this.send('slow', `Amazon said "slow down" ${this.slow.length} times in an hour`, [
      `Amazon answered "slow down" ${this.slow.length} times between ${this.at(new Date(this.slow[0]!.at))} and ${this.at(new Date(t))}.`, '',
      ...[...by].sort((a, b) => b[1] - a[1]).map(([p, n]) => `- ${p}: ${n}`), '',
      'Sellora waits and asks again by itself, so figures can come later than usual. A mail like this on most days means that too much is asked at the same hours.']);
  }
}

/** sellora job-runs mail-test. 0 = both mails went, 1 = a mail could not go, 2 = switched off or not set up. */
export async function mailTestByHand(s: Services, io: { out(line: string): void }): Promise<number> {
  const on = jobMailsOn(s.config), missing = missingFor(s.config, MAIL_PART), to = recipients(s.config.ALERT_TO || s.config.MAIL_FROM).length;
  io.out('JOB_MAILS=' + s.config.JOB_MAILS + '  MAIL_OUT=' + s.config.MAIL_OUT + '  addresses: ' + to);
  if (!on) { io.out('Mails about jobs are switched off here, so nothing was sent. To switch them on: JOB_MAILS=1 (docs/runbook.md, "Mails when a job fails").'); return 2; }
  if (missing.length) { io.out('Not set: ' + missing.join(', ') + '. Nothing was sent.'); return 2; }
  /* Its own runner, list of runs and memory of what was sent: the real ones are not touched, and it can be run again at once. */
  const mails = new JobMails({ ...s, scriptCache: new ScriptCache() });
  const runner = new JobRunner({ log: new MemoryJobRunLog() });
  let bad = 0;
  for (const what of ['failed', 'failed twice in a row']) {
    let got: Promise<MailOutcome | null | undefined> = Promise.resolve(undefined), why = '';
    runner.ended = run => { got = mails.ended(run, m => { why = m; }); };
    await runner.runJob(MAIL_TEST_JOB, async () => { throw new Error('this is a test of the mail, nothing is broken'); });
    const r = await got;
    if (r !== 'sent') bad++;
    io.out(`mail "the job ${MAIL_TEST_JOB} ${what}": ` + (r === 'sent' ? 'handed to the mail service' : 'NOT sent: ' + (why || r || 'unknown')));
    if (/timeout|too long|ETIMEDOUT|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH/i.test(why)) io.out('  The mail service was not reached. This server may not be allowed to use this SMTP_PORT (docs/runbook.md, "Mails when a job fails").');
  }
  io.out(bad ? 'Look at the lines above. No real job was touched.' : 'Now look in the inbox (and in Spam) for two mails from New Sellora. No real job was touched.');
  return bad ? 1 : 0;
}
