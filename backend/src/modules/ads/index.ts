/* The ads module (owner: Vishesh). Ported routes are listed below; the pages keep calling Apps Script
 * (frontend/config/backend.js is not switched): these routes are SHADOW, built here and compared with tools/parity.ts.
 *
 * Batch 6 (8 Dec 2026): the ads reads. AdsApi.gs (profiles, the Sponsored Products report: ask / status / download),
 * WeeklyPpc.gs (weekly and daily sales from the orders, week keys, the Sales & Traffic report), Research.gs lhImages_ and
 * catParents_. Nothing here changes Amazon: asking for a report is a read (core/amazon/writes.ts).
 * RETIRED, not ported (nothing calls them): agNow:ask, agNow:get, adState:build (SearchTerms.gs). They answer 501 here.
 * Code.gs lines 156–162, 164, 175–177, 266–270. */
import type { RouteContext, RouteHandler } from '../../core/router/registry.ts';
import { adsDeps, setBrand_, type AdsDeps } from './plumbing.ts';
import { adsProfilesBoth_, ppcCreate_, ppcCreateRange_, ppcFetch_, ppcStatus_ } from './ppc.ts';
import { dailySalesChunk_, trafficCreate_, trafficFetch_, trafficStatus_, weeklyKeys_, weeklySalesChunk_ } from './weekly.ts';
import { catParents_, lhImages_ } from './catalog.ts';

const route = (key: string, replaces: string, run: (d: AdsDeps, ctx: RouteContext) => Promise<unknown>): RouteHandler => ({
  key, module: 'ads', replaces,
  handle: ctx => run(adsDeps(ctx.services, ctx.log), ctx),
});

export const routes: RouteHandler[] = [
  route('ads:profiles', 'adsProfilesBoth_ (AdsApi.gs)', d => adsProfilesBoth_(d)),
  route('ads:ppcCreate', 'ppcCreate_ (AdsApi.gs)', (d, c) => ppcCreate_(d, setBrand_(c.query.brand), c.query.days)),
  route('ads:ppcRange', 'ppcCreateRange_ (AdsApi.gs)', (d, c) => ppcCreateRange_(d, setBrand_(c.query.brand), c.query.start, c.query.end)),
  route('ads:ppcStatus', 'ppcStatus_ (AdsApi.gs)', (d, c) => ppcStatus_(d, setBrand_(c.query.brand), c.query.id)),
  route('ads:ppcFetch', 'ppcFetch_ (AdsApi.gs)', (d, c) => ppcFetch_(d, setBrand_(c.query.brand), c.query.id, c.query.gran)),
  route('daily:sales', 'dailySalesChunk_ (WeeklyPpc.gs)', (d, c) => dailySalesChunk_(d, c.query.book, c.query.start, c.query.n, c.query.days)),
  route('imgs', 'lhImages_ (Research.gs)', (d, c) => lhImages_(d, setBrand_(c.query.brand), c.query.imgs)),
  route('parents', 'catParents_ (Research.gs)', (d, c) => catParents_(d, setBrand_(c.query.brand), c.query.parents)),
  route('weekly:sales', 'weeklySalesChunk_ (WeeklyPpc.gs)', (d, c) => weeklySalesChunk_(d, c.query.book, c.query.start, c.query.n, c.query.weeks)),
  route('weekly:keys', 'weeklyKeys_ (WeeklyPpc.gs)', async (d, c) => ({ ok: true, weeks: weeklyKeys_(d, c.query.weeks) })),
  route('traffic:create', 'trafficCreate_ (WeeklyPpc.gs)', (d, c) => trafficCreate_(d, setBrand_(c.query.brand), c.query.start, c.query.end)),
  route('traffic:status', 'trafficStatus_ (WeeklyPpc.gs)', (d, c) => trafficStatus_(d, setBrand_(c.query.brand), c.query.id)),
  route('traffic:fetch', 'trafficFetch_ (WeeklyPpc.gs)', (d, c) => trafficFetch_(d, setBrand_(c.query.brand), c.query.doc)),
];

export const MODULE = { name: 'ads', owner: 'Vishesh', routes };
