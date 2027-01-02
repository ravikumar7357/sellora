/* The sales module (owner: Vansh). Ported routes are listed below; the pages keep calling Apps Script
 * (frontend/config/backend.js is not switched): these routes are SHADOW — built here, compared with tools/parity.ts.
 *
 * Batch 5 (8 Dec 2026): the sales reads — ?daily=recent (WeeklyPpc.gs), ?live=yoy / range / hist / months (SalesLive.gs),
 * ?ba=create / poll (BrandAnalytics.gs), ?sales=cat / chunk (SalesAnalysis.gs). Nothing here changes Amazon, Shopify or
 * Meta. ?ba=check is RETIRED (nothing calls it): it keeps answering 501.
 * ?live=yoy is "SHADOW: switch only after batch 11" — its `ads` stays null here until liveAdsTick_ moves (README).
 *
 * Batch 9 (8 Dec 2026): the sales writes — ours, not Amazon. POST lads:put / lads:drop (SalesLive.gs: the old Ads console
 * reports, saved in the cache tabs monthAds and adsDay; "SHADOW: switch only together with liveSnapshotJob") and POST
 * ai:sales_insight (SalesAI.gs: Claude's 2–3 sentences, kept in sellora.ai_saved). They come through the door's WRITE_KEY
 * and sign-in check exactly as Code.gs's doPost; nothing here reaches Amazon.
 *
 * NEW (16 Dec 2026, no Apps Script original): POST ai:variation_insight (variation-ai.ts) — Claude's 3–6 points for Sales →
 * Variation Insights, from the findings the page sends. Signed-in people only, as ai:sales_insight. Not in parity (nothing to
 * compare with).
 *
 * NEW (2 Jan 2027, no Apps Script original): GET hov:months (overview.ts) — Dashboard › Overview's months by parent. Read only.
 * Not in parity. */
import type { RouteContext, RouteHandler } from '../../core/router/registry.ts';
import { listingDeps } from '../listing/plumbing.ts';
import { baCreate_, baPoll_ } from '../listing/reports.ts';
import { salesDeps, type SalesDeps } from './plumbing.ts';
import { liveHist_, liveMonths_, liveRange_, liveYoy_ } from './live.ts';
import { dailyRecent_ } from './recent.ts';
import { saCatalog_, saChunk_ } from './analysis.ts';
import { liveAdsDrop_, liveAdsPut_ } from './uploads.ts';
import { saiInsight_ } from './insight.ts';
import { vaiInsight_ } from './variation-ai.ts';

import { livePage } from './live-figures.ts';
import { hovMonths_ } from './overview.ts';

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
  /* 17 Dec 2026, NEW (Vishesh): Live vs Last Year's figures through this backend, not from the browser with a public key
   * (live-figures.ts). Read only. */
  { key: 'live:page', module: 'sales', replaces: 'NEW — no Apps Script function', handle: c => livePage(c.services.liveFigures, c.query.day, c.query.days, c.services.scriptCache) },
  /* 2 Jan 2027, NEW (Vishesh): Dashboard › Overview — a brand's months by parent and child, one prepared answer
   * (overview.ts). Read only: cache tabs and the catalog. */
  route('hov:months', 'NEW — no Apps Script function', (d, c) => hovMonths_(d, c.query.brand, c.query.month)),
  baRoute('ba:create', 'baCreate_ (BrandAnalytics.gs)', c =>
    baCreate_(listingDeps(c.services, c.log), BA_BRAND, c.query.type as string, c.query.period, c.query.asin, undefined)),
  baRoute('ba:poll', 'baPoll_ (BrandAnalytics.gs)', c => baPoll_(listingDeps(c.services, c.log), BA_BRAND, c.query.id)),
  route('sales:cat', 'saCatalog_ (SalesAnalysis.gs)', (d, c) => saCatalog_(d, c.query.brand)),
  route('sales:chunk', 'saChunk_ (SalesAnalysis.gs)', (d, c) => saChunk_(d, c.query.book, c.query.start, c.query.rows)),
  // batch 9: POSTs (Code.gs doPost: `if (p.lads === 'put') return json_(liveAdsPut_(p));` …) — the key and the sign-in check are the door's
  route('POST lads:put', 'liveAdsPut_ (SalesLive.gs)', (d, c) => liveAdsPut_(d, c.body)),
  route('POST lads:drop', 'liveAdsDrop_ (SalesLive.gs)', (d, c) => liveAdsDrop_(d, c.body)),
  /* Code.gs: if (p.ai === 'sales_insight') return json_(who.email ? saiInsight_(p, who) : { ok: false, error: 'Sign in again — the
   * backend could not confirm who you are (' + who.why + ').' }); — it spends the Claude budget, so ONLY for a signed-in person
   * with rights on record, even while REQUIRE_SIGNIN is not 1. */
  route('POST ai:sales_insight', 'saiInsight_ (SalesAI.gs)', async (d, c) => (c.who?.email ? saiInsight_(d, c.body, c.who)
    : { ok: false, error: 'Sign in again — the backend could not confirm who you are (' + c.who?.why + ').' })),
  // NEW (16 Dec 2026): Sales → Variation Insights' "✨ Ask AI" — the same door and sign-in rule as ai:sales_insight
  route('POST ai:variation_insight', 'NEW — no Apps Script function', async (d, c) => (c.who?.email ? vaiInsight_(d, c.body, c.who)
    : { ok: false, error: 'Sign in again — the backend could not confirm who you are (' + c.who?.why + ').' })),
];

export const MODULE = { name: 'sales', owner: 'Vansh', routes };
