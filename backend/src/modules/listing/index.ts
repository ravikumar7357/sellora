/* The listing module (owner: Vansh). Ported routes are listed below; every other listing route still answers 501 "not
 * ported yet" from this backend. The pages keep calling Apps Script (frontend/config/backend.js is not switched): these
 * routes are SHADOW — built here, compared with tools/parity.ts.
 *
 * Batch 7a (7 Dec 2026): Listing Fix, Images and Feed — the 11 read routes of ListingFix.gs, ListingImages.gs,
 * ListingCreate.gs (lcreateComp_), ListingFeed.gs and Code.gs's inline ?lfix=cat. Nothing here changes Amazon. */
import type { RouteContext, RouteHandler } from '../../core/router/registry.ts';
import { listingDeps, type ListingDeps } from './plumbing.ts';
import { limgGet_, limgHistory_, limgPage_ } from './images.ts';
import { lfixCat_, lfixContent_, lfixGet_, lfixHistory_, lfixSchema_ } from './fix.ts';
import { lcreateComp_ } from './create.ts';
import { lfeedLogRead_, lfeedStatus_ } from './feed.ts';

const route = (key: string, replaces: string, run: (d: ListingDeps, ctx: RouteContext) => Promise<unknown>): RouteHandler => ({
  key, module: 'listing', replaces,
  handle: ctx => run(listingDeps(ctx.services, ctx.log), ctx),
});

export const routes: RouteHandler[] = [
  route('limg:get', 'limgGet_ (ListingImages.gs)', (d, c) => limgGet_(d, c.query)),
  route('lfix:get', 'lfixGet_ (ListingFix.gs)', (d, c) => lfixGet_(d, c.query)),
  route('lfix:schema', 'lfixSchema_ (ListingFix.gs)', (d, c) => lfixSchema_(d, c.query)),
  route('lfix:history', 'lfixHistory_ (ListingFix.gs)', (d, c) => lfixHistory_(d, c.query.sku)),
  route('lfix:content', 'lfixContent_ (ListingFix.gs)', (d, c) => lfixContent_(d, c.query)),
  route('lfix:cat', 'limgSp_ inline (Code.gs:242)', (d, c) => lfixCat_(d, c.query)),
  route('lfix:comp', 'lcreateComp_ (ListingCreate.gs)', (d, c) => lcreateComp_(d, c.query)),
  route('lfeed:status', 'lfeedStatus_ (ListingFeed.gs)', (d, c) => lfeedStatus_(d, c.query)),
  route('lfeed:log', 'lfeedLogRead_ (ListingFeed.gs)', (d, c) => lfeedLogRead_(d, c.query)),
  route('limg:history', 'limgHistory_ (ListingImages.gs)', (d, c) => limgHistory_(d, c.query.sku)),
  route('limg:page', 'limgPage_ (ListingImages.gs)', (d, c) => limgPage_(d, c.query)),
];

export const MODULE = { name: 'listing', owner: 'Vansh', routes };
