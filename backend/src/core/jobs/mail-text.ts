/* WHAT A JOB'S ERROR MAY SAY IN A MAIL. The server's log keeps an error whole; a mail goes to an inbox and may be passed on, so its text holds
 * no key, no token, nothing about a customer and no raw answer of an outside service:
 *   - an answer in JSON or HTML ("Ads API 401 on /v2/profiles :: {…}") is cut off: the status and the path before it say enough;
 *   - every key this server knows (`hide`: config/env.ts secretValues) and anything written like one is replaced by "[hidden]";
 *   - so are mail addresses, phone numbers, Amazon order numbers and long numbers; an address loses what follows its "?".
 * When in doubt it hides too much: the mail says where the whole text is. */

export const MAIL_TEXT_MAX = 600;
const H = '[hidden]';

export function mailSafe(raw: unknown, hide: readonly string[] = [], max = MAIL_TEXT_MAX): string {
  let s = String(raw ?? '');
  for (const v of hide) if (v) s = s.split(v).join(H).split(encodeURIComponent(v)).join(H);
  s = s.split(/\r?\n/)
    .map(l => l.replace(/\s*(::|:)?\s*(\{\s*["}]|\{\s*$|\[\s*[{"\]]|\[\s*$|<[!a-z?/]).*$/i, ' (its whole answer is in the server\'s log)'))
    .filter(l => !/^\s*(["{}[\]<]|\(its whole answer)/.test(l))        // the following lines of an answer that was written over several
    .join('\n');
  s = s
    .replace(/(\/[^\s?"'<>]*)\?[^\s"'<>]*/g, '$1')
    .replace(/\b([\w-]*(?:key|token|secret|password|passwd|signature|authorization))(\s*[:=]\s*)["']?(?:Bearer\s+)?[^\s"',;&]+["']?/gi, '$1$2' + H)
    .replace(/\bBearer\s+\S+/gi, 'Bearer ' + H)
    .replace(/[^\s<>@"',;:()[\]]+@[^\s<>@"',;:()[\]]+\.[a-z]{2,}/gi, H)
    .replace(/\b\d{3}-\d{7}-\d{7}\b/g, H)
    .replace(/\+\d[\d\s().-]{8,}\d/g, H)
    .replace(/[A-Za-z0-9+_=.|~-]{24,}/g, w => (/\d/.test(w) && /[A-Za-z]/.test(w) ? H : w))
    .replace(/\d{9,}/g, H)
    .replace(/[^\S\n]+/g, ' ')
    .trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}
