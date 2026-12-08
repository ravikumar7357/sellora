/* META (Facebook) ADS — the one request SalesLive.gs liveMeta_ makes: the ad account's insights, READ-ONLY (batch 5).
 *
 * The token (META_TOKEN, a system-user token with ads_read) goes in the Authorization header, never in the address or a
 * log. This file has ONE way to reach Meta, a GET of https://graph.facebook.com/…; test/meta-readonly.test.ts fails if it
 * ever sends anything else or grows another way out. The URL and the reading of the answer stay in liveMeta_
 * (modules/sales/live.ts), line for line with SalesLive.gs. */
import { urlFetch, type FetchLike, type HttpResponse } from '../gas/url-fetch.ts';

export const META_GRAPH = 'https://graph.facebook.com/';

/** UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + token } }) — a GET, always. */
export async function metaGet(doFetch: FetchLike, url: string, token: string): Promise<HttpResponse> {
  if (!url.startsWith(META_GRAPH)) throw new Error('Meta: only ' + META_GRAPH + ' is asked');
  return urlFetch(url, { method: 'get', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + token } }, doFetch);
}
