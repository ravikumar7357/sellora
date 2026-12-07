/* The research module (owner: Vansh). Ported routes are listed below; the pages keep calling Apps Script
 * (frontend/config/backend.js is not switched): these routes are SHADOW — built here, compared with tools/parity.ts.
 *
 * Batch 3 (7 Dec 2026): the research reads — the default ?asin= lookup (Lookups.gs), ?children= (the variation explorer),
 * ?research= (product research) and ?dd= (the DataDive pass-through), all Research.gs. Nothing here changes Amazon.
 * Code.gs: `if (p.children) return json_(exploreChildren_(p.children))` … no setBrand_: always Ridhi's (SP) keys. */
import type { RouteContext, RouteHandler } from '../../core/router/registry.ts';
import { researchDeps, type ResearchDeps } from './plumbing.ts';
import { asinLookup_ } from './lookups.ts';
import { exploreChildren_ } from './children.ts';
import { researchProducts_ } from './research.ts';
import { ddProxy_ } from './datadive.ts';

const route = (key: string, replaces: string, run: (d: ResearchDeps, ctx: RouteContext) => Promise<unknown>): RouteHandler => ({
  key, module: 'research', replaces,
  handle: ctx => run(researchDeps(ctx.services, ctx.log), ctx),
});

export const routes: RouteHandler[] = [
  route('asin', 'fetchCatalog_, fetchOffers_, fetchFees_ (Lookups.gs; Code.gs:322)', (d, c) => asinLookup_(d, c.query)),
  route('children', 'exploreChildren_ (Research.gs)', (d, c) => exploreChildren_(d, c.query.children)),
  route('research', 'researchProducts_ (Research.gs)', (d, c) => researchProducts_(d, c.query.research, c.query.count, c.query.fo, c.query.fi)),
  route('dd', 'ddProxy_ (Research.gs)', (d, c) => ddProxy_(d, c.query.dd)),
];

export const MODULE = { name: 'research', owner: 'Vansh', routes };
