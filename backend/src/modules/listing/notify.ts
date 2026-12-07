/* Notifications.gs notifyApproval_ — mail the approvers that something waits for them. Translated line for line.
 *
 *   GET ?notify=approval&to=a@x.com,b@y.com&subj=…&body=…
 *     → { ok: true, sent: [addresses], failed: ['addr: why'], quotaLeft }  ·  { ok: false, error: 'no valid recipients' }
 * BEST EFFORT ON PURPOSE (the approval queue in the app is the source of truth; this is a nudge).
 * Sent through the Step B mail sender (core/gas/mail.ts), BEHIND MAIL_OUT: with MAIL_OUT=0 nothing leaves, the log says
 * "mail not sent (MAIL_OUT=0)" with the count only, and the answer is the one Apps Script gives after a send.
 * quotaLeft: MailApp.getRemainingDailyQuota() — SMTP has no such number, so null (Apps Script gave a number). */
import type { MailApp } from '../../core/gas/mail.ts';
import type { J } from './plumbing.ts';

export async function notifyApproval_(mail: MailApp, toCsv: string | undefined, subject: string | undefined, body: string | undefined): Promise<J> {
  const to = String(toCsv || '').split(',').map(s => s.trim())
    .filter(s => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)).slice(0, 20);
  if (!to.length) return { ok: false, error: 'no valid recipients' };
  const subj = String(subject || 'Approval pending').slice(0, 200);
  const text = String(body || '').slice(0, 4000);
  const sent: string[] = [], failed: string[] = [];
  for (const addr of to) {
    try { await mail.sendEmail(addr, subj, text); sent.push(addr); }
    catch (e) { failed.push(addr + ': ' + String((e as Error)?.message || e).slice(0, 120)); }
  }
  if (!sent.length) return { ok: false, error: failed.join(' | ') || 'nothing sent' };
  return { ok: true, sent: sent, failed: failed, quotaLeft: (() => {
    try { return mail.getRemainingDailyQuota(); } catch { return null; }
  })() };
}
