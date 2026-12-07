/* Apps Script's Session, in Node.
 *
 *   getScriptTimeZone()   the project's time zone (appsscript.json "Asia/Kolkata"), from the setting SCRIPT_TZ. Never the
 *                         server's own zone (a droplet runs in UTC).
 *   effectiveUserEmail()  Session.getEffectiveUser().getEmail(): the account the script runs as. Here: MAIL_FROM. Only
 *                         Notifications.gs uses it, as the fallback address for job-failure mails. */
import type { Config } from '../config/env.ts';

export const DEFAULT_SCRIPT_TZ = 'Asia/Kolkata';

export function createSession(cfg: Pick<Config, 'SCRIPT_TZ' | 'MAIL_FROM'>) {
  return {
    getScriptTimeZone: () => cfg.SCRIPT_TZ || DEFAULT_SCRIPT_TZ,
    effectiveUserEmail: () => cfg.MAIL_FROM ?? '',
  };
}

export type Session = ReturnType<typeof createSession>;
