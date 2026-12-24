/* HOW OFTEN AMAZON SAYS "SLOW DOWN" (status 429), told at the one place every call goes through: the fetch the services are made with
 * (src/index.ts). Nothing else changes: the answer goes on as it came, and whoever asked waits and asks again as before. A try that is asked
 * again counts again, because Amazon counts it too. What happens with the count: core/jobs/job-mails.ts. */
import type { FetchLike } from '../gas/url-fetch.ts';

/** Which part of Amazon an address belongs to: "Amazon Ads: reporting", "Seller Central: listings", "Amazon sign-in"; '' = not Amazon. Only the
 *  first word of the path is named: what follows can hold a product, an order or an account. */
export function amazonPart(url: string): string {
  let u: URL;
  try { u = new URL(url); } catch { return ''; }
  const word = (/^\/([a-z][a-z0-9-]{0,30})(?:\/|$)/i.exec(u.pathname)?.[1] ?? 'other').toLowerCase();
  if (/^advertising-api(-eu|-fe)?\.amazon\.com$/.test(u.hostname)) return 'Amazon Ads: ' + word;
  if (/^sellingpartnerapi-(na|eu|fe)\.amazon\.com$/.test(u.hostname)) return 'Seller Central: ' + word;
  return u.hostname === 'api.amazon.com' ? 'Amazon sign-in' : '';
}

/** The same fetch, which tells `slow` the part of Amazon each time that answers 429. What `slow` does can never spoil the answer. */
export function tellSlowDown(doFetch: FetchLike, slow: (part: string) => void): FetchLike {
  return async (url, init) => {
    const r = await doFetch(url, init);
    if (r.status === 429) { const part = amazonPart(String(url)); if (part) try { slow(part); } catch { /* the count is never worth a call */ } }
    return r;
  };
}
