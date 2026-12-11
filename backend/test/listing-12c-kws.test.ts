/* BATCH 12c-1 (Vansh): kwsTick — the bestseller keyword scout (KeywordScout.gs). The word mining and the type list are
 * checked against the OLD .gs itself (a sandbox: listing-12v-standin.ts gsBox) on sample titles; whole runs are run tick
 * after tick on both sides on the same catalogue answers, clock, state and cache, and compared after every tick. Then what
 * is Sellora's own: the timer, live or side, the side-run gate (Apps Script's ?kwscout=status), --reset, --extra-paste,
 * the read-only list. Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSpWrite, knownRead } from '../src/core/amazon/writes.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { ADS_TIMERS, adsJobs } from '../src/modules/ads/timers/jobs.ts';
import * as K from '../src/modules/listing/timers/kws.ts';
import { KWS_TIMER, kwsNeeds, kwsPasteIn, kwsSummary, kwsTick } from '../src/modules/listing/timers/kws.ts';
import { SIDE_BATCHES, sideIgnore } from '../../tools/parity.ts';
import { Clock, MIN, runsOf, type J } from './ads-13-standin.ts';
import { Amazon12v, Catalog12v, IST, MARKET, catItem, gsBox, tabOf, timers12v, type CatalogPlan } from './listing-12v-standin.ts';

const DAY = '2026-12-08';
const same = (actual: unknown, expected: unknown, msg?: string) => assert.equal(JSON.stringify(actual), JSON.stringify(expected), msg);
const gs = () => gsBox({ files: ['KeywordScout.gs'], clock: new Clock(IST('03:00')) }).ctx;

/* ============================== sample bestsellers ============================== */

const TITLES = [
  'Hiasan Rectangle Tablecloth - Waterproof, Wrinkle Free and Stain Resistant Table Cloth for Kitchen Dining, 60 x 84 Inch, Beige',
  'LUSHVIDA Rectangle Table Cloth (60 x 102 Inch) - Wrinkle Free, Stain Resistant, Spill-Proof Washable Polyester Tablecloth for Dining Table',
  'Cotton Linen Tablecloth Rectangle — Farmhouse Table Cover for Kitchen Dining Room, Buffalo Check, 55"x70"',
  'Ridhi Block Print Tablecloth Rectangle 60x90 Cotton',                                 // ours: skipped
  'Whimsical Corner Floral Tablecloth',                                                    // ours (in the title)
  'Benson Mills Spillproof Tablecloth for Dining Table — Water Resistant & Stain Free, Wrinkle Free Holiday Party Décor',
  'Premium Quality Tablecloth B0ABCDEF12 – Perfect Gift Idea, Made with Love; Washable, Wrinkle-Free',
  'Hiasan Rectangle Tablecloth, Wrinkle Free Table Cover — Farmhouse Kitchen Dining Décor',
  "Chef's Choice Round Tablecloth 70 inch – Stain Resistant, Machine Washable, Farmhouse Style",
  'Table Runner Boho / Farmhouse Linen | Rustic Kitchen Dining Décor & Holiday Party',
  'Cloth Napkins Set of 12 — 100% Cotton, Soft and Washable Dinner Napkins (18x18), Farmhouse Style',
  'Tablecloth for Rectangle Tables, Wrinkle Free, Easy Care – Outdoor Patio Picnic Table Cover',
];
const BULLETS = [
  ['WRINKLE FREE & EASY CARE: machine washable, tumble dry low', 'STAIN RESISTANT — spills bead up and wipe away', 'Perfect for kitchen dining and holiday parties'],
  ['Made of 100% polyester; wrinkle free and stain resistant', 'Farmhouse style for every season'],
  [],
  ['Machine washable; farmhouse kitchen dining décor', 'Includes 1 tablecloth, 60 x 84 inches'],
];
const BRANDS = ['Hiasan', 'LUSHVIDA', 'Cotton Linen Co', 'Ridhi', 'Whimsy', 'Benson Mills', '', 'Hiasan', "Chef's Choice", 'Boho & Co.', 'Cotton Print Club', 'Easy Care'];

/** n bestsellers of one search: brands, titles and bullets from the samples, ranks 100, 200 …; every 4th of another product
 *  type; one with no rank, one with no title, one a repeat ASIN. */
function bestsellers(q: string, n: number, o: { pt?: string; offset?: number } = {}): J[] {
  const out: J[] = [], off = o.offset ?? 0;
  for (let i = 0; i < n; i++) {
    const k = (i + off) % TITLES.length;
    out.push(catItem('B0' + (q.replace(/\W/g, '').toUpperCase() + 'XXXXXX').slice(0, 5) + String(i + off).padStart(3, '0'), {
      brand: BRANDS[k], title: TITLES[k] + (i >= TITLES.length ? ' v' + i : ''), rank: i % 7 === 6 ? 0 : 100 * (n - i), cls: i % 7 === 6 ? [5000 + i] : [],
      bullets: BULLETS[k % BULLETS.length], pt: i % 4 === 3 ? 'TABLE_RUNNER' : (o.pt ?? 'TABLECLOTH'), brandKey: i % 5 === 4 ? 'brand' : 'brandName' }));
  }
  out.push(catItem('B0NORANK00', { brand: 'X', title: 'Tablecloth no rank' }));
  out.push(catItem('B0NOTITLE0', { brand: 'X', title: '', rank: 5 }));
  if (out[0]) out.push(out[0]);
  return out;
}

test('the constants and word lists are KeywordScout.gs\'s', () => {
  const g = gs();
  same([K.KWS_TAB, K.KWS_STATE, K.KWS_TOP, K.KWS_MIN_SHARE, K.KWS_PAGES, K.KWS_GAP_MS, K.KWS_BUDGET_MS, K.KWS_EVERY_DAYS, K.KWS_MAX_TYPES, K.KWS_MAX_WORDS],
    [g.KWS_TAB, g.KWS_STATE, g.KWS_TOP, g.KWS_MIN_SHARE, g.KWS_PAGES, g.KWS_GAP_MS, g.KWS_BUDGET_MS, g.KWS_EVERY_DAYS, g.KWS_MAX_TYPES, g.KWS_MAX_WORDS]);
  same([K.KWS_OURS, K.KWS_TYPES, K.KWS_STOP, K.KWS_LOW], [g.KWS_OURS, g.KWS_TYPES, g.KWS_STOP, g.KWS_LOW]);
});

test('word mining (kwsMine_) gives exactly what the .gs gives on sample titles: brands, ASINs, numbers, joining and low-value words out; phrases inside one part only; counted once per bestseller; sorted the same', () => {
  const g = gs();
  const items = TITLES.map((t, i) => ({ b: BRANDS[i], t, bl: BULLETS[i % BULLETS.length], r: (i + 1) * 37 }));
  const cases: [string, J[], J?][] = [
    ['all twelve', items], ['the first five', items.slice(0, 5)], ['one', items.slice(0, 1)], ['none', []],
    ['min 0.5', items, { min: 0.5 }], ['min 0', items, { min: 0 }], ['more brands to take out', items, { brands: ['Farmhouse', 'Table Cover'] }],
    ['no ranks', items.map(x => ({ ...x, r: 0 }))], ['nothing but punctuation', [{ b: '', t: ' — , ; () / ', bl: ['', '–'], r: 1 }]],
    ['curly quotes and ampersands', [{ b: 'O’Neil & Sons', t: 'O’Neil & Sons “Kitchen” Cloth & Napkin – kitchen’s best', bl: ['Kitchen & dining; kitchen cloth'], r: 3 }]],
    ['30 % of 7 rounds up to 3', items.slice(0, 7)],
  ];
  for (const [name, list, opts] of cases) {
    const ours = K.kwsMine_(JSON.parse(JSON.stringify(list)), opts), old = g.kwsMine_(JSON.parse(JSON.stringify(list)), opts);
    same(ours, old, name);
  }
  assert.ok(K.kwsMine_(items).some(w => w.w === 'wrinkle free'), 'a real phrase comes out');
  assert.ok(!K.kwsMine_(items).some(w => /hiasan|ridhi|\d/.test(w.w)), 'no brand, no number');
  for (const s of ['Hiasan Rectangle Tablecloth - Waterproof, Wrinkle-Free', 'a|b/c\\d"e–f—g•h·i', 'x - y -z w- v', '  ', "it's O’Neil‘s", null, 42]) {
    same(K.kwsParts_(s), g.kwsParts_(s), String(s));
    same(K.kwsNorm_(s), g.kwsNorm_(s));
  }
  same(K.kwsBrandLists_(['Hiasan', 'LUSHVIDA', 'Cotton Print Club', '', 'Boho & Co.']), g.kwsBrandLists_(['Hiasan', 'LUSHVIDA', 'Cotton Print Club', '', 'Boho & Co.']));
  for (const [b, t] of [['Ridhi', 'x'], ['', 'Ridhi Block Print'], ['', 'Big Whimsical Corner Cloth'], ['', 'A B C D Ridhi'], ['CPC Home', ''], ['Cotton Print Club', 'x'], ['Cotton', 'Print Club']]) {
    same(K.kwsIsOurs_(b, t), g.kwsIsOurs_(b, t), b + ' / ' + t);
  }
  for (const it of bestsellers('tablecloth', 8)) {
    same(K.kwsRankOf_(it), g.kwsRankOf_(it));
    same(K.kwsBullets_(it), g.kwsBullets_(it));
  }
  same(K.kwsRankOf_({ salesRanks: [{ displayGroupRanks: [{ rank: 0 }, { rank: '40' }, { rank: 30 }] }] }), 30);
  same(K.kwsBullets_({ attributes: { bullet_point: Array.from({ length: 10 }, (_, i) => ({ value: i ? 'x'.repeat(600) : '' })) } }),
    g.kwsBullets_({ attributes: { bullet_point: Array.from({ length: 10 }, (_, i) => ({ value: i ? 'x'.repeat(600) : '' })) } }));
});

test('the product types of a run (kwsTypes_, kwsParseTypes_): ours always, then the extra ones cleaned, no repeat, at most 15 — as the .gs', () => {
  const g = gs();
  const extras: J[] = [
    [], [['chair pad', 'Chair Pads!', 'chair_pad'], ['napkin', 'other napkins', 'X'], ['', 'no type', 'A'], ['nosearch', '', 'B'], ['Rug Pad', 'rug  pads', 'RUG']],
    Array.from({ length: 14 }, (_, i) => ['t' + i, 'search ' + i, 'PT' + i]),
  ];
  for (const e of extras) same(K.kwsTypes_(e), g.kwsTypes_(e));
  same(K.kwsTypes_(extras[2]!).length, 15);
  for (const s of ['', 'a~b~C,d~e', 'x', 'chair pad~chair pads~CHAIR_PAD,,~~', null]) same(K.kwsParseTypes_(s), g.kwsParseTypes_(s));
});

/* ============================== whole runs, tick by tick, against the .gs ============================== */

interface Tick { at: number; reset?: boolean }
interface Scn { plan: () => CatalogPlan; pages?: (q: string) => number; state?: J; extra?: J[]; cache?: J; latencyMs?: number; ticks: Tick[] }
interface Shot { st: J; extra: J; cache: J; calls: string[]; now: number }

/** The .gs and the port, tick after tick: the same state, KWS_EXTRA, kwScout, clock and catalogue. Each tick's KWS_STATE,
 *  kwScout, the calls so far and the clock afterwards must be the same on both sides. */
async function both(s: Scn): Promise<{ shots: Shot[]; t: ReturnType<typeof timers12v> }> {
  const gClock = new Clock(0), gCat = new Catalog12v(s.plan(), s.pages);
  const box = gsBox({ files: ['KeywordScout.gs'], clock: gClock, sp: (b, m, p) => gCat.answer(b, m, p), latencyMs: s.latencyMs ?? 0 });
  if (s.state) box.props.set('KWS_STATE', JSON.stringify(s.state));
  if (s.extra) box.props.set('KWS_EXTRA', JSON.stringify(s.extra));
  if (s.cache) box.main.set('kwScout', JSON.stringify(s.cache));
  const gsShots: Shot[] = [];
  for (const k of s.ticks) {
    gClock.t = k.at;
    if (k.reset) box.ctx.kwsNow(); else box.ctx.kwsTick();          // kwsNow = ask, then a tick
    gsShots.push({ st: JSON.parse(box.props.get('KWS_STATE') ?? '{}'), extra: box.props.get('KWS_EXTRA') ?? null, cache: tabOf(box.main, 'kwScout'), calls: [...box.calls], now: gClock.t });
  }
  const clock = new Clock(0), amazon = new Amazon12v();
  amazon.catalog = new Catalog12v(s.plan(), s.pages);
  amazon.latencyMs = s.latencyMs ?? 0;
  const t = timers12v({ clock, amazon });
  const props = t.services.props!, docs = t.services.cacheDocs!;
  if (s.state) await props.setProperty('KWS_STATE', JSON.stringify(s.state));
  if (s.extra) await props.setProperty('KWS_EXTRA', JSON.stringify(s.extra));
  if (s.cache) await docs.write('main', 'kwScout', s.cache);
  const ours: Shot[] = [];
  for (const k of s.ticks) {
    clock.t = k.at;
    const d = t.deps(false);
    if (k.reset) await K.kwsNow(d);
    await kwsTick(d);
    ours.push({ st: JSON.parse((await props.getProperty('KWS_STATE')) ?? '{}'), extra: await props.getProperty('KWS_EXTRA'), cache: await docs.read('main', 'kwScout'), calls: amazon.spLines(), now: clock.t });
  }
  ours.forEach((o, i) => same(o, gsShots[i], 'tick ' + (i + 1) + ' (' + new Date(s.ticks[i]!.at).toISOString() + ') differs from the .gs'));
  return { shots: ours, t };
}

/** Every search answers bestsellers of its own product type (a napkin search: NAPKIN …); 2 pages of 20, the 3rd empty. */
const PT_OF: Record<string, string> = { tablecloth: 'TABLECLOTH', 'cloth napkins': 'NAPKIN', placemats: 'PLACEMAT', 'table runner': 'TABLE_RUNNER', 'pillow cover': 'PILLOW' };
const NORMAL: CatalogPlan = (q, page) => (page < 2 ? bestsellers(q, 20, { pt: PT_OF[q] ?? 'OTHER', offset: page * 20 }) : []);
const T0 = IST('03:00');

test('the first run (no state): a weekly run of our five product types, 3 pages each (2 full, 1 empty), 700 ms apart, with Ridhi\'s login; kwScout as the .gs writes it; then nothing until the week is up', async () => {
  const { shots } = await both({ plan: () => NORMAL, pages: () => 3, ticks: [{ at: T0 }, { at: T0 + 60 * MIN }, { at: T0 + 7 * 24 * 60 * MIN + 60 * MIN }] });
  const a = shots[0]!;
  same(a.calls.length, 15, '5 types × 3 pages');
  assert.ok(a.calls.every(c => c.startsWith('SP GET /catalog/2022-04-01/items?marketplaceIds=' + MARKET + '&keywords=')), 'Ridhi\'s login, the catalogue search only');
  assert.ok(a.calls[1]!.endsWith('&pageToken=p1'));
  same([a.st.run, a.st.last.by, a.st.last.types, a.st.last.calls, a.st.last.fail, a.st.ask], [null, 'weekly', 5, 15, 0, 0]);
  const c = a.cache;
  same(Object.keys(c), ['types', 'v', 'at', 'ms', 'by', 'top', 'min', 'partial'], 'the cache\'s fields, in the old order');
  same([c.v, c.at, c.by, c.top, c.min, c.partial, Object.keys(c.types)], [1, DAY + ' 03:00', 'weekly', 25, 0.3, false, ['tablecloth', 'napkin', 'placemat', 'runner', 'pillow']]);
  const tc = c.types.tablecloth;
  same(Object.keys(tc), ['q', 'pt', 'at', 'ms', 'n', 'scanned', 'ours', 'other', 'items', 'words', 'err']);
  assert.ok(tc.n > 0 && tc.n <= 25 && tc.words.length > 0);
  assert.ok(tc.items.every((x: J) => x.t.length <= 140) && tc.items.every((x: J, i: number, l: J[]) => !i || l[i - 1].r <= x.r), 'sorted by rank');
  same(shots[1]!.calls.length, 15, 'an hour later: nothing (the week is not up)');
  same(shots[2]!.calls.length, 30, 'a week (and an hour) later: the next weekly run');
  same(shots[2]!.cache.at, '2026-12-15 04:00');
});

test('extra product types (KWS_EXTRA, cleaned, at most 15 in all); a type no longer in the run is dropped from kwScout when the run ends; the same-product-type filter (10 or more)', async () => {
  const extra = [['chair pad', 'chair pads', 'CHAIR_PAD'], ['napkin', 'dup', 'X'], ['rug', 'rug pads', '']];
  const cache = { types: { gone: { q: 'old', pt: '', items: [], words: [{ w: 'x', n: 1, r: 1 }], n: 1 }, tablecloth: { q: 'tablecloth', items: [], words: [], n: 0 } }, v: 1 };
  const { shots } = await both({ plan: () => (q => bestsellers(q, 30, { pt: q === 'rug pads' ? 'RUG' : 'CHAIR_PAD' })), extra, cache, ticks: [{ at: T0 }] });
  const c = shots[0]!.cache;
  same(Object.keys(c.types), ['tablecloth', 'napkin', 'placemat', 'runner', 'pillow', 'chair pad', 'rug']);
  same([c.types['chair pad'].pt, c.types.rug.pt, c.types.rug.other], ['CHAIR_PAD', '', 0]);
  assert.ok(c.types['chair pad'].other > 0, 'chair pads: at least 10 of its own product type → the others are left out and counted');
});

test('empty: a search with no results keeps an empty record (n 0, no words); errors, as the .gs: a 500 on page 1 is tried on 3 ticks, then the LAST run\'s words are kept with err; a 500 on page 2 keeps page 1; a 429 ends the tick and the run goes on at the next', async () => {
  const last = { q: 'placemats', pt: 'PLACEMAT', at: '2026-12-01 03:00', ms: 5, n: 3, scanned: 9, ours: 0, other: 0, items: [{ a: 'B0OLD', b: 'x', r: 1, t: 'old' }], words: [{ w: 'old word', n: 3, r: 1 }], err: '' };
  const { shots } = await both({
    cache: { types: { placemat: last } },
    pages: () => 3,
    plan: () => (q, page, n) => (q === 'cloth napkins' ? [] : q === 'placemats' ? 500 : q === 'table runner' && page === 1 ? 500
      : q === 'pillow cover' && page === 0 && n < 4 ? 429 : NORMAL(q, page, n)),
    ticks: [0, 60, 120, 180, 240].map(m => ({ at: T0 + m * MIN })),
  });
  const a = shots[0]!;
  same([a.st.run.i, a.st.run.tries, a.st.run.note], [2, 1, 'placemat: search failed (500: stand-in 500) — trying again at the next tick']);
  same([a.cache.partial, a.cache.types.napkin.n, a.cache.types.napkin.words, a.cache.types.napkin.scanned], [true, 0, [], 0]);
  same(a.cache.types.placemat, last, 'tick 1: the old record, untouched');
  const c = shots[2]!;
  same(c.cache.types.placemat.err, 'search failed (500: stand-in 500) (' + DAY + ' 05:00) — the last run\'s words kept');
  same([c.cache.types.placemat.words, c.st.run.fail], [last.words, 1]);
  assert.ok(c.cache.types.runner.scanned > 0 && c.cache.types.runner.scanned <= 23, 'runner: page 1 only (page 2 failed)');
  same(c.st.run.note, 'Amazon asked us to slow down — going on at the next tick');
  same(c.calls.filter(x => x.includes('keywords=pillow%20cover')).length, 4, 'limgSp_ asks a 429 again 3 times, then the tick ends');
  const e = shots[3]!;
  same([e.st.run, e.st.last.fail, e.cache.partial, e.cache.by], [null, 1, false, 'weekly']);
});

test('the 4.5-minute budget: a tick stops with 45 s left and writes kwScout as partial; the next tick goes on where it stopped', async () => {
  const { shots } = await both({ plan: () => NORMAL, pages: () => 3, latencyMs: 30_000, ticks: [{ at: T0 }, { at: T0 + 60 * MIN }] });
  const a = shots[0]!;
  assert.ok(a.now - T0 <= K.KWS_BUDGET_MS + 3 * 30_000, 'a type is never cut half way: the budget is checked between types');
  assert.ok(a.st.run.i > 0 && a.st.run.i < 5);
  same(a.cache.partial, true);
  same([shots[1]!.st.run, shots[1]!.cache.partial], [null, false]);
});

test('--reset = kwsNow: a run now, whatever the week ("run now"); a run under way is not reset — it carries on', async () => {
  const { shots } = await both({ plan: () => NORMAL, state: { last: { ms: T0 - 60 * MIN, at: DAY + ' 02:00', by: 'weekly', types: 5, fail: 0, calls: 5 } },
    ticks: [{ at: T0 }, { at: T0 + 5 * MIN, reset: true }] });
  same([shots[0]!.calls.length, shots[1]!.cache.by, shots[1]!.st.last.by], [0, 'run now', 'run now']);
  const t = timers12v({ clock: new Clock(T0) }), d = t.deps(false);
  await t.services.props!.setProperty('KWS_STATE', JSON.stringify({ run: { by: 'weekly', started: 1, types: K.kwsTypes_([]), i: 2, calls: 6, fail: 0, tries: 0 } }));
  same(await K.kwsNow(d), { reset: false, why: 'a run is under way (2 of 5 product types): it carries on' });
});

test('Amazon cannot be reached: the tick fails (as the .gs throws); a run it just started stays saved, its progress does not move', async () => {
  const t = timers12v({ clock: new Clock(T0) });
  t.amazon.down = true;
  const run = await t.services.runner.runJob('kws', () => kwsTick(t.deps(false)), { leaseMs: KWS_TIMER.leaseMs });
  same(run.status, 'failed');
  const st = JSON.parse((await t.services.props!.getProperty('KWS_STATE'))!);
  same([st.run.i, st.run.calls, await t.services.cacheDocs!.read('main', 'kwScout')], [0, 0, null]);
  const box = gsBox({ files: ['KeywordScout.gs'], clock: new Clock(T0), down: true });
  assert.throws(() => box.ctx.kwsTick(), /Address unavailable/);
  same(JSON.parse(box.props.get('KWS_STATE')!).run.i, 0);
});

/* ============================== Sellora's own: the timer, live or side ============================== */

const io = () => { const lines: string[] = []; return { lines, out: (l: string) => { lines.push(l); } }; };
async function ready(o: { env?: Record<string, string> } = {}) {
  const amazon = new Amazon12v();
  amazon.catalog = new Catalog12v(NORMAL, () => 2);
  return timers12v({ clock: new Clock(T0), amazon, ...(o.env ? { env: o.env } : {}) });
}

test('the timer: kws is in the timers\' list — hourly, lease job:kws of 7 minutes, KWS_STATE, kwScout; live only when kwScout is in MIRROR_SKIP; it needs only Ridhi\'s SP-API login', async () => {
  assert.ok(ADS_TIMERS.includes(KWS_TIMER));
  same([KWS_TIMER.name, KWS_TIMER.schedule, KWS_TIMER.leaseMs, KWS_TIMER.stateKey, KWS_TIMER.writes], ['kws', { everyHours: 1 }, 7 * MIN, 'KWS_STATE', ['kwScout']]);
  same(liveCheck(KWS_TIMER.writes, [], KWS_TIMER.waiting([])).live, false);
  same(liveCheck(KWS_TIMER.writes, ['kwScout'], KWS_TIMER.waiting([])).live, true);
  const t = await ready({ env: { CPC_CLIENT_ID: '', SP_ADS_CLIENT_ID: '' } });
  same(kwsNeeds(t.services), [], 'no CPC or Ads login needed');
  assert.ok(adsJobs(t.services).some(j => 'name' in j && j.name === 'kws'));
  const noSp = await ready({ env: { SP_REFRESH_TOKEN: '' } });
  same(adsJobs(noSp.services).find(j => 'skipped' in j && j.skipped === 'kws'), { skipped: 'kws', missing: ['SP_REFRESH_TOKEN'] });
  same(kwsSummary({}), 'not running · never run');
  same(kwsSummary({ ask: 5, last: { at: DAY + ' 03:00', by: 'weekly', types: 7, calls: 21, fail: 1 } }), 'not running · asked to run · last run ' + DAY + ' 03:00 (weekly, 7 types, 21 calls, 1 failed)');
});

test('a SIDE run: only while Apps Script\'s scout is not running; side_kwScout / side_KWS_STATE / side_KWS_EXTRA only, never a real name; starts from the mirror\'s kwScout; side_KWS_EXTRA copied from it; Apps Script is never asked to run', async () => {
  const t = await ready();
  const docs = t.services.cacheDocs!, props = t.services.props!;
  const mirror = { types: { tablecloth: { q: 'tablecloth', pt: 'TABLECLOTH', words: [] }, 'chair pad': { q: 'chair pads', pt: 'CHAIR_PAD', words: [{ w: 'old', n: 1, r: 1 }] } }, v: 1, at: '2026-12-07 03:10' };
  await docs.write('main', 'kwScout', mirror);
  const o = io();
  same(await adsByHand(t.services, ['kws', '--until-done'], o, { now: t.clock.now }), 0);
  assert.match(o.lines[0]!, /^kws: SIDE RUN — writes side_ copies only \(side_kws, side_KWS_STATE\), never a real name\. Not live: not in MIRROR_SKIP: kwScout\.$/);
  assert.ok(o.lines.includes('  Apps Script\'s keyword scout is not running (its last run: 2026-12-07 03:10, weekly)'), o.lines.join('\n'));
  assert.ok(o.lines.some(l => l.startsWith('  copied side_KWS_EXTRA from the kwScout cache: 1 product type(s) beyond our five — chair pad')));
  assert.ok(o.lines.includes('The pass is done.'));
  const side = await docs.read('main', 'side_kwScout') as J;
  same([Object.keys(side.types), side.by, side.partial], [['tablecloth', 'chair pad', 'napkin', 'placemat', 'runner', 'pillow'], 'weekly', false]);
  same(await docs.read('main', 'kwScout'), mirror, 'the real kwScout is the mirror\'s, untouched');
  same([await props.getProperty('KWS_STATE'), await props.getProperty('KWS_EXTRA')], [null, null]);
  same(JSON.parse((await props.getProperty('side_KWS_EXTRA'))!), [['chair pad', 'chair pads', 'CHAIR_PAD']]);
  same(t.amazon.calls.filter(c => c.api === 'apps').map(c => c.path), ['?key=…&kwscout=status'], 'Apps Script: only ?kwscout=status, never ?kwscout=run');
  same([...new Set(runsOf(t.jobLog).map(r => r.job))], ['side_kws']);
  // a second side run: side_KWS_EXTRA is kept as it is (not copied again), and the week is not up
  const again = io();
  same(await adsByHand(t.services, ['kws'], again, { now: t.clock.now }), 0);
  assert.ok(!again.lines.some(l => l.includes('copied side_KWS_EXTRA')));
});

test('the side-run gate: refused (no Amazon call) while Apps Script\'s scout is running, asked to run, or cannot be asked', async () => {
  for (const [status, why] of [
    [{ ok: true, running: true, asked: 0, progress: { done: 2, of: 7, by: 'run now' } }, /^Refused: Apps Script's keyword scout is running \(2 of 7 product types, run now\)/],
    [{ ok: true, running: false, asked: 1765000000000, last: null }, /^Refused: Apps Script's keyword scout was asked to run \(Run now\) and starts within the hour/],
    [{ ok: false, error: 'Unauthorized.' }, /^Refused: Apps Script's \?kwscout=status did not answer \(Unauthorized\.\)/],
  ] as [J, RegExp][]) {
    const t = await ready(), o = io();
    t.amazon.kwsStatus = status;
    same(await adsByHand(t.services, ['kws'], o, { now: t.clock.now }), 2);
    assert.match(o.lines.at(-1)!, why);
    same(t.amazon.spLines(), []);
  }
  const t = await ready(), o = io();
  t.amazon.appsDown = true;
  same(await adsByHand(t.services, ['kws'], o, { now: t.clock.now }), 2);
  assert.match(o.lines.at(-1)!, /^Refused: could not ask Apps Script: /);
});

test('LIVE (kwScout in MIRROR_SKIP): the real kwScout and KWS_STATE; --reset runs now; --extra-paste saves KWS_EXTRA as pasted (a JSON list of at most 15), and refuses anything else', async () => {
  const t = await ready({ env: { MIRROR_SKIP: 'kwScout' } });
  const docs = t.services.cacheDocs!, props = t.services.props!;
  const paste = async (text: string) => {
    kwsPasteIn.read = async () => text;
    const o = io();
    same(await adsByHand(t.services, ['kws', '--extra-paste'], o, { now: t.clock.now }), 0);
    return o.lines;
  };
  try {
    let lines = await paste(' [["chair pad","chair pads","CHAIR_PAD"],["rug","rug pads",""]]\n');
    same(lines[0], 'kws: LIVE — every cache it writes is in MIRROR_SKIP; this writes the REAL caches.');
    same(lines[1], 'Saved KWS_EXTRA: 2 product type(s) — chair pad, rug');
    same(JSON.parse((await props.getProperty('KWS_EXTRA'))!), [['chair pad', 'chair pads', 'CHAIR_PAD'], ['rug', 'rug pads', '']]);
    // the tick that follows: the first live run uses them
    same(Object.keys((await docs.read('main', 'kwScout') as J).types).slice(5), ['chair pad', 'rug']);
    for (const [text, why] of [
      ['not json', '--extra-paste: that is not JSON; KWS_EXTRA NOT saved (paste the value of KWS_EXTRA, then Ctrl-D).'],
      ['{"a":1}', '--extra-paste: KWS_EXTRA is a JSON list ([["type","search","PT"], …]); KWS_EXTRA NOT saved.'],
      [JSON.stringify(Array.from({ length: 16 }, (_, i) => ['t' + i, 's' + i, ''])), '--extra-paste: 16 product types, at most 15; KWS_EXTRA NOT saved.'],
      ['[["only-type"]]', '--extra-paste: each entry must be ["type","search","PT"] (text); KWS_EXTRA NOT saved.'],
      ['[["a", 2, "X"]]', '--extra-paste: each entry must be ["type","search","PT"] (text); KWS_EXTRA NOT saved.'],
    ]) {
      lines = await paste(text);
      same(lines[1], why);
      same(JSON.parse((await props.getProperty('KWS_EXTRA'))!).length, 2, 'the saved value stays');
    }
  } finally {
    kwsPasteIn.read = async () => { throw new Error('no stdin in tests'); };
  }
  const before = t.amazon.spLines().length, o = io();
  same(await adsByHand(t.services, ['kws', '--reset'], o, { now: t.clock.now }), 0);
  assert.ok(o.lines.includes('Reset — the next tick starts a fresh pass.'));
  assert.ok(t.amazon.spLines().length > before);
  same((await docs.read('main', 'kwScout') as J).by, 'run now');
  same(t.amazon.calls.filter(c => c.api === 'apps'), [], 'a live run does not ask Apps Script');
  same(await docs.read('main', 'side_kwScout'), null);
});

test('READ-ONLY: every Amazon call kws makes is a GET of searchCatalogItems (on the read-only list) with Ridhi\'s login, sent with AMAZON_WRITES = 0; parity compares kwScout through its side copy, times and `by` ignored', async () => {
  const t = await ready();
  same(t.config.AMAZON_WRITES, '0');
  await kwsTick(t.deps(false));
  const sp = t.amazon.calls.filter(c => c.api === 'sp');
  same(sp.length, 10);
  for (const c of sp) {
    same([c.method, c.brand], ['GET', 'SP']);
    same(knownRead(c.method, c.path), 'searchCatalogItems', c.path);
    same(isSpWrite(c.method, c.path), false);
  }
  same(SIDE_BATCHES['batch-12c'], ['kwScout']);
  for (const k of ['at', 'ms', 'by']) assert.ok(sideIgnore('kwScout').includes(k), k);
  assert.ok(!sideIgnore('kwScout').includes('words') && !sideIgnore('kwScout').includes('items'), 'the words and items ARE compared');
});
