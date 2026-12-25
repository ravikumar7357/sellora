/* Apps Script's MailApp, in Node — BEHIND THE SWITCH MAIL_OUT.
 *
 *   MAIL_OUT ≠ 1 (local, test, and live until it is turned on): nothing is sent. The log says "mail not sent (MAIL_OUT=0)"
 *                with how many people only (never the addresses, the subject or the text) and the call returns normally, so the code around it
 *                carries on exactly as if it had been sent.
 *   MAIL_OUT = 1: sent by SMTP (settings SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM).
 *
 * THE SENDER is smtp.ts (24 Dec 2026; the package nodemailer); services.ts gives it. A MailApp made without one throws "Mail cannot be sent
 * yet: …" — loudly, never silently.
 *
 * JOB_MAILS (24 Dec 2026): services.jobMail is a second MailApp for the mails about jobs only. It sends when JOB_MAILS or MAIL_OUT is 1, so those
 * mails can be on while every other mail stays off.
 *
 * Same calls as MailApp: sendEmail(to, subject, body[, options]) or sendEmail({ to, subject, body, htmlBody, name, replyTo,
 * cc, bcc }); getRemainingDailyQuota(). */
import type { Config } from '../config/env.ts';

export interface MailMessage {
  to: string;
  subject: string;
  body?: string;
  htmlBody?: string;
  name?: string;
  replyTo?: string;
  cc?: string;
  bcc?: string;
}

export interface MailLog { info(o: object, msg: string): void; warn(o: object, msg: string): void }

/** What really sends (SMTP). Tests pass a fake. */
export type MailTransport = (msg: MailMessage & { from: string }) => Promise<void>;

export const recipients = (s: string | undefined) => String(s ?? '').split(',').map(x => x.trim()).filter(Boolean);

export class MailApp {
  readonly sentCount = { logged: 0, sent: 0 };
  private readonly cfg: Pick<Config, 'MAIL_OUT' | 'SMTP_HOST' | 'SMTP_USER' | 'SMTP_PASS' | 'MAIL_FROM'>;
  private readonly log: MailLog;
  private readonly transport: MailTransport | null;
  constructor(cfg: Pick<Config, 'MAIL_OUT' | 'SMTP_HOST' | 'SMTP_USER' | 'SMTP_PASS' | 'MAIL_FROM'>, log: MailLog, transport: MailTransport | null = null) {
    this.cfg = cfg;
    this.log = log;
    this.transport = transport;
  }

  async sendEmail(toOrMsg: string | MailMessage, subject?: string, body?: string, options: Partial<MailMessage> = {}): Promise<void> {
    const msg: MailMessage = typeof toOrMsg === 'string' ? { ...options, to: toOrMsg, subject: String(subject ?? ''), body: String(body ?? '') } : toOrMsg;
    const n = recipients(msg.to).length + recipients(msg.cc).length + recipients(msg.bcc).length;
    if (!n) throw new Error('Invalid email: ' + String(msg.to ?? ''));
    if (this.cfg.MAIL_OUT !== '1') {
      this.sentCount.logged++;
      this.log.info({ recipients: n }, 'mail not sent (MAIL_OUT=0)');
      return;
    }
    const missing = (['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'] as const).filter(k => !this.cfg[k]);
    if (missing.length) throw new Error('Mail cannot be sent: not set: ' + missing.join(', ') + '.');
    if (!this.transport) throw new Error('Mail cannot be sent yet: the SMTP sender (package nodemailer) is not installed in this backend.');
    await this.transport({ ...msg, from: this.cfg.MAIL_FROM! });
    this.sentCount.sent++;
    this.log.info({ subject: msg.subject, recipients: n }, 'mail sent');
  }

  /** MailApp.getRemainingDailyQuota(): SMTP has no such number; the code only logs it or treats null as "unknown". */
  getRemainingDailyQuota(): number | null { return null; }
}
