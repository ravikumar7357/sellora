/* AMAZON'S NAME FOR AN SP-API CALL, for the call record (sellora.amazon_calls, core/amazon/calls.ts). The reads are named in
 * writes.ts (SP_KNOWN_READS); here are the calls that list does not name: the real listing changes, the feeds, a product type.
 * NOTHING FROM THE ADDRESS THAT IS NOT AMAZON'S OWN WORD IS EVER IN A NAME: no seller id, SKU, ASIN, feed or report number. */
import { knownRead } from './writes.ts';

const OTHERS: { name: string; method: string; path: RegExp }[] = [
  { name: 'patchListingsItem', method: 'PATCH', path: /^\/listings\/2021-08-01\/items\/[^/?]+\/[^/?]+(\?|$)/ },
  { name: 'putListingsItem', method: 'PUT', path: /^\/listings\/2021-08-01\/items\/[^/?]+\/[^/?]+(\?|$)/ },
  { name: 'getDefinitionsProductType', method: 'GET', path: /^\/definitions\/2020-09-01\/productTypes\/[^/?]+(\?|$)/ },
  { name: 'createFeedDocument', method: 'POST', path: /^\/feeds\/2021-06-30\/documents(\?|$)/ },
  { name: 'getFeedDocument', method: 'GET', path: /^\/feeds\/2021-06-30\/documents\/[^/?]+(\?|$)/ },
  { name: 'createFeed', method: 'POST', path: /^\/feeds\/2021-06-30\/feeds(\?|$)/ },
  { name: 'getFeed', method: 'GET', path: /^\/feeds\/2021-06-30\/feeds\/[^/?]+(\?|$)/ },
];

/** The API, its version and the first word after it: "/orders/v0/orders". Everything after that may be an id. */
const START = /^(?:\/[a-zA-Z]+){1,3}\/(?:v\d{1,2}|\d{4}-\d{2}-\d{2})(?:\/[a-zA-Z]+)?(?=\/|$)/;

/** A call named nowhere: its method and the start of its address, then {id} for every part after it. */
function unnamed(method: string, path: string): string {
  const p = path.split(/[?#]/)[0]!, start = START.exec(p)?.[0] ?? '';
  return method + ' ' + start + p.slice(start.length).split('/').slice(1).map(() => '/{id}').join('');
}

export function spOperationOf(method: string, path: string): string {
  const m = method.toUpperCase();
  return knownRead(m, path) ?? OTHERS.find(o => o.method === m && o.path.test(path))?.name ?? unnamed(m, path).slice(0, 200);
}
