/* The ads module (owner: Vishesh). Ported routes are listed below; the pages keep calling Apps Script
 * (frontend/config/backend.js is not switched): these routes are SHADOW, built here and compared with tools/parity.ts.
 *
 * Batch 6 (8 Dec 2026): the ads reads. AdsApi.gs (profiles, the Sponsored Products report: ask / status / download),
 * WeeklyPpc.gs (weekly and daily sales from the orders, week keys, the Sales & Traffic report), Research.gs lhImages_ and
 * catParents_. Nothing here changes Amazon: asking for a report is a read (core/amazon/writes.ts).
 * RETIRED, not ported (nothing calls them): agNow:ask, agNow:get, adState:build (SearchTerms.gs). They answer 501 here.
 * Code.gs lines 156–162, 164, 175–177, 266–270.
 *
 * Batch 8 (8 Dec 2026): POST ai:plan — Plan my moves (ListingAI.gs aiPlan_, Code.gs line 403). It ONLY WRITES A PLAN: Claude
 * orders the page's own suggestions; nothing here calls Amazon. It comes through the door's WRITE_KEY and sign-in check
 * exactly as Code.gs's doPost, and then needs a signed-in person itself (plan.ts).
 *
 * Batch 13 (8 Dec 2026): the ads TIMERS (timers/): 13a the nightly pass (Nightly.gs: weekly, adsAsk, adsGet, sess; the wide
 * reports and the ad on/off letters of SearchTerms.gs). They run on the scheduler only when LIVE (core/jobs/live.ts), and by
 * hand with npm run adsjobs (side copies until then). Amazon: reads only. */
import type { RouteContext, RouteHandler } from '../../core/router/registry.ts';
import { adsDeps, setBrand_, type AdsDeps } from './plumbing.ts';
import { adsProfilesBoth_, ppcCreate_, ppcCreateRange_, ppcFetch_, ppcStatus_ } from './ppc.ts';
import { dailySalesChunk_, trafficCreate_, trafficFetch_, trafficStatus_, weeklyKeys_, weeklySalesChunk_ } from './weekly.ts';
import { catParents_, lhImages_ } from './catalog.ts';
import { aiPlan_ } from './plan.ts';
import { adsJobs } from './timers/jobs.ts';
import { daypartGet, daypartPut } from './daypart.ts';
import { daypartOrders } from './daypart-orders.ts';
import { adsBids, adsCats } from './ask-amazon.ts';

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
  /* batch 8 — Code.gs: if (p.ai === 'plan') return json_(who.email ? aiPlan_(p, who) : { ok: false, error: 'Sign in again — the
   * backend could not confirm who you are (' + who.why + ').' }); — it spends the Claude budget, so ONLY for a signed-in person
   * with rights on record, never through the key alone, even while REQUIRE_SIGNIN is not 1. */
  route('POST ai:plan', 'aiPlan_ (ListingAI.gs)', async (d, c) => (c.who?.email ? aiPlan_(d, c.body, c.who)
    : { ok: false, error: 'Sign in again — the backend could not confirm who you are (' + c.who?.why + ').' })),
  /* 16 Dec 2026, NEW routes (no Apps Script ones): Dayparting's hourly upload and schedule kept in new Sellora's Supabase
   * (daypart.ts), asked as ?route=daypart:get / POST ?route=daypart:hourly / ?route=daypart:sched. No Amazon call. */
  { key: 'daypart:get', module: 'ads', replaces: 'NEW — no Apps Script function', handle: c => daypartGet(c.services.cacheDocs) },
  { key: 'POST daypart:hourly', module: 'ads', replaces: 'NEW — no Apps Script function', handle: c => daypartPut(c.services.cacheDocs, 'hourly', c.body, c.who) },
  { key: 'POST daypart:sched', module: 'ads', replaces: 'NEW — no Apps Script function', handle: c => daypartPut(c.services.cacheDocs, 'sched', c.body, c.who) },
  /* 17 Dec 2026, NEW route: when customers buy, by Pacific weekday × hour, from the orders in new Sellora's Supabase
   * (daypart-orders.ts) — Dayparting's data until Amazon Marketing Stream brings ad spend by hour. Read only. */
  { key: 'daypart:orders', module: 'ads', replaces: 'NEW — no Apps Script function', handle: c => daypartOrders(c.services.orders, c.query.brand, c.query.days, Date.now, c.services.scriptCache) },
  /* 31 Dec 2026, NEW route: Amazon's suggested bids and categories for an ad group that is being set up in the Campaign builder (ask-amazon.ts). Questions to Amazon, for a signed-in person. */
  route('POST ads:cats', 'NEW — no Apps Script function', (d, c) => adsCats(d, c.body as Record<string, unknown>, c.who)),
  route('POST ads:bids', 'NEW — no Apps Script function', (d, c) => adsBids(d, c.body as Record<string, unknown>, c.who)),
];

export const MODULE = { name: 'ads', owner: 'Vishesh', routes, jobs: adsJobs };
