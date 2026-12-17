/* The listing module (owner: Vansh). Ported routes are listed below; every other listing route still answers 501 "not
 * ported yet" from this backend. The pages keep calling Apps Script (frontend/config/backend.js is not switched): these
 * routes are SHADOW — built here, compared with tools/parity.ts.
 *
 * Batch 7a (7 Dec 2026): Listing Fix, Images and Feed — the 11 read routes of ListingFix.gs, ListingImages.gs,
 * ListingCreate.gs (lcreateComp_), ListingFeed.gs and Code.gs's inline ?lfix=cat. Nothing here changes Amazon.
 * Batch 7b (7 Dec 2026): Listing Health, A+ and BSR — ListingHealth.gs (lhAplus_ is not ported: nothing calls it, it is
 * to retire), ListingMatch.gs lmAplusDoc_, Notifications.gs notifyApproval_ (behind MAIL_OUT). Reads only.
 * Batch 7c (7 Dec 2026): the Listing Optimiser review (GET + its POST form, which only reads), ✨ ai:ask (ListingAI.gs),
 * Search Query Performance, Brand Analytics periods, Market Basket, and the 30-day sales scan (Research.gs). listing:audit
 * and listing:keywords are NOT routes (nothing calls them — retire); their functions are helpers of the review and ai:ask.
 * Batch 10 (8 Dec 2026): the listing WRITES to Amazon (writes.ts) — POST limg:patch, lfix:patch, lcreate:put, lfeed:send and
 * limg:upload. Every call that changes Amazon is refused unless AMAZON_WRITES = 1; Amazon's check (mode=VALIDATION_PREVIEW)
 * always runs. Parity: NONE (HELD — they change real listings). Go-live rule: docs/ownership.md, "Batch 10".
 * NEW (10 Dec 2026), not ports: Create Listing · DataDive (create-dd.ts) — a new listing from a DataDive niche's keywords,
 * written by Claude in our house style, scored, checked and as a flat file. Called with ?route=… (no Apps Script route).
 * NEW (17 Dec 2026), not ports: search terms from DataDive (st-dd.ts) — st:status, st:index, POST st:terms, st:check, st:pick. */
import type { RouteContext, RouteHandler } from '../../core/router/registry.ts';
import { listingDeps, type ListingDeps } from './plumbing.ts';
import { limgGet_, limgHistory_, limgPage_ } from './images.ts';
import { lfixCat_, lfixContent_, lfixGet_, lfixHistory_, lfixSchema_ } from './fix.ts';
import { lcreateComp_ } from './create.ts';
import { lfeedLogRead_, lfeedStatus_ } from './feed.ts';
import { lhAplusAsins_, lhBsr_, lhContent_, lhCreate_, lhPoll_ } from './health.ts';
import { lmAplusDoc_ } from './aplus.ts';
import { notifyApproval_ } from './notify.ts';
import { setBrand_ } from './plumbing.ts';
import { listingReview_ } from './optimiser.ts';
import { aiAsk_ } from './ai.ts';
import { baCreate_, baPeriods_, basketAll_, basketAsk_, basketGet_, sqpAllCollect_ } from './reports.ts';
import { sales30All_, sales30Chunk_ } from './sales30.ts';
import { lcreatePut_, lfeedSend_, lfixPatch_, limgPatch_, limgUpload_ } from './writes.ts';
import { ddNiches_, ddPlanRoute_, ddScoreRoute_, ddWrite_ } from './create-dd.ts';
import { stCheckRoute_, stIndexRoute_, stPickRoute_, stStatus_, stTermsRoute_ } from './st-dd.ts';
import { kwsAsk_, kwsStatus_ } from './timers/kws.ts';
import { timerDeps } from '../ads/timers/deps.ts';
import { naming } from '../../core/jobs/live.ts';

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
  // batch 7b — Code.gs: `if (p.lh === 'x') { setBrand_(p.brand); return json_(fn(p.…)); }`
  route('lh:create', 'lhCreate_ (ListingHealth.gs)', (d, c) => lhCreate_(d, setBrand_(c.query.brand))),
  route('lh:poll', 'lhPoll_ (ListingHealth.gs)', (d, c) => lhPoll_(d, setBrand_(c.query.brand), c.query.id)),
  route('lh:content', 'lhContent_ (ListingHealth.gs)', (d, c) => lhContent_(d, setBrand_(c.query.brand), c.query.asins)),
  route('lh:aplusasin', 'lhAplusAsins_ (ListingHealth.gs)', (d, c) => lhAplusAsins_(d, setBrand_(c.query.brand), c.query.asins)),
  route('lh:aplusdoc', 'lmAplusDoc_ (ListingMatch.gs)', (d, c) => lmAplusDoc_(d, setBrand_(c.query.brand), c.query.doc, c.query.asins)),
  route('lh:bsr', 'lhBsr_ (ListingHealth.gs)', (d, c) => lhBsr_(d, setBrand_(c.query.brand), c.query.asins)),
  route('notify:approval', 'notifyApproval_ (Notifications.gs)', (_d, c) => notifyApproval_(c.services.mail, c.query.to, c.query.subj, c.query.body)),
  // batch 7c — Code.gs lines 253–273 (GET) and 400 (POST)
  route('listing:review', 'listingReview_ (ListingOptimiser.gs)', (d, c) => listingReview_(d, setBrand_(c.query.brand), c.query.asin, c.query.target)),
  route('POST listing:review', 'listingReview_ with facts (ListingOptimiser.gs)', (d, c) => listingReview_(d, setBrand_(c.body.brand), c.body.asin, c.body.target, c.body.facts)),
  route('ai:ask', 'aiAsk_ (ListingAI.gs)', (d, c) => aiAsk_(d, c.query)),
  route('listing:sqpAsk', "baCreate_('sqp') (BrandAnalytics.gs)", (d, c) => baCreate_(d, setBrand_(c.query.brand), 'sqp', c.query.period || 'MONTH', c.query.asin, c.query.back)),
  route('listing:periods', 'baPeriods_ (BrandAnalytics.gs)', async (d, c) => baPeriods_(d.now(), c.query.period, c.query.n)),
  route('listing:sqpGet', 'sqpAllCollect_ (ListingOptimiser.gs)', (d, c) => sqpAllCollect_(d, setBrand_(c.query.brand), c.query.id, c.query.asin)),
  route('listing:basketAsk', 'basketAsk_ (MarketBasket.gs)', (d, c) => basketAsk_(d, setBrand_(c.query.brand), c.query.period, c.query.back)),
  route('listing:basketGet', 'basketGet_ (MarketBasket.gs)', (d, c) => basketGet_(d, setBrand_(c.query.brand), c.query.id)),
  route('listing:basketAll', 'basketAll_ (MarketBasket.gs)', (d, c) => basketAll_(d, setBrand_(c.query.brand), c.query.id)),
  route('sales30:chunk', 'sales30Chunk_ (Research.gs)', (d, c) => sales30Chunk_(d, c.query.book, c.query.start, c.query.n)),
  route('sales30', 'sales30All_ (Research.gs)', d => sales30All_(d)),
  // batch 12c-2 (Vansh): the keyword scout's two routes (KeywordScout.gs), always the REAL names; run → services.kick
  route('kwscout:run', 'kwsAsk_ (KeywordScout.gs)', (_d, c) => kwsAsk_(timerDeps(c.services, naming(false)), c.query.types, c.services.kick)),
  route('kwscout:status', 'kwsStatus_ (KeywordScout.gs)', (_d, c) => kwsStatus_(timerDeps(c.services, naming(false)))),
  // batch 10 — Code.gs doPost lines 394–397 and 406 (the key and the sign-in check are the door's; lfeed:send also needs `who`)
  route('POST limg:patch', 'limgPatch_ (ListingImages.gs)', (d, c) => limgPatch_(d, c.body)),
  route('POST lfix:patch', 'lfixPatch_ (ListingFix.gs)', (d, c) => lfixPatch_(d, c.body)),
  route('POST lcreate:put', 'lcreatePut_ (ListingCreate.gs)', (d, c) => lcreatePut_(d, c.body)),
  route('POST lfeed:send', 'lfeedSend_ (ListingFeed.gs)', (d, c) => lfeedSend_(d, c.body, c.who)),
  route('POST limg:upload', 'limgUpload_ (ListingImages.gs)', (d, c) => limgUpload_(d, c.body)),
  // NEW (10 Dec 2026) — Create Listing · DataDive: nothing in Apps Script, so no parity; reads DataDive and Amazon, never writes
  route('lcreate:ddNiches', 'NEW — no Apps Script function', (d, c) => ddNiches_(d, c.query)),
  route('POST lcreate:ddPlan', 'NEW — no Apps Script function', (d, c) => ddPlanRoute_(d, c.body)),
  route('POST lcreate:ddWrite', 'NEW — no Apps Script function', (d, c) => ddWrite_(d, c.body, c.who)),
  route('POST lcreate:ddScore', 'NEW — no Apps Script function', (d, c) => ddScoreRoute_(d, c.body)),
  // NEW (17 Dec 2026) — search terms from DataDive (st-dd.ts): reads DataDive only; SEARCH_TERMS_SOURCE=legacy (the default) = no DataDive call
  route('st:status', 'NEW — no Apps Script function', d => stStatus_(d)),
  route('st:index', 'NEW — no Apps Script function', (d, c) => stIndexRoute_(d, c.query)),
  route('POST st:terms', 'NEW — no Apps Script function', (d, c) => stTermsRoute_(d, c.body)),
  route('POST st:check', 'NEW — no Apps Script function', (d, c) => stCheckRoute_(d, c.body)),
  route('POST st:pick', 'NEW — no Apps Script function', (d, c) => stPickRoute_(d, c.body, c.who)),
];

export const MODULE = { name: 'listing', owner: 'Vansh', routes };
