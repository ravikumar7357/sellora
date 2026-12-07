/* THE CORE ROUTES — Code.gs's own three, answering exactly as Code.gs does, from Sellora's database.
 *
 *   ?cache=<name>   Code.gs:218-226. A name in ADS_TABS is read from the Ads cache, a name matching
 *                   /^lm(Meta$|Listings_|Catalog_|Aplus_)/ from the Listing cache, any other from the main cache — here the
 *                   three are cache_doc rows with store ads / lm / main (gas/cache-doc.ts storeOf).
 *                   → { ok: true, name, data }   or   { ok: false, error: 'nothing cached for "<name>" yet' }
 *   ?ping=1         Code.gs:139: Amazon login for the default brand (SP — Code.gs's ACTIVE_PREFIX before any setBrand_)
 *                   → { ok: true, pong: true, marketplace, host }; a login failure → { ok: false, error } (by the door)
 *   ?cacheState=1   Code.gs:227: { ok: true, state: <NIGHTLY_STATE as an object, {} when not set or not JSON> }
 *
 * FAST (live updates): ?cache= and ?cacheState answer with an ETag and 304 Not Modified when unchanged (core/http/fast.ts).
 * ?cache= first asks only WHEN the document was written (its stamp); the same stamp → the answer kept in memory, so the
 * whole document is not moved from the database again. The answer text is the same as before, byte for byte. */
import type { RouteHandler } from './router/registry.ts';
import { storeOf } from './gas/cache-doc.ts';
import { answerMemo, prepared } from './http/fast.ts';
import { getJson } from './gas/properties.ts';
import { need } from './services.ts';

export const coreRoutes: RouteHandler[] = [
  {
    key: 'cache=*', module: 'core', replaces: 'cacheRead_ · adsCacheRead_ · lmCacheRead_ (Code.gs:218-226)', etag: true,
    async handle(ctx) {
      const name = String(ctx.query.cache ?? '');
      const docs = need(ctx.services, ctx.services.cacheDocs, 'The cache');
      const store = storeOf(name);
      const nothing = { ok: false, error: 'nothing cached for "' + name + '" yet' };
      const st = await docs.stamp(store, name);
      if (!st) return nothing;
      const key = store + ' ' + name, stamp = [st.written_at, st.size_bytes, st.rev ?? ''].join(' ');
      const memo = answerMemo(docs), hit = memo.get(key);
      if (hit && hit.stamp === stamp) return hit.p;
      const data = await docs.read(store, name);
      if (!data) return nothing;
      const p = prepared(JSON.stringify({ ok: true, name, data }));
      memo.set(key, { stamp, p }, p.text.length * 2);
      return p;
    },
  },
  {
    key: 'ping', module: 'core', replaces: 'getToken_ (Code.gs:139)',
    async handle(ctx) {
      const sp = ctx.services.sp;
      await sp.getToken_('SP');
      return { ok: true, pong: true, marketplace: sp.marketplaceId_('SP'), host: sp.spHost_('SP') };
    },
  },
  {
    key: 'cacheState', module: 'core', replaces: 'nState_ (Code.gs:227)', etag: true,
    async handle(ctx) {
      const props = need(ctx.services, ctx.services.props, 'The job state');
      return { ok: true, state: await getJson<unknown>(props, 'NIGHTLY_STATE', {}) };
    },
  },
];
