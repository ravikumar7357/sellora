/* THE CORE ROUTES — Code.gs's own three, answering exactly as Code.gs does, from Sellora's database.
 *
 *   ?cache=<name>   Code.gs:218-226. A name in ADS_TABS is read from the Ads cache, a name matching
 *                   /^lm(Meta$|Listings_|Catalog_|Aplus_)/ from the Listing cache, any other from the main cache — here the
 *                   three are cache_doc rows with store ads / lm / main (gas/cache-doc.ts storeOf).
 *                   → { ok: true, name, data }   or   { ok: false, error: 'nothing cached for "<name>" yet' }
 *   ?ping=1         Code.gs:139: Amazon login for the default brand (SP — Code.gs's ACTIVE_PREFIX before any setBrand_)
 *                   → { ok: true, pong: true, marketplace, host }; a login failure → { ok: false, error } (by the door)
 *   ?cacheState=1   Code.gs:227: { ok: true, state: <NIGHTLY_STATE as an object, {} when not set or not JSON> } */
import type { RouteHandler } from './router/registry.ts';
import { storeOf } from './gas/cache-doc.ts';
import { getJson } from './gas/properties.ts';
import { need } from './services.ts';

export const coreRoutes: RouteHandler[] = [
  {
    key: 'cache=*', module: 'core', replaces: 'cacheRead_ · adsCacheRead_ · lmCacheRead_ (Code.gs:218-226)',
    async handle(ctx) {
      const name = String(ctx.query.cache ?? '');
      const docs = need(ctx.services, ctx.services.cacheDocs, 'The cache');
      const data = await docs.read(storeOf(name), name);
      return data ? { ok: true, name, data } : { ok: false, error: 'nothing cached for "' + name + '" yet' };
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
    key: 'cacheState', module: 'core', replaces: 'nState_ (Code.gs:227)',
    async handle(ctx) {
      const props = need(ctx.services, ctx.services.props, 'The job state');
      return { ok: true, state: await getJson<unknown>(props, 'NIGHTLY_STATE', {}) };
    },
  },
];
