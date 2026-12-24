/* WHICH ROUTE A REQUEST IS — named exactly as Pricing-API/Code.gs decides it.
 *
 * Code.gs has no route table: doGet tests its parameters one after another and the first that matches answers. GET_ORDER
 * is that order (read from Code.gs on 4 Dec 2026). "x" = ?x has any value, "x:v" = ?x=v exactly. If none matches, Code.gs
 * treats the request as an ASIN lookup: route "asin".
 *
 *   ?lh=poll&brand=CPC      → "lh:poll"            ?cache=daily        → "cache=daily"
 *   ?children=B0…           → "children"           ?asin=…  / nothing  → "asin"
 *   ?route=lh:poll&…        → "lh:poll"            (the new, explicit form; it wins over the parameters)
 *   POST { lfix:'patch' }   → "POST lfix:patch"    POST ?creator=order → "POST ?creator=order"
 *   POST anything else      → "POST unknown"       (Code.gs: "Unknown POST action.")
 *
 * The page's switch (frontend/runtime/backend-switch.js) names routes the same way; test/route-key.test.ts runs both
 * on the same requests. When Code.gs gains a route, add it here AND there, in Code.gs's order. */

export const GET_ORDER = [
  'shoptest', 'propnames', 'mcfdiag', 'fuldiag', 'inv', 'ping', 'children',
  'ads:profiles', 'ads:ppcCreate', 'ads:ppcRange', 'ads:ppcStatus', 'ads:ppcFetch',
  'daily:sales', 'daily:recent', 'live:yoy', 'live:range', 'live:hist', 'live:months', 'imgs', 'parents',
  'shopify:skus', 'shopify:daily', 'shopify:orders', 'shopify:photos', 'shopify:cacheSync', 'shopify:orderIds',
  'shopSkuBuild', 'kwscout:run', 'kwscout:status', 'cache', 'cacheState', 'imgsku', 'piclinks',
  'limg:get', 'lfix:get', 'lfix:schema', 'lfix:history', 'lfix:content', 'lfix:cat', 'lfix:comp', 'lfeed:status', 'lfeed:log',
  'limg:history', 'limg:page', 'listing:audit', 'listing:keywords', 'listing:review', 'ai:ask',
  'listing:sqpAsk', 'listing:periods', 'listing:sqpGet', 'listing:basketAsk', 'listing:basketGet', 'listing:basketAll',
  'weekly:sales', 'weekly:keys', 'traffic:create', 'traffic:status', 'traffic:fetch', 'sales30:chunk', 'sales30',
  'research', 'dd', 'ba:check', 'ba:create', 'ba:poll', 'sales:cat', 'sales:chunk', 'age:create', 'age:poll',
  'lh:create', 'lh:poll', 'lh:content', 'agNow:ask', 'agNow:get', 'adState:build',
  'lh:aplusasin', 'lh:aplusdoc', 'lh:bsr', 'notify:approval', 'lh:aplus',
] as const;

/** Diagnostic GET routes: Code.gs answers them only when DEBUG_ROUTES = 1. */
export const DEBUG_ROUTES = ['shoptest', 'propnames', 'mcfdiag', 'fuldiag'] as const;

export const POST_ORDER = [
  'mail:po', 'mail:report', 'lads:put', 'lads:drop', 'limg:patch', 'lfix:patch', 'lcreate:put', 'lfeed:send',
  'listing:review', 'ai:plan', 'ai:sales_insight', 'limg:upload', 'mcf:preview', 'mcf:create', 'mcf:status',
  'creator:report', 'shopify:fulfil',
] as const;

/** NEW Sellora's own POSTs that the page names in the body, the way Code.gs's are named ({ ads: 'apply' }). Apps Script never had
 *  them, so they are looked for after POST_ORDER: what Code.gs answers is named as before. The page's switch has the same list. */
export const POST_NEW = ['ads:apply', 'ads:undo'] as const;

export type Query = Record<string, string | undefined>;

/* Apps Script's `if (p.x)`: any value but the empty string. Bodies are JSON, so false / 0 / null count as "no" too. */
const truthy = (v: unknown) => v !== undefined && v !== null && v !== '' && v !== false && v !== 0;

function pick(order: readonly string[], get: (name: string) => unknown): string | null {
  for (const k of order) {
    const c = k.indexOf(':');
    const v = get(c < 0 ? k : k.slice(0, c));
    if (c < 0 ? truthy(v) : v === k.slice(c + 1)) return k;
  }
  return null;
}

export function routeKeyGet(q: Query): string {
  if (q.route) return q.route;
  const k = pick(GET_ORDER, n => q[n]);
  if (k === 'cache') return 'cache=' + q.cache;
  return k ?? 'asin';
}

export function routeKeyPost(q: Query, body: Record<string, unknown>): string {
  if (q.route) return q.route.startsWith('POST ') ? q.route : 'POST ' + q.route;
  if (q.creator === 'order') return 'POST ?creator=order';
  const k = pick(POST_ORDER, n => body[n]) ?? pick(POST_NEW, n => body[n]);
  return k ? 'POST ' + k : 'POST unknown';
}

/** Every route name Code.gs can answer (cache routes as "cache=<name>" are open-ended, so listed as the family "cache"). */
export const ALL_ROUTES: readonly string[] = [...GET_ORDER, 'asin', 'POST ?creator=order', ...POST_ORDER.map(k => 'POST ' + k)];
