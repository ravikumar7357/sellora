/* PARITY: ask Apps Script and the new backend the SAME question; print "Same answer." or the differences.
 *
 *   node tools/parity.ts lh:poll brand=CPC id=12345
 *   node tools/parity.ts cache=daily
 *   node tools/parity.ts children=B0XXXXXXXX
 *   node tools/parity.ts weekly:keys weeks=8 --record     also saves Apps Script's answer as a golden file:
 *                                                          backend/test/golden/<route>.json
 *   node tools/parity.ts lh:poll --record --only-apps-script   record without asking the new backend (before it is built)
 *   node tools/parity.ts --examples lfix:get              the route's example requests (EXAMPLES below), one after another
 *   node tools/parity.ts --examples batch-7a              every example of a batch (batch-7a, batch-7b, batch-7c, batch-3, batch-4,
 *                                                          batch-5, batch-6, batch-8, batch-9, batch-12c; batch-10 has none: all HELD)
 *
 * The route is named as backend/src/core/router/route-key.ts names it: "x:v" → ?x=v, "x" → ?x=1, "x=v" → ?x=v.
 * Extra name=value words are added to the question.
 *
 * Settings, from the shell or .env (never written in a file in git):
 *   APPS_SCRIPT_URL   the Pricing-API web app (…/exec)
 *   PARITY_NEW_URL    the new backend (default http://localhost:3000/exec)
 *   API_KEY           the shared read key (the same on both)
 *   PARITY_<NAME>     what the examples' {NAME} placeholders stand for (real SKUs / ASINs are never written in git):
 *                     PARITY_SP_SKU, PARITY_CPC_SKU, PARITY_SP_ASIN, PARITY_CPC_ASIN, PARITY_PT (a product type both
 *                     brands sell, e.g. PILLOW), PARITY_COMP_ASINS (1–5 other sellers' ASINs, comma-separated),
 *                     PARITY_SP_FEED_ID, PARITY_CPC_FEED_ID (a feed each brand sent before),
 *                     PARITY_SP_REPORT_ID, PARITY_CPC_REPORT_ID (a listings report each brand asked for: lh:create's
 *                     reportId, once it is DONE), PARITY_SP_APLUS_DOC, PARITY_CPC_APLUS_DOC (an A+ document key each)
 *                     batch 7c: PARITY_SP_SQP_ID, PARITY_CPC_SQP_ID (a Search Query Performance report each brand asked
 *                     for — listing:sqpAsk's reportId, once DONE), PARITY_SP_BASKET_ID, PARITY_CPC_BASKET_ID (a Market
 *                     Basket report each — listing:basketAsk's reportId, once DONE)
 *                     batch 4: PARITY_SP_AGE_REPORT_ID, PARITY_CPC_AGE_REPORT_ID (an FBA Inventory Planning report each
 *                     brand asked for — age:create's reportId, once DONE)
 *                     batch 5: PARITY_BA_TERMS_ID, PARITY_BA_SQP_ID (a Brand Analytics report ba:create asked for — Search
 *                     Terms and SQP, Ridhi's keys — once DONE)
 *                     batch 6: PARITY_WEEK_START, PARITY_WEEK_END (a Sunday and the Saturday after it, within the last
 *                     90 days: ads:ppcRange and traffic:create ask for that week), PARITY_SP_PPC_REPORT_ID,
 *                     PARITY_CPC_PPC_REPORT_ID (an Ads report each brand asked for with ads:ppcRange, once COMPLETED),
 *                     PARITY_SP_TRAFFIC_REPORT_ID, PARITY_CPC_TRAFFIC_REPORT_ID (a Sales & Traffic report each —
 *                     traffic:create's reportId), PARITY_SP_TRAFFIC_DOC, PARITY_CPC_TRAFFIC_DOC (its reportDocumentId,
 *                     once DONE — traffic:status's doc)
 *   PARITY_AI         '1' = also run the ai:ask examples that call Claude (they COST MONEY, on both sides). Not set / any
 *                     other value = only ai:ask task=status (free: no Claude call).
 *   PARITY_POST       '1' = also send the POST examples (batch 9: "POST lads:put", "POST lads:drop", "POST ai:sales_insight").
 *                     Each one is REFUSED BEFORE ANYTHING IS SAVED on either side (a brand that is not one, no months, a
 *                     month never uploaded, a brand that is not SP/CPC/ALL) — except ai:sales_insight's second, which is
 *                     PAID (PARITY_AI=1 too): saiTest's made-up week (SP, 2000-01-02), which calls Claude once on each side
 *                     and is then kept there as one of the 12 kept weeks, as running saiTest in the editor does.
 *                     POSTs carry WRITE_KEY (else API_KEY) — the droplet's own, which must equal old Sellora's — and, when
 *                     set, PARITY_ID_TOKEN: a signed-in person's Firebase ID token, PASTED IN THE SHELL FOR THAT ONE RUN
 *                     (never saved anywhere; it stops working within an hour). Without it both sides answer their
 *                     sign-in refusal. A POST is never sent by hand (node tools/parity.ts "POST …" is refused).
 *                     batch 8 (Vishesh): "POST ai:plan" — both examples are refused BEFORE ANY CLAUDE CALL on either side (a
 *                     brand that is not SP/CPC/ALL; no rows to plan): nothing is spent or counted. No paid example: a real
 *                     plan calls Claude and counts towards the 6 plans a brand may have a day (checked with test data).
 *   PARITY_DD         '1' = also run the dd example that calls DataDive (it MAY COST DataDive credits, on both sides: not
 *                     checked yet — look at the DataDive plan before turning it on). Not set / any other value = only the
 *                     dd example that is refused before DataDive is called (free).
 *
 * GET only, except the vetted POST examples above (PARITY_POST=1). Anything that CHANGES something (POST: listing patches,
 * sends, mail, MCF, a real ads upload) is never sent from here — it is checked with test data instead. notify:approval's
 * examples have no valid address, so neither side sends mail.
 * lh:create, listing:sqpAsk, listing:basketAsk, age:create and traffic:create ask Amazon for a report (a read): each run makes
 * one new report on each side.
 * batch 6: the Ads API refuses a second IDENTICAL report request (425). ads:ppcRange answers that with the report it already
 * has (status DUPLICATE, dup: true: ignored), but ads:ppcCreate does not: whichever side asks second gets an error, so its
 * examples are HELD (checked with test data; run it by hand on one side). ads:ppcStatus's url is a fresh signed link on
 * every call (ignored). daily:sales / weekly:sales read Sellora's copy of the orders: run erp-copy first, as for sales30.
 * ai:ask task=learn_style is never an example: it starts a paid learning (batch 12d: here once the house-style timer is live).
 * sales30 / sales30:chunk read Sellora's hourly copy of the ERP's orders (batch 2): run `npm run erp-copy --prefix backend`
 * just before, or a month the ERP rewrote in the last hour can differ.
 * batch 3: asin, children and research read LIVE Amazon data (prices, offers, BSR): a price that moved between the two asks
 * shows as a difference — ask again. research's batch pricing is heavily rate-limited and both sides use the same keys, so
 * its dbg.priceErr may differ (ignored). children also reads Sellora's copy of the orders: run erp-copy first, as for sales30.
 * batch 13 (Vishesh): THE TIMERS' CACHES, compared through a SIDE COPY (docs/runbook.md "Ads timers: side runs"):
 *   node tools/parity.ts --side cache=weekly          Apps Script's ?cache=weekly against Sellora's ?cache=side_weekly
 *   node tools/parity.ts --side batch-13a             every cache of a part (SIDE_BATCHES below), one after another
 *   A by-hand run (`npm run adsjobs --prefix backend -- nightly --until-done`, on the droplet, AFTER Apps Script's own pass
 *   that day) writes side_<name>; the real <name> stays the mirror's. Both copies must be from the SAME DAY (their `at`),
 *   else nothing is compared (exit 2): yesterday's Apps Script cache against today's side copy differs on purpose.
 *   `at`, `stAt` (when each was built) and `against` (v2's check: when the weekly it checked against was built) are ignored;
 *   so are the cache=* fields above. Groups: batch-13a (the nightly), batch-13b (v2).
 *   PPC from Amazon (21 Dec 2026, docs/fill-listing.md): batch-13d-ent (adEntities), batch-13c-ads (matchAds) and
 *   batch-13d-dec (the six dec caches) check one timer each, before its switch.
 * batch 11 (Vishesh): --side batch-11 = the nightly's daily (11a) and the live job's caches (11b: recent, adsDay,
 *   monthAsin, amzPage), after `sellora adsjobs live --reset --until-done` (side runs only in Apps Script's quiet gaps). The
 *   day of a copy is its `at`, except adsDay (no `at`: its newest day) and monthAsin (`day`: the Pacific day of the pass).
 *   In amzPage, when each report was collected and the inventory (not in Sellora yet, decision B) are ignored.
 * batch 12b (Vansh): --side batch-12b = apmTick's lmAplus_Mods_SP / _CPC, after `sellora adsjobs apm --until-done` (a side run
 *   starts only once Apps Script's module read of the day is done). Ignored: when each document was read and the tab finished
 *   (`at`, `atMs`) and `calls`. A document Amazon failed on for one side only shows as a difference: run it again the next day.
 * batch 12c (Vansh): --side batch-12c = kwsTick's kwScout, after `sellora adsjobs kws --reset --until-done` (a side run only while
 *   Apps Script's scout is not running; it never asks Apps Script to run). Ignored: the times (`at`, `ms`) and `by`. The
 *   bestsellers' ranks move all day, so SMALL DIFFERENCES ARE EXPECTED even right after Apps Script's run (an item's rank,
 *   an item in or out of the top 25, a word's count): compare the same product types, the same shape, similar top words.
 * batch 14 (Vishesh): NOTHING TO COMPARE. cache=reimbPaid, cache=reimbLedger and cache=reimbInbound are NEW: Apps Script has no
 * writer (it answers "nothing cached" for them), so they are in no batch group here; they are checked with stand-ins
 * (backend/test/reimb-14-*.test.ts) and by `npm run reimb` on the droplet (docs/runbook.md).
 * batch 12a (Vishesh): --side batch-12a = lmTick's caches: lmMeta, every part tab Apps Script's own lmMeta names (its last
 *   full pass's lmListings_<b>_<P>_<i> and lmCatalog_<b>_<P>_<i>: the group is built when it runs) and lmAplus_SP,
 *   lmAplus_CPC. After `sellora adsjobs lm --reset --until-done` (the side run goes only once Apps Script's latest due full
 *   pass has finished; after 13:00 it also reads A+). The day of lmMeta is its lastFull.finishedAt; of a part tab or an A+
 *   tab its `at`. lmTick's times, call counts, errors and notes are ignored (SIDE_IGNORE_LM). Apps Script's light pass keeps
 *   updating its part tabs every 10 minutes: a listing that changed since the side run shows as a difference — compare soon
 *   after the side run, and look at that SKU before calling it a bug.
 * Exit 0 = same answer, 1 = differences, 2 = not set up. */
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { diffJson, describe } from '../backend/src/core/lib/diff.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const GOLDEN = join(HERE, '..', 'backend', 'test', 'golden');

/** NO SHOPIFY (19 Dec 2026, Vansh — a deliberate change): new Sellora sells only on Amazon and never sends these fields
 *  (Ridhi's / CPC's Shopify store in live:yoy, live:hist, daily:recent and the live job's caches). Apps Script still does:
 *  they are ignored, at any depth, wherever they appear in those answers and caches. */
export const SHOP_FIELDS = ['shop', 'SHOP', 'SHOP_CPC', 'shopCpcFrom', 'shopError', 'shopCpcErr'];
/** The routes whose answers carried Shopify: SHOP_FIELDS are ignored there on top of IGNORE (kept apart from IGNORE, whose
 *  batch-5 entries a test pins). */
export const SHOP_ROUTES = ['live:yoy', 'live:hist', 'daily:recent'];
/** Everything ignored for one route: IGNORE's fields, and SHOP_FIELDS on SHOP_ROUTES. */
export function routeIgnore(route: string): string[] {
  const base = IGNORE[route] ?? (route.startsWith('cache=') ? IGNORE['cache=*']! : []);
  return SHOP_ROUTES.includes(route) ? [...base, ...SHOP_FIELDS] : base;
}

/** Fields that change on every call, per route. Add to this as routes move. */
export const IGNORE: Record<string, string[]> = {
  'cache=*': ['at', 'updatedAt', 'built', 'stamp'],
  // lfixSchema_ adds _required only when something was NOT in its 6-hour cache: the two backends' caches differ
  'lfix:schema': ['_required'],
  // each side asks Amazon for its own report: the ids differ
  'lh:create': ['reportId'],
  // the moment the document was read
  'lh:aplusdoc': ['readAt'],
  // MailApp.getRemainingDailyQuota(): SMTP has no such number, the new backend answers null
  'notify:approval': ['quotaLeft'],
  // batch 7c: each side asks Amazon for its own report
  'listing:sqpAsk': ['reportId'],
  'listing:basketAsk': ['reportId'],
  // each side keeps its own AI log (its own month's spend), and Claude never answers the same words twice
  'ai:ask': ['monthUsd', 'costUsd', 'result', 'why', 'cached', 'model'],
  // the moment of the scan
  'sales30': ['at'],
  'sales30:chunk': ['at'],
  // batch 3: the second side may be rate-limited by the first side's pricing calls (same keys)
  'research': ['priceErr'],
  // batch 4: each side asks Amazon for its own report
  'age:create': ['reportId', 'at', 'shared'],   // at, shared: new Sellora only (one report shared for 30 minutes, 24 Dec 2026)
  // batch 5: the moment of the answer. live:yoy's `ads` is null here until batch 11 moves liveAdsTick_ (LIVE_ADS_<b> is a
  // stored value Apps Script's 15-minute job writes; the mirror cannot copy it) — "SHADOW: switch only after batch 11".
  // `at` there is meta.at (when Meta was asked).
  'live:yoy': ['asOf', 'ads', 'at'],
  'live:range': ['asOf'],
  'daily:recent': ['at'],
  // Apps Script's month pass moves while the examples run (run `sellora mirror` just before, for the rest)
  'live:months': ['building'],
  'ba:create': ['reportId'],
  // batch 6: each side's own report (ppcRange: the second side gets Amazon's DUPLICATE answer); a fresh signed link;
  // the moment of the scan
  'ads:ppcCreate': ['reportId', 'status'],
  'ads:ppcRange': ['reportId', 'status', 'dup'],
  'ads:ppcStatus': ['url'],
  'traffic:create': ['reportId'],
  'daily:sales': ['at'],
  'weekly:sales': ['at'],
  // AHEAD OF THE LIVE APPS SCRIPT (15 Dec 2026, decided with Vishesh: "correct, not just the same"). New Sellora answers
  // from ridhi-apps devA (25 Nov: Amazon's stock on the way, per row); the live Apps Script still runs main, which has
  // not got it. The extra fields are real Amazon numbers that the new page reads (sales/forecast.js, core/stock-doc.js),
  // so they stay. Drop this line once ridhi-apps main has devA's InventoryAge.gs.
  'age:poll': ['inb', 'inbCols'],
  // batch 9: Claude's own words, the model that answered, and each side's own budget (two separate monthly counts, risk 9)
  'POST ai:sales_insight': ['text', 'model', 'cached', 'costUsd', 'monthUsd', 'limitUsd'],
};

/** New Sellora's answer made comparable with the live Apps Script where new Sellora is AHEAD of it on purpose (a field
 *  the ridhi-apps devA code added that main, which the live Apps Script runs, has not got yet). Only what the old answer
 *  lacks is dropped; every value both sides have is still compared. Drop an entry once ridhi-apps main catches up.
 *  traffic:fetch — devA (12 Nov 2026) adds a 5th number per ASIN, buyBoxPageViews (Amazon's buyBoxPercentage ×
 *  pageViews); main still gives 4 [sessions, pageViews, unitsOrdered, orderedProductSales]. The page reads the 5th
 *  (Product Performance "Why did it move?"), so new Sellora keeps it.
 *  age:poll — since 2 Jan 2027 new Sellora sends every row of the stock report; Apps Script stops at 3,000. */
export const AHEAD: Record<string, (oldBody: unknown, newBody: unknown) => unknown> = {
  'traffic:fetch': (oldBody, newBody) => {
    const o = obj(obj(oldBody).asins), n = obj(newBody), na = obj(n.asins);
    if (!Object.keys(na).length) return newBody;
    const asins: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(na)) {
      const len = Array.isArray(o[k]) ? (o[k] as unknown[]).length : 4;
      asins[k] = Array.isArray(v) && v.length > len ? v.slice(0, len) : v;
    }
    return { ...n, asins };
  },
  'age:poll': (oldBody, newBody) => {
    const o = obj(oldBody).rows, n = obj(newBody).rows;
    return Array.isArray(o) && Array.isArray(n) && o.length === 3000 && n.length > 3000 ? { ...obj(newBody), rows: n.slice(0, 3000) } : newBody;
  },
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

/** Two example requests per ported route (batch 7a first). {NAME} = the setting PARITY_NAME. */
export const EXAMPLES: Record<string, string[][]> = {
  'limg:get': [['brand=SP', 'sku={SP_SKU}'], ['brand=CPC', 'asin={CPC_ASIN}']],
  'lfix:get': [['brand=SP', 'sku={SP_SKU}'], ['brand=CPC', 'sku={CPC_SKU}']],
  'lfix:schema': [['brand=SP', 'pt={PT}', 'attrs=item_name,bullet_point,color'], ['brand=CPC', 'pt={PT}', 'attrs=size,material,nope_not_an_attribute']],
  'lfix:history': [[], ['sku={SP_SKU}']],
  'lfix:content': [['brand=SP', 'skus={SP_SKU}'], ['brand=CPC', 'skus={CPC_SKU},NOT-A-REAL-SKU']],
  'lfix:cat': [['brand=SP', 'asins={SP_ASIN}'], ['brand=CPC', 'asins={CPC_ASIN},{SP_ASIN}']],
  'lfix:comp': [['brand=SP', 'asins={COMP_ASINS}'], ['brand=CPC', 'asins={COMP_ASINS}']],
  'lfeed:status': [['brand=SP', 'feedId={SP_FEED_ID}'], ['brand=CPC', 'feedId={CPC_FEED_ID}']],
  'lfeed:log': [['brand=SP'], ['brand=CPC']],
  'limg:history': [[], ['sku={SP_SKU}']],
  'limg:page': [['brand=SP', 'pages=1'], ['brand=CPC', 'count=1', 'after=2025-01-01T00:00:00Z', 'before=2025-07-01T00:00:00Z']],
  // batch 7b
  'lh:create': [['brand=SP'], ['brand=CPC']],
  'lh:poll': [['brand=SP', 'id={SP_REPORT_ID}'], ['brand=CPC', 'id={CPC_REPORT_ID}']],
  'lh:content': [['brand=SP', 'asins={SP_ASIN}'], ['brand=CPC', 'asins={CPC_ASIN},{SP_ASIN}']],
  'lh:aplusasin': [['brand=SP', 'asins={SP_ASIN}'], ['brand=CPC', 'asins={CPC_ASIN},{SP_ASIN}']],
  'lh:aplusdoc': [['brand=SP', 'doc={SP_APLUS_DOC}'], ['brand=CPC', 'doc={CPC_APLUS_DOC}', 'asins=1']],
  'lh:bsr': [['brand=SP', 'asins={SP_ASIN}'], ['brand=CPC', 'asins={CPC_ASIN},{SP_ASIN}']],
  // no valid address in either: nothing is sent by Apps Script or by the new backend
  'notify:approval': [['to=nobody'], ['brand=CPC', 'to=a@b, c d@e.f', 'subj=parity']],
  // batch 7c (POST listing:review is never sent from here: checked with test data)
  'listing:review': [['brand=SP', 'asin={SP_ASIN}'], ['brand=CPC', 'asin={CPC_ASIN}', 'target=120']],
  'ai:ask': [['task=status'], ['task=title', 'brand=SP', 'sku={SP_SKU}']],           // the second one is PAID: PARITY_AI=1 only
  'listing:sqpAsk': [['brand=SP', 'asin={SP_ASIN}'], ['brand=CPC', 'period=WEEK', 'asin={CPC_ASIN}', 'back=1']],
  'listing:periods': [['period=MONTH', 'n=3'], ['period=WEEK', 'n=5']],
  'listing:sqpGet': [['brand=SP', 'id={SP_SQP_ID}', 'asin={SP_ASIN}'], ['brand=CPC', 'id={CPC_SQP_ID}', 'asin={CPC_ASIN}']],
  'listing:basketAsk': [['brand=SP'], ['brand=CPC', 'period=QUARTER', 'back=1']],
  'listing:basketGet': [['brand=SP', 'id={SP_BASKET_ID}'], ['brand=CPC', 'id={CPC_BASKET_ID}']],
  'listing:basketAll': [['brand=SP', 'id={SP_BASKET_ID}'], ['brand=CPC', 'id={CPC_BASKET_ID}']],
  'sales30': [[], ['brand=CPC']],
  'sales30:chunk': [['book=0', 'start=2', 'n=500'], ['book=1', 'start=2', 'n=500']],
  // batch 3 (always Ridhi's keys: brand is ignored by these routes, on both sides)
  'asin': [['asin={SP_ASIN}'], ['asin=https://www.amazon.com/dp/{CPC_ASIN}?th=1', 'price=29.99']],
  'children': [['children={SP_ASIN}'], ['children=https://www.amazon.com/dp/{CPC_ASIN}', 'brand=CPC']],
  'research': [['research=pillow cover', 'count=10'], ['research=cotton cushion cover', 'count=5', 'fo=cotton']],
  // the first calls DataDive (PARITY_DD=1 only); the second is refused before DataDive is called (free)
  'dd': [['dd=/v1/niches?pageSize=50'], ['dd=/v2/niches']],
  // batch 4 (Vishesh): FBA inventory age, per brand
  'age:create': [['brand=SP'], ['brand=CPC']],
  'age:poll': [['brand=SP', 'id={SP_AGE_REPORT_ID}'], ['brand=CPC', 'id={CPC_AGE_REPORT_ID}']],
  // batch 5. Finished past days: their figures no longer move (live:yoy, live:range). Run `sellora mirror` (live:hist,
  // live:months) and `sellora erp-copy` (daily:recent, sales:chunk, sales:cat) just before. ba:* always use Ridhi's keys.
  'daily:recent': [['days=5'], ['days=30']],
  'live:yoy': [['brand=SP', 'day=2026-11-27', 'ly=2025-11-28'], ['brand=CPC', 'day=2026-12-01', 'ly=2025-12-02']],
  'live:range': [['brand=SP', 'from=2026-11-15', 'to=2026-12-01'], ['brand=CPC', 'from=2026-11-20', 'to=2026-11-30', 'shift=365']],
  'live:hist': [['day=2026-12-01'], []],
  'live:months': [[], ['brand=CPC']],
  'ba:create': [['type=terms', 'period=WEEK'], ['type=sqp', 'period=MONTH', 'asin={SP_ASIN}']],
  'ba:poll': [['id={BA_TERMS_ID}'], ['id={BA_SQP_ID}']],
  'sales:cat': [['brand=SP'], ['brand=CPC']],
  'sales:chunk': [['book=0', 'start=2', 'rows=5000'], ['book=1', 'start=2', 'rows=5000']],
  // batch 6 (Vishesh): the ads reads
  'ads:profiles': [[], ['brand=CPC']],                                       // both brands in one answer; brand= is ignored
  'ads:ppcCreate': [['brand=SP'], ['brand=CPC', 'days=7']],                  // HELD: the second identical ask is refused (425)
  'ads:ppcRange': [['brand=SP', 'start={WEEK_START}', 'end={WEEK_END}'], ['brand=CPC', 'start={WEEK_START}', 'end={WEEK_END}']],
  'ads:ppcStatus': [['brand=SP', 'id={SP_PPC_REPORT_ID}'], ['brand=CPC', 'id={CPC_PPC_REPORT_ID}']],
  'ads:ppcFetch': [['brand=SP', 'id={SP_PPC_REPORT_ID}', 'gran=both'], ['brand=CPC', 'id={CPC_PPC_REPORT_ID}', 'gran=day']],
  'daily:sales': [['book=0', 'start=2', 'n=500', 'days=60'], ['book=1', 'start=2', 'n=500']],
  'imgs': [['imgs={SP_ASIN}', 'brand=SP'], ['imgs={CPC_ASIN},{SP_ASIN},N/A', 'brand=CPC']],
  'parents': [['parents={SP_ASIN}', 'brand=SP'], ['parents={CPC_ASIN},{SP_ASIN}', 'brand=CPC']],
  'weekly:sales': [['book=0', 'start=2', 'n=500', 'weeks=8'], ['book=1', 'start=2', 'n=500']],
  'weekly:keys': [[], ['weeks=8']],
  'traffic:create': [['brand=SP', 'start={WEEK_START}', 'end={WEEK_END}'], ['brand=CPC', 'start={WEEK_START}', 'end={WEEK_END}']],
  'traffic:status': [['brand=SP', 'id={SP_TRAFFIC_REPORT_ID}'], ['brand=CPC', 'id={CPC_TRAFFIC_REPORT_ID}']],
  'traffic:fetch': [['brand=SP', 'doc={SP_TRAFFIC_DOC}'], ['brand=CPC', 'doc={CPC_TRAFFIC_DOC}']],
  // batch 9 (Vansh): POSTs — the words are the body's fields (a value starting with { or [ is JSON). Sent only with
  // PARITY_POST=1. Each is refused before anything is saved: nothing is written on either side.
  'POST lads:put': [['brand=X', 'kind=sp'], ['brand=CPC', 'kind=sb', 'months={"2026-1":[["B0X","S",1,2,3,4,5,6]]}']],
  'POST lads:drop': [['brand=SP', 'kind=sp', 'month=1999-01'], ['brand=CPC', 'kind=sb', 'month=1999-01']],
  'POST ai:sales_insight': [['brand=XX', 'week=2026-11-15'],          // free: refused before Claude
    ['brand=SP', 'week=2000-01-02', 'facts={"brand":"Ridhi","week":"Nov 15-21","weekBefore":"Nov 8-14","direction":"fell","change":"$9,400","changePct":"−12.3%","topMoverShare":"41%","movers":[{"name":"Test Napkins Set of 4","change":"−$3,850","changePct":"−62%","driver":"out of stock — 0 FBA units as of 23 Nov; 3 days without a sale"},{"name":"Test Tablecloth","change":"+$1,200","changePct":"+18%","driver":"price −10%"}],"everythingElse":"−$6,750"}']],   // PAID: saiTest's made-up week (PARITY_AI=1 too)
  // batch 8 (Vishesh): Plan my moves. Sent only with PARITY_POST=1; both are refused before Claude (no paid example).
  'POST ai:plan': [['brand=XX', 'rows=[{"k":"parity-1","what":"parity test","sp":1}]'], ['brand=SP', 'day=2000-01-02', 'rows=[]']],
  // batch 12c-2 (Vansh): the keyword scout. status: the same only after `sellora adsjobs state:copy KWS_STATE` (each side
  // answers from its own KWS_STATE; brand= is ignored on both). run is HELD (it would start a real scan on both sides).
  'kwscout:status': [[], ['brand=CPC']],
  'kwscout:run': [[], ['types=chair pad~chair pads~CHAIR_PAD']],
};
/** Examples that cost money (the index in EXAMPLES[route]): run only when the route's switch (PAID_SWITCH) is '1'. */
export const PAID: Record<string, number[]> = { 'ai:ask': [1], 'dd': [0], 'POST ai:sales_insight': [1] };
/** The setting that turns a route's paid examples on, and why they are off by default. */
export const PAID_SWITCH: Record<string, { flag: string; why: string }> = {
  'ai:ask': { flag: 'PARITY_AI', why: 'it calls Claude (costs money)' },
  'dd': { flag: 'PARITY_DD', why: 'it calls DataDive (may cost DataDive credits)' },
  'POST ai:sales_insight': { flag: 'PARITY_AI', why: 'it calls Claude (costs money)' },
};
/** POST examples are sent only with PARITY_POST=1 (each is refused before anything is saved). */
export const POST_SWITCH = { flag: 'PARITY_POST', why: 'a POST (each example is refused before anything is saved)' };
const BATCH_10_HELD = 'it changes a real listing on Amazon (both sides would send it) — checked with test data and the old .gs '
  + 'code side by side (backend/test/listing-10-*.test.ts); goes live only by the rule in docs/ownership.md ("Batch 10")';
/** Routes whose examples wait (why). A GET is still runnable by hand: node tools/parity.ts <route> (a POST never is).
 *  Batch 2 filled the orders table, so sales30 / sales30:chunk run again. Batch 6: ads:ppcCreate (Amazon refuses the second
 *  identical ask). Batch 10: the five listing writes. */
export const HELD: Record<string, string> = {
  'ads:ppcCreate': 'the Ads API refuses a second identical report request (425), so the side that asks second always fails — '
    + 'checked with test data (backend/test/ads-6-ppc.test.ts); by hand, ask one side only',
  // batch 10 (Vansh): the listing WRITES to Amazon. No examples, never sent by parity (a by-hand POST is refused too): the
  // real send would change a real listing on BOTH sides. Proved instead against the old .gs code run side by side, with a
  // stand-in Amazon (backend/test/listing-10-*.test.ts). Go-live rule: docs/ownership.md, "Batch 10".
  'POST limg:patch': BATCH_10_HELD,
  'POST lfix:patch': BATCH_10_HELD,
  'POST lcreate:put': BATCH_10_HELD,
  'POST lfeed:send': BATCH_10_HELD,
  'POST limg:upload': 'it saves a picture in the storage of each side (a Drive file in Apps Script) — checked with test data '
    + '(backend/test/listing-10-*.test.ts) against the old .gs code',
  // batch 12c-2 (Vansh)
  'kwscout:run': 'it starts a real keyword scan (Amazon catalogue searches) on both sides — checked with test data and the old .gs '
    + '(backend/test/listing-12c-kws.test.ts); compare kwscout:status and --side batch-12c instead',
};

/** The examples --examples runs for a route: not HELD, a POST only with PARITY_POST=1, and the PAID ones only when the
 *  route's switch is '1'. */
export function runnable(route: string, env: Record<string, string | undefined>): { index: number; words: string[] }[] {
  if (HELD[route]) return [];
  if (route.startsWith('POST ') && env[POST_SWITCH.flag] !== '1') return [];
  const on = PAID_SWITCH[route] ? env[PAID_SWITCH[route].flag] === '1' : false;
  return (EXAMPLES[route] ?? []).map((words, index) => ({ index, words }))
    .filter(x => !(PAID[route] ?? []).includes(x.index) || on);
}
export const BATCHES: Record<string, string[]> = {
  'batch-7a': ['lfix:get', 'lfix:schema', 'lfix:history', 'lfix:content', 'lfix:cat', 'lfix:comp', 'limg:get', 'limg:history', 'limg:page', 'lfeed:status', 'lfeed:log'],
  'batch-7b': ['lh:create', 'lh:poll', 'lh:content', 'lh:aplusasin', 'lh:aplusdoc', 'lh:bsr', 'notify:approval'],
  'batch-7c': ['listing:review', 'ai:ask', 'listing:sqpAsk', 'listing:periods', 'listing:sqpGet', 'listing:basketAsk', 'listing:basketGet',
    'listing:basketAll', 'sales30:chunk', 'sales30'],
  'batch-3': ['asin', 'children', 'research', 'dd'],
  'batch-4': ['age:create', 'age:poll'],
  'batch-5': ['daily:recent', 'live:yoy', 'live:range', 'live:hist', 'live:months', 'ba:create', 'ba:poll', 'sales:cat', 'sales:chunk'],
  'batch-6': ['ads:profiles', 'ads:ppcCreate', 'ads:ppcRange', 'ads:ppcStatus', 'ads:ppcFetch', 'daily:sales', 'imgs', 'parents',
    'weekly:sales', 'weekly:keys', 'traffic:create', 'traffic:status', 'traffic:fetch'],
  'batch-8': ['POST ai:plan'],
  'batch-9': ['POST lads:put', 'POST lads:drop', 'POST ai:sales_insight'],
  'batch-10': ['POST limg:patch', 'POST lfix:patch', 'POST lcreate:put', 'POST lfeed:send', 'POST limg:upload'],
  'batch-12c': ['kwscout:status', 'kwscout:run'],             // Vansh, 12c-2 (run: HELD); kwScout itself: --side batch-12c
};

/** batches 13 and 11 (Vishesh): the caches each timer part writes, compared with --side (Apps Script's <name> against
 *  Sellora's side_<name>). */
export const SIDE_BATCHES: Record<string, string[]> = {
  'batch-11a': ['daily'],                                    // the nightly's daily + shop steps (a side nightly writes side_daily)
  'batch-11': ['daily', 'recent', 'adsDay', 'monthAsin', 'amzPage'],   // 11a's daily and the live job's (11b); shopCPC: no Shopify (19 Dec)
  'batch-13a': ['weekly', 'dailyAsin', 'ads', 'adsAsin', 'adsAsinDay', 'srchTerm', 'targeting', 'adGroup', 'placement', 'sessions'],
  'batch-13b': ['v2_weekly', 'v2_dailyAsin', 'v2_adsAsin', 'v2_adsAsinDay'],
  'batch-13c': ['matchBiz', 'matchAds'],                    // matchTick (13c): cumulative — a side copy starts from the mirror's
  'batch-13c-biz': ['matchBiz'],                            // the sales part alone (timer matchbiz, 21 Dec): the first cache built from Amazon
  'batch-sales-2': ['daily', 'weekly', 'dailyAsin', 'v2_weekly', 'v2_dailyAsin'],   // the sales halves of nightly + v2, from Sellora's own orders (timer nightlysales, 2 Jan 2027)
  'batch-13d': ['adEntities', 'stSettled', 'stRecent', 'tgtSettled', 'tgtRecent', 'plcSettled', 'plcRecent'],   // entTick, decTick (the Ads store)
  // PPC from Amazon (21 Dec 2026, docs/fill-listing.md): one group per timer, checked before that timer's switch
  'batch-13d-ent': ['adEntities'],                          // entTick alone (step 1), after `sellora adsjobs ent`
  'batch-13c-ads': ['matchAds'],                            // the PPC part of matchTick alone (timer match, step 2)
  'batch-13d-dec': ['stSettled', 'stRecent', 'tgtSettled', 'tgtRecent', 'plcSettled', 'plcRecent'],   // decTick alone (step 3)
  // batch 12a (lmTick): the fixed names; the part tabs Apps Script's lmMeta names are added after lmMeta when it runs (lmSideNames)
  'batch-12a': ['lmMeta', 'lmAplus_SP', 'lmAplus_CPC'],
  'batch-12b': ['lmAplus_Mods_SP', 'lmAplus_Mods_CPC'],     // apmTick (Vansh, 12b): the A+ documents' modules, after Apps Script's read of the day
  'batch-12c': ['kwScout'],                                 // kwsTick (Vansh, 12c): the keyword scout, after a run of Apps Script's (ranks move: see below)
};
/** The Listing cache's names, from lmMeta: a COPY of core/jobs/cache-mirror.ts lmNamesFrom, line for line. The backend
 *  image carries only this file and core/lib/diff.ts (backend/Dockerfile), so parity.ts imports nothing else from
 *  backend/src (backend/test/parity-imports.test.ts checks both: the same names as core's, and the imports). */
export const PARITY_LM_BRANDS = ['SP', 'CPC'] as const;
interface LmMeta {
  parts?: { listings?: Record<string, string[]>; catalog?: Record<string, string[]> };
  aplus?: Record<string, { tab?: string }>;
}
export function lmNamesFrom(meta: unknown): string[] {
  const m = (meta ?? {}) as LmMeta, out: string[] = [];
  for (const kind of ['listings', 'catalog'] as const) for (const tabs of Object.values(m.parts?.[kind] ?? {})) if (Array.isArray(tabs)) out.push(...tabs.map(String));
  for (const a of Object.values(m.aplus ?? {})) if (a?.tab) out.push(String(a.tab));
  for (const b of PARITY_LM_BRANDS) out.push('lmAplus_' + b, 'lmAplus_Mods_' + b);
  return [...new Set(out)].filter(n => /^lm(Listings_|Catalog_|Aplus_)/.test(n));
}
/** batch 12a: lmMeta, then the names Apps Script's lmMeta gives as the mirror reads them (lmNamesFrom above: the part
 *  tabs — listings, then catalog — and lmAplus_<b>), without apmTick's lmAplus_Mods_<b> (batch 12b). */
export function lmSideNames(meta: unknown): string[] {
  return ['lmMeta', ...lmNamesFrom(meta).filter(n => !/^lmAplus_Mods_/.test(n))];
}
/** batch 12a: lmTick's fields that differ on purpose — when each piece was read or written (readAt, rAt, atMs, startedAt,
 *  finishedAt, upTo, triedAt), the next runs (nextRun), the latest light pass (lastLight, kind), how many calls it took
 *  (calls: retries and pages differ) and the run's own errors and notes. */
export const SIDE_IGNORE_LM = ['readAt', 'rAt', 'atMs', 'startedAt', 'finishedAt', 'upTo', 'triedAt', 'nextRun', 'lastLight', 'kind', 'calls', 'errors', 'notes'];
const LM_NAME = /^lm(Meta$|Listings_|Catalog_|Aplus_)/;
/** When each copy was built: never the same on the two sides. `against` (13b: v2's check) is the time of the weekly copy
 *  it compared with. */
export const SIDE_IGNORE = [...new Set([...IGNORE['cache=*']!, 'at', 'stAt', 'against', ...SHOP_FIELDS.filter(k => k !== 'shop')])];
/** batch 11b: fields of ONE cache that differ on purpose. amzPage: when each side collected each report, and the inventory
 *  (decision B: not in Sellora yet — Sellora keeps the mirrored copy with invErr "not in Sellora yet", Apps Script reads it
 *  every hour). */
export const SIDE_IGNORE_OF: Record<string, string[]> = {
  amzPage: ['trAt', 'trLyAt', 'ageAt', 'sqpAt', 'baskAt', 'inv', 'invErr', 'invReadAt'],
  // batch 12b (Vansh): when the tab was finished (atMs; `at` and each document's `at` are ignored for every cache) and how
  // many calls that side's read took (a retry on one side only)
  lmAplus_Mods_SP: ['atMs', 'calls'],
  lmAplus_Mods_CPC: ['atMs', 'calls'],
  // batch 12c (Vansh): when the run and each type were done (ms; `at` is ignored everywhere), who started it (weekly / run now)
  kwScout: ['ms', 'by'],
};
/** Everything ignored for one cache: SIDE_IGNORE, its own SIDE_IGNORE_OF, and lmTick's (batch 12a) for its names. */
export function sideIgnore(name: string): string[] {
  return [...SIDE_IGNORE, ...(SIDE_IGNORE_OF[name] ?? []), ...(LM_NAME.test(name) ? SIDE_IGNORE_LM : [])];
}

/** The day a ?cache= answer was built: data.at's 'yyyy-MM-dd' (the timers write 'yyyy-MM-dd HH:mm'); null = none. */
export function cacheDay(body: unknown): string | null {
  const at = (body as { data?: { at?: unknown } } | null)?.data?.at;
  const m = typeof at === 'string' ? /^(\d{4}-\d{2}-\d{2})/.exec(at) : null;
  return m ? m[1]! : null;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** The day a side copy is for: cacheDay, except adsDay (it has no `at`: its newest day, the day before it was collected),
 *  monthAsin (`day`: the Pacific day its pass is for; `at` is when the pass ended) and lmMeta (its last FULL pass's
 *  finishedAt: `finishedAt` moves on with every light pass, and lmMeta has no `at`). */
export function sideDay(name: string, body: unknown): string | null {
  const data = (body as { data?: Record<string, unknown> } | null)?.data;
  if (name === 'adsDay') {
    const days = Object.values(data ?? {}).flatMap(b => (b && typeof b === 'object' ? Object.keys(b) : [])).filter(k => DAY_RE.test(k)).sort();
    return days.at(-1) ?? null;
  }
  if (name === 'monthAsin') return typeof data?.day === 'string' && DAY_RE.test(data.day) ? data.day : null;
  if (name === 'lmMeta') {
    const fin = (data?.lastFull as { finishedAt?: unknown } | undefined)?.finishedAt;
    const m = typeof fin === 'string' ? /^(\d{4}-\d{2}-\d{2})/.exec(fin) : null;
    return m ? m[1]! : null;
  }
  return cacheDay(body);
}

/** --side: Apps Script's ?cache=<name> against Sellora's ?cache=side_<name>, only when both are from the same day.
 *  0 = same, 1 = differences, 2 = not comparable yet (not set up, a copy missing, or two different days). */
export async function sideCompare(name: string, env: Record<string, string | undefined>): Promise<number> {
  const oldUrl = env.APPS_SCRIPT_URL, newUrl = env.PARITY_NEW_URL || 'http://localhost:3000/exec', key = env.API_KEY;
  if (!oldUrl || !key) { console.log('Set APPS_SCRIPT_URL and API_KEY (shell or .env) first.'); return 2; }
  const a = await ask(oldUrl, questionFor('cache=' + name, []), key);
  const b = await ask(newUrl, questionFor('cache=side_' + name, []), key);
  console.log(`Cache ${name}   Apps Script ${a.ms} ms · Sellora's side_${name} ${b.ms} ms (HTTP ${b.status})`);
  const okOf = (x: unknown) => (x as { ok?: unknown } | null)?.ok === true;
  if (!okOf(a.body)) { console.log('Apps Script has no ' + name + ' cache: ' + JSON.stringify(a.body).slice(0, 200)); return 2; }
  if (!okOf(b.body)) {
    console.log('Sellora has no side_' + name + ' yet. Run the timer by hand on the droplet first (docs/runbook.md "Ads timers: side runs").');
    return 2;
  }
  const dayA = sideDay(name, a.body), dayB = sideDay(name, b.body);
  if (!dayA || !dayB) { console.log('No `at` date on ' + (!dayA ? 'Apps Script\'s copy' : 'the side copy') + ': cannot tell they are from the same day.'); return 2; }
  if (dayA !== dayB) {
    console.log('Not the same day: Apps Script\'s ' + name + ' is from ' + dayA + ', the side copy from ' + dayB
      + '. Run the side copy again after Apps Script\'s pass of the same day, then compare.');
    return 2;
  }
  const mine = { ...(b.body as Record<string, unknown>), name };   // ?cache=side_X answers name: 'side_X'
  const diffs = diffJson(a.body, mine, { ignore: sideIgnore(name), tolerance: 0.005 });
  console.log(diffs.length ? `${diffs.length} difference(s):\n${describe(diffs)}` : 'Same answer.');
  return diffs.length ? 1 : 0;
}

async function sideRun(target: string): Promise<number> {
  const env = { ...envFile(), ...process.env } as Record<string, string | undefined>;
  let names = SIDE_BATCHES[target] ?? (target ? [target.replace(/^cache=/, '')] : []);
  if (target === 'batch-12a') {   // the part tabs: the ones Apps Script's own lmMeta names
    const oldUrl = env.APPS_SCRIPT_URL, key = env.API_KEY;
    if (!oldUrl || !key) { console.log('Set APPS_SCRIPT_URL and API_KEY (shell or .env) first.'); return 2; }
    const m = await ask(oldUrl, questionFor('cache=lmMeta', []), key);
    if ((m.body as { ok?: unknown } | null)?.ok !== true) { console.log('Apps Script has no lmMeta cache: ' + JSON.stringify(m.body).slice(0, 200)); return 2; }
    names = lmSideNames((m.body as { data?: unknown }).data);
  }
  if (!names.length) { console.log('Which cache? e.g. node tools/parity.ts --side cache=weekly   or   --side ' + Object.keys(SIDE_BATCHES).join(' | ')); return 2; }
  let worst = 0;
  for (const n of names) {
    if (names.length > 1) console.log('\n== side ' + n);
    worst = Math.max(worst, await sideCompare(n, env));
  }
  return worst;
}

/** The example's words with {NAME} filled from PARITY_NAME; the names that are not set, when any. */
export function fillExample(words: string[], env: Record<string, string | undefined>): { words: string[]; missing: string[] } {
  const missing: string[] = [];
  const out = words.map(w => w.replace(/\{([A-Z_]+)\}/g, (_m, n: string) => {
    const v = env['PARITY_' + n];
    if (!v) { if (!missing.includes('PARITY_' + n)) missing.push('PARITY_' + n); return ''; }
    return v;
  }));
  return { words: out, missing };
}

/* .env, if there is one — read for the names above only, never printed. */
function envFile(): Record<string, string> {
  const f = join(HERE, '..', '.env');
  if (!existsSync(f)) return {};
  const out: Record<string, string> = {};
  for (const ln of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = /^(APPS_SCRIPT_URL|PARITY_NEW_URL|API_KEY|WRITE_KEY|PARITY_(?!ID_TOKEN)[A-Z_]+)=(.*)$/.exec(ln.trim());   // the token: shell only
    if (m && m[2]) out[m[1]!] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

export function questionFor(route: string, extra: string[]): URLSearchParams {
  const q = new URLSearchParams();
  const eq = route.indexOf('='), colon = route.indexOf(':');
  if (eq > 0 && (colon < 0 || eq < colon)) q.set(route.slice(0, eq), route.slice(eq + 1));
  else if (colon > 0) q.set(route.slice(0, colon), route.slice(colon + 1));
  else q.set(route, '1');
  for (const kv of extra) { const i = kv.indexOf('='); if (i > 0) q.set(kv.slice(0, i), kv.slice(i + 1)); }
  return q;
}

/** A POST example's body: { <name>: <value> } from the route ("POST lads:put" → lads: 'put'), then each word name=value
 *  (a value starting with { or [ is read as JSON). */
export function bodyFor(route: string, words: string[]): Record<string, unknown> {
  const r = route.replace(/^POST /, ''), c = r.indexOf(':');
  const body: Record<string, unknown> = c > 0 ? { [r.slice(0, c)]: r.slice(c + 1) } : { [r]: '1' };
  for (const w of words) {
    const i = w.indexOf('=');
    if (i <= 0) continue;
    const v = w.slice(i + 1);
    body[w.slice(0, i)] = /^[{[]/.test(v) ? JSON.parse(v) : v;
  }
  return body;
}

/** One POST, as the pages send it (text/plain: no CORS preflight; Apps Script answers through a redirect). */
async function askPost(base: string, body: Record<string, unknown>, key: string, idToken: string | undefined): Promise<{ ms: number; status: number; body: unknown }> {
  const t0 = Date.now();
  const r = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, redirect: 'follow',
    body: JSON.stringify({ key, ...(idToken ? { idToken } : {}), ...body }) });
  const text = await r.text();
  let out: unknown;
  try { out = JSON.parse(text); } catch { out = { notJson: text.slice(0, 200) }; }
  return { ms: Date.now() - t0, status: r.status, body: out };
}

async function ask(base: string, q: URLSearchParams, key: string): Promise<{ ms: number; status: number; body: unknown }> {
  const u = new URL(base);
  q.forEach((v, k) => u.searchParams.set(k, v));
  u.searchParams.set('key', key);
  const t0 = Date.now();
  const r = await fetch(u, { redirect: 'follow' });
  const text = await r.text();
  let body: unknown;
  try { body = JSON.parse(text); } catch { body = { notJson: text.slice(0, 200) }; }
  return { ms: Date.now() - t0, status: r.status, body };
}

/** --examples <route | batch>: every example request, one after another. Exit 0 = all the same. */
async function examples(target: string): Promise<number> {
  const env = { ...envFile(), ...process.env } as Record<string, string | undefined>;
  const routes = BATCHES[target] ?? (EXAMPLES[target] ? [target] : []);
  if (!routes.length) { console.log('No examples for ' + target + '. Known: ' + [...Object.keys(BATCHES), ...Object.keys(EXAMPLES)].join(', ')); return 2; }
  for (const r of routes) {
    if (HELD[r]) { console.log('Skipped ' + r + ': ' + HELD[r]); continue; }
    const sw = PAID_SWITCH[r];
    if (r.startsWith('POST ') && env[POST_SWITCH.flag] !== '1') { console.log('Skipped ' + r + ': ' + POST_SWITCH.why + ' — set ' + POST_SWITCH.flag + '=1 to send it'); continue; }
    for (const i of PAID[r] ?? []) if (sw && env[sw.flag] !== '1') console.log('Skipped ' + r + ' example ' + (i + 1) + ': ' + sw.why + ' — set ' + sw.flag + '=1 to run it');
  }
  if (routes.some(r => r.startsWith('POST ')) && env[POST_SWITCH.flag] === '1' && !env.PARITY_ID_TOKEN)
    console.log('PARITY_ID_TOKEN is not set: the POSTs go without a signed-in person, so both sides may answer their sign-in refusal.');
  const missing = new Set<string>();
  for (const r of routes) for (const { words } of runnable(r, env)) fillExample(words, env).missing.forEach(n => missing.add(n));
  if (!env.APPS_SCRIPT_URL) missing.add('APPS_SCRIPT_URL');
  if (!env.API_KEY) missing.add('API_KEY');
  if (missing.size) { console.log('Not set (shell or .env): ' + [...missing].join(', ')); return 2; }
  let worst = 0;
  for (const r of routes) for (const ex of runnable(r, env)) {
    const words = fillExample(ex.words, env).words;
    console.log('\n== ' + r + ' ' + words.map(w => w.replace(/=.*/, '=…')).join(' '));
    const code = await compare(r, words, false, false, env);
    worst = Math.max(worst, code);
  }
  return worst;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const ex = args.indexOf('--examples');
  if (ex >= 0) return examples(args[ex + 1] ?? '');
  const side = args.indexOf('--side');
  if (side >= 0) return sideRun(args[side + 1] ?? '');
  const route = args.find(a => !a.startsWith('--') && (args.indexOf(a) === 0 || !a.includes('=')));
  if (!route) { console.log('Which route? e.g. node tools/parity.ts lh:poll brand=CPC id=123'); return 2; }
  if (route.startsWith('POST')) { console.log('POST routes change things — parity never sends them.'); return 2; }
  const extra = args.filter(a => a !== route && a.includes('=') && !a.startsWith('--'));
  const record = args.includes('--record'), onlyOld = args.includes('--only-apps-script');
  const env = { ...envFile(), ...process.env } as Record<string, string | undefined>;
  const stop = aiRefusal(route, extra, env) ?? ddRefusal(route, extra, env);
  if (stop) { console.log(stop); return 2; }
  return compare(route, extra, record, onlyOld, env);
}

/** ai:ask by hand: only task=status is free. Any other task calls Claude on BOTH sides (it costs money): PARITY_AI=1 only.
 *  learn_style is never sent (batch 12d): it starts a paid learning on each side. null = go ahead. */
export function aiRefusal(route: string, extra: string[], env: Record<string, string | undefined>): string | null {
  if (route !== 'ai:ask') return null;
  const task = questionFor(route, extra).get('task') ?? '';
  if (task === 'learn_style') return 'ai:ask task=learn_style is never compared: it starts a paid house-style learning on each side (Claude writes different words each time) — checked with test data (backend/test/listing-12d-style.test.ts).';
  if (task !== 'status' && env.PARITY_AI !== '1') return 'ai:ask task=' + (task || '(none)') + ' calls Claude on both sides and costs money. Set PARITY_AI=1 to run it.';
  return null;
}

/** dd by hand: a /v1/ path calls DataDive on BOTH sides (it may cost credits): PARITY_DD=1 only. Any other path is refused
 *  by both sides before DataDive is called (free). null = go ahead. */
export function ddRefusal(route: string, extra: string[], env: Record<string, string | undefined>): string | null {
  if (route !== 'dd') return null;
  const path = questionFor(route, extra).get('dd') ?? '';
  if (path.indexOf('/v1/') === 0 && env.PARITY_DD !== '1') return 'dd ' + path + ' calls DataDive on both sides and may cost DataDive credits. Set PARITY_DD=1 to run it.';
  return null;
}

async function compare(route: string, extra: string[], record: boolean, onlyOld: boolean, env: Record<string, string | undefined>): Promise<number> {
  const oldUrl = env.APPS_SCRIPT_URL, newUrl = env.PARITY_NEW_URL || 'http://localhost:3000/exec', key = env.API_KEY;
  if (!oldUrl || !key) { console.log('Set APPS_SCRIPT_URL and API_KEY (shell or .env) first.'); return 2; }

  const q = questionFor(route, extra);
  const post = route.startsWith('POST ');
  const send = (base: string) => (post ? askPost(base, bodyFor(route, extra), env.WRITE_KEY || key, env.PARITY_ID_TOKEN) : ask(base, q, key));
  const a = await send(oldUrl);
  console.log(`Route ${route}   Apps Script ${a.ms} ms`);
  if (record) {
    mkdirSync(GOLDEN, { recursive: true });
    const file = join(GOLDEN, route.replace(/[^A-Za-z0-9_-]+/g, '_') + '.json');
    writeFileSync(file, JSON.stringify({ route, question: post ? bodyFor(route, extra) : Object.fromEntries(q), answer: a.body }, null, 2) + '\n');
    console.log('Apps Script\'s answer saved: ' + file + '   (check it holds nothing private before committing it)');
  }
  if (onlyOld) return 0;
  const b = await send(newUrl);
  console.log(`              new backend ${b.ms} ms (HTTP ${b.status})`);
  if (b.status === 501) { console.log('The new backend has not ported this route yet (501).'); return 1; }
  const ignore = routeIgnore(route);
  const ahead = AHEAD[route] as ((o: unknown, n: unknown) => unknown) | undefined;
  const diffs = diffJson(a.body, ahead ? ahead(a.body, b.body) : b.body, { ignore, tolerance: 0.005 });
  if (ahead) console.log('(new Sellora is ahead of the live Apps Script here on purpose: AHEAD in tools/parity.ts)');
  console.log(diffs.length ? `${diffs.length} difference(s):\n${describe(diffs)}` : 'Same answer.');
  return diffs.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then(code => process.exit(code), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
}
