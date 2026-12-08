/* The sales module (owner: Vansh). Ported routes are listed below; the pages keep calling Apps Script
 * (frontend/config/backend.js is not switched): these routes are SHADOW — built here, compared with tools/parity.ts.
 *
 * Batch 5 (8 Dec 2026): the sales reads — ?daily=recent (WeeklyPpc.gs), ?live=yoy / range / hist / months (SalesLive.gs),
 * ?ba=create / poll (BrandAnalytics.gs), ?sales=cat / chunk (SalesAnalysis.gs). Nothing here changes Amazon, Shopify or
 * Meta. ?ba=check is RETIRED (nothing calls it): it keeps answering 501.
 * ?live=yoy is "SHADOW: switch only after batch 11" — its `ads` stays null here until liveAdsTick_ moves (README). */
import type { RouteContext, RouteHandler } from '../../core/router/registry.ts';
import { listingDeps } from '../listing/plumbing.ts';
import { baCreate_, baPoll_ } from '../listing/reports.ts';
import { salesDeps, type SalesDeps } from './plumbing.ts';
import { liveHist_, liveMonths_, liveRange_, liveYoy_ } from './live.ts';
import { dailyRecent_ } from './recent.ts';
import { saCatalog_, saChunk_ } from './analysis.ts';

const route = (key: string, replaces: string, run: (d: SalesDeps, ctx: RouteContext) => Promise<unknown>): RouteHandler => ({
  key, module: 'sales', replaces,
  handle: ctx => run(salesDeps(ctx.services, ctx.log), ctx),
});

/* Code.gs: `if (p.ba === 'create') return json_(baCreate_(p.type, p.period, p.asin));` — no setBrand_ (so always Ridhi's
 * keys, whatever brand the page sends) and no `back` (so always the most recent complete period). Kept as it is. */
const BA_BRAND = 'SP' as const;
const baRoute = (key: string, replaces: string, run: (ctx: RouteContext) => Promise<unknown>): RouteHandler => ({
  key, module: 'sales', replaces, handle: run,
});

export const routes: RouteHandler[] = [
  route('daily:recent', 'dailyRecent_ (WeeklyPpc.gs)', (d, c) => dailyRecent_(d, c.query.days)),
  route('live:yoy', 'liveYoy_ (SalesLive.gs)', (d, c) => liveYoy_(d, c.query.brand, c.query.day, c.query.ly)),
  route('live:range', 'liveRange_ (SalesLive.gs)', (d, c) => liveRange_(d, c.query.brand, c.query.from, c.query.to, c.query.shift)),
  route('live:hist', 'liveHist_ (SalesLive.gs)', (d, c) => liveHist_(d, String(c.query.day || ''))),
  route('live:months', 'liveMonths_ (SalesLive.gs)', d => liveMonths_(d)),
  baRoute('ba:create', 'baCreate_ (BrandAnalytics.gs)', c =>
    baCreate_(listingDeps(c.services, c.log), BA_BRAND, c.query.type as string, c.query.period, c.query.asin, undefined)),
  baRoute('ba:poll', 'baPoll_ (BrandAnalytics.gs)', c => baPoll_(listingDeps(c.services, c.log), BA_BRAND, c.query.id)),
  route('sales:cat', 'saCatalog_ (SalesAnalysis.gs)', (d, c) => saCatalog_(d, c.query.brand)),
  route('sales:chunk', 'saChunk_ (SalesAnalysis.gs)', (d, c) => saChunk_(d, c.query.book, c.query.start, c.query.rows)),
];

export const MODULE = { name: 'sales', owner: 'Vansh', routes };
