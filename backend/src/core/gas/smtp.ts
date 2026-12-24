/* WHAT REALLY SENDS A MAIL: SMTP, through the package nodemailer (loaded only when a mail goes). Used by MailApp (mail.ts), so only with a switch on.
 *
 *   SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM   the mail service, its login, and the address it may send from
 *   SMTP_PORT                                    not set = 587. 465 talks TLS from the start; every other port must switch to TLS (STARTTLS) before
 *                                                the login is sent, or nothing is sent.
 * DigitalOcean closes 25, 465 and 587 on its servers unless its support opens them; 2525, which several mail services offer, is not on that list.
 * The runbook's "Mails when a job fails" says how to look.
 * It never waits long: SMTP_WAIT_MS to connect and for the first answer, twice that for a later one, SMTP_LIMIT_MS in all. */
import type { Config } from '../config/env.ts';
import type { MailTransport } from './mail.ts';

export const SMTP_PORT_DEFAULT = 587;
export const SMTP_WAIT_MS = 10_000;
export const SMTP_LIMIT_MS = 45_000;

type SmtpConfig = Pick<Config, 'SMTP_HOST' | 'SMTP_PORT' | 'SMTP_USER' | 'SMTP_PASS'>;

/** SMTP_PORT as a number; anything that is not a port is refused with the setting's name. */
export function smtpPort(raw: string | undefined): number {
  const s = String(raw ?? '').trim();
  if (!s) return SMTP_PORT_DEFAULT;
  const n = Number(s);
  if (!/^\d{1,5}$/.test(s) || n < 1 || n > 65535) throw new Error('Mail cannot be sent: SMTP_PORT is not a port number.');
  return n;
}

/** tls, waitMs: a test's own (its server's certificate, a shorter wait). */
export function smtpTransport(cfg: SmtpConfig, o: { tls?: { ca: string }; waitMs?: number } = {}): MailTransport {
  return async msg => {
    const port = smtpPort(cfg.SMTP_PORT), wait = o.waitMs ?? SMTP_WAIT_MS;
    const { createTransport } = await import('nodemailer');
    const t = createTransport({
      host: cfg.SMTP_HOST, port, secure: port === 465, requireTLS: port !== 465, auth: { user: cfg.SMTP_USER, pass: cfg.SMTP_PASS },
      connectionTimeout: wait, greetingTimeout: wait, socketTimeout: 2 * wait, dnsTimeout: wait, disableFileAccess: true, disableUrlAccess: true,
      ...(o.tls ? { tls: o.tls } : {}),
    });
    let late: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        t.sendMail({
          from: msg.name ? { name: msg.name, address: msg.from } : msg.from, to: msg.to, subject: msg.subject,
          ...(msg.cc ? { cc: msg.cc } : {}), ...(msg.bcc ? { bcc: msg.bcc } : {}), ...(msg.replyTo ? { replyTo: msg.replyTo } : {}),
          ...(msg.body !== undefined ? { text: msg.body } : {}), ...(msg.htmlBody !== undefined ? { html: msg.htmlBody } : {}),
        }),
        new Promise<never>((_ok, no) => { late = setTimeout(() => no(new Error('The mail service took too long.')), o.waitMs ? 4 * o.waitMs : SMTP_LIMIT_MS); }),
      ]);
    } finally {
      clearTimeout(late);
      t.close();
    }
  };
}
