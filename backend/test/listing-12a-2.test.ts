/* BATCH 12a-2: lmTick's reports and SKU list (ListingMatch.gs lmReports_, lmReportsIn_, lmSkuList_, lmRepRetry_, lmAsk_,
 * lmCollect_, lmDoc_). Each case runs the .gs itself (a sandbox, listing-12-standin.ts gsLm + gsLmAmazon) and Sellora's
 * port on the same LM_STATE, the same time and the same stand-in Amazon (LmReports): the brand's progress, LM_STATE's
 * errors, the scratch (R: the reports, K: the SKU list) and the calls to Amazon must come out the same. Both brands.
 * Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Brand } from '../src/core/amazon/types.ts';
import { guardAmazonWrite, isSpWrite, SP_REPORT_TYPES_READ } from '../src/core/amazon/writes.ts';
import { adsJobs } from '../src/modules/ads/timers/jobs.ts';
import { LM_PARTS } from '../src/modules/listing/timers/lm.ts';
import { lmReports_, lmReportsIn_, lmSkuList_ } from '../src/modules/listing/timers/lm-reports.ts';
import { LM_BUDGET_MS, lmCtx, lmScr_, lmScrGet_, type LmCtx } from '../src/modules/listing/timers/lm-core.ts';
import { same } from './ads-standin.ts';

/** same(), with a message saying which case. */
const sameIn = (where: string, actual: unknown, expected: unknown) => assert.equal(JSON.stringify(actual), JSON.stringify(expected), where);
import { Clock, MIN, type J } from './ads-13-standin.ts';
import { Amazon12, IST, LmReports, gsLm, gsLmAmazon, lmText, timers12, type LmRepPlan } from './listing-12-standin.ts';

const BRANDS: Brand[] = ['SP', 'CPC'];
const clone = (v: J): J => JSON.parse(JSON.stringify(v));

/** The .gs and Sellora side by side, from the same full pass planned at `at` (reading at once), on the same Amazon plan.
 *  `side`: Sellora runs as a side run. `full`: the scratch write fails on both sides (the sheet / the table is full). */
class Both {
  readonly clock: Clock;
  readonly g: J;
  readonly tabs = new Map<string, string>();
  readonly gl = new LmReports();
  readonly amazon = new Amazon12();
  readonly t: ReturnType<typeof timers12>;
  readonly x: LmCtx;
  readonly gst: J;
  readonly ost: J;
  full = false;
  constructor(at: number, plan: LmReports['plan'] = { SP: {}, CPC: {} }, o: { side?: boolean } = {}) {
    this.clock = new Clock(at);
    this.g = gsLm({ now: this.clock.now });
    gsLmAmazon(this.g, this.gl, this.tabs);
    const put = this.g.lmPut_;
    this.g.lmPut_ = (n: string, v: J) => { if (this.full) throw new Error('stand-in: the sheet is full'); return put(n, v); };
    this.gl.plan = plan;
    this.amazon.lm.plan = plan;
    this.t = timers12({ clock: this.clock, amazon: this.amazon });
    const scratch = this.t.services.scratch!, append = scratch.append.bind(scratch);
    scratch.append = async (job, name, obj) => { if (this.full) throw new Error('stand-in: the sheet is full'); return append(job, name, obj); };
    this.x = lmCtx(this.t.deps(!!o.side));
    this.gst = { run: this.g.lmPlanFull_('') };
    this.ost = clone(this.gst);
  }
  /** One lmReports_ of brand b on each side; `left` = the time left in the tick. */
  async reports(b: Brand, left = LM_BUDGET_MS): Promise<void> {
    this.g.setBrand_(b);
    this.g.lmReports_(this.gst, b, this.gst.run.B[b], () => left);
    await lmReports_(this.x, this.ost, b, this.ost.run.B[b], () => left);
  }
  async skuList(b: Brand): Promise<void> {
    this.g.setBrand_(b);
    this.g.lmSkuList_(this.gst, b, this.gst.run.B[b]);
    await lmSkuList_(this.x, this.ost, b, this.ost.run.B[b]);
  }
  gsTab(n: string): J { return this.tabs.has(n) ? JSON.parse(this.tabs.get(n)!) : null; }
  /** Both sides the same: LM_STATE (as given and as saved), the scratch R and K of each brand, Amazon's calls. */
  async same(): Promise<void> {
    same(this.ost, this.gst);
    const saved = (await this.t.services.props!.getProperty(this.x.d.nm.state('LM_STATE'))) ?? null;
    same(saved ? JSON.parse(saved) : null, this.g.props.has('LM_STATE') ? JSON.parse(this.g.props.get('LM_STATE')) : null);
    for (const b of BRANDS) for (const k of ['R', 'K']) sameIn(b + ' ' + k, await lmScrGet_(this.x, lmScr_(b, k)), this.gsTab(lmScr_(b, k)));
    same(this.amazon.lm.calls, this.gl.calls);
  }
  xb(b: Brand): J { return this.ost.run.B[b]; }
}

const ERR = (at: string, b: Brand, what: string) => '[2026-12-08 ' + at + '] ' + (b === 'SP' ? 'Ridhi' : 'CPC') + ' ' + what;

test('lmReports_ as the .gs: asks the three reports (reads), collects each Amazon has finished into scratch R; DONE at once; both brands', async () => {
  for (const b of BRANDS) {
    const t = new Both(IST('12:30'));
    await t.reports(b);
    await t.same();
    same(t.xb(b).rep, { L: { st: 'done', t: 1, id: 'LM1', at: IST('12:30') }, F: { st: 'done', t: 1, id: 'LM2', at: IST('12:30') },
      S: { st: 'done', t: 1, id: 'LM3', at: IST('12:30') } });
    const R = await lmScrGet_(t.x, lmScr_(b, 'R'));
    const s1 = 'SKU-' + b + '-1', s2 = 'SKU-' + b + '-2';
    same([R.L.m[s1], R.L.m[s2], R.L.at], [['B0' + b.padEnd(3, '0') + '00001', 'Active', 5, 10.99, 'DEFAULT'], ['B0' + b.padEnd(3, '0') + '00002', 'Active', null, 11.99, 'AMAZON_NA'], IST('12:30')]);
    same(R.F.m, { [s2]: ['Search suppressed', 'Missing main image', '2026-12-07'] });
    same([R.S.m[s1], R.S.m[s2], R.S.col, R.S.total], [4, 8, 'afn-fulfillable-quantity', b === 'SP' ? 3 : 2]);
    same(t.amazon.lm.asked.map(a => [a.brand, a.kind]), [[b, 'L'], [b, 'F'], [b, 'S']]);
    same(t.amazon.calls.filter(c => c.api === 'sp' && c.method === 'POST').map(c => c.body.reportType),
      ['GET_MERCHANT_LISTINGS_ALL_DATA', 'GET_MERCHANTS_LISTINGS_FYP_REPORT', 'GET_FBA_INVENTORY_PLANNING_DATA']);
    assert.ok(t.amazon.calls.every(c => c.api !== 'sp' || c.brand === b), 'each brand with its own login');
    same(lmReportsIn_(t.xb(b)), true);
  }
});

test('lmReports_ as the .gs: in progress → waits (the next tick collects); not ready after 50 minutes → asked again; FATAL → asked again, 3 tries then given up', async () => {
  for (const b of BRANDS) {
    // in progress, then DONE on the next tick
    let t = new Both(IST('12:30'), { [b]: { L: { status: ['IN_QUEUE', 'IN_PROGRESS', 'DONE'] }, F: { status: ['IN_PROGRESS', 'DONE'] } } });
    await t.reports(b);
    await t.same();
    same([t.xb(b).rep.L.st, t.xb(b).rep.F.st, t.xb(b).rep.S.st, lmReportsIn_(t.xb(b))], ['asked', 'asked', 'done', false]);
    t.clock.t += 5 * MIN;
    await t.reports(b);
    await t.same();
    same([t.xb(b).rep.L.st, t.xb(b).rep.F.st], ['asked', 'done']);
    t.clock.t += 5 * MIN;
    await t.reports(b);
    await t.same();
    same(Object.keys((await lmScrGet_(t.x, lmScr_(b, 'R')))), ['L', 'F', 'S']);
    same(lmReportsIn_(t.xb(b)), true);

    // never ready: after 50 minutes it is asked again
    t = new Both(IST('12:30'), { [b]: { F: { status: ['IN_PROGRESS'] } } });
    await t.reports(b);
    t.clock.t += 50 * MIN;
    await t.reports(b);
    same(t.xb(b).rep.F.st, 'asked');                                        // 50 minutes is not past 50
    t.clock.t += MIN;
    await t.reports(b);
    await t.same();
    same([t.xb(b).rep.F, t.ost.errors], [{ st: 'new', t: 1, id: '', at: IST('12:30') }, [ERR('13:21', b, 'Suppressed listings report: not ready after 50 minutes')]]);

    // FATAL: asked again each tick; the third FATAL gives the All Listings report up → the brand is 'gave', its scratch dropped
    t = new Both(IST('12:30'), { [b]: { L: { status: ['FATAL'] } } });
    for (let n = 1; n <= 3; n++) {
      await t.reports(b);
      await t.same();
      if (n < 3) same([t.xb(b).rep.L.st, t.xb(b).rep.L.t, t.xb(b).ph], ['new', n, 'go']);
      t.clock.t += 5 * MIN;
    }
    same([t.xb(b).ph, t.xb(b).err, t.xb(b).rep.L.st, t.xb(b).rep.L.m], ['gave', 'All Listings report could not be read — the cache keeps the last good data',
      'gave', 'Amazon could not build it (FATAL)']);
    same(t.ost.errors.length, 3);
    same(await lmScrGet_(t.x, lmScr_(b, 'R')), null);                       // dropped (F and S had come in)
  }
});

test('lmCollect_ as the .gs: CANCELLED Suppressed = none suppressed; CANCELLED / empty / headerless All Listings = a failure (never "no listings"); the stock report through ageCreate_ / agePoll_', async () => {
  const cases: [string, Partial<Record<'L' | 'F' | 'S', LmRepPlan>>, string, string][] = [
    ['CANCELLED Suppressed: none suppressed', { F: { status: ['CANCELLED'] } }, 'F', ''],
    ['CANCELLED All Listings', { L: { status: ['CANCELLED'] } }, 'L', 'All Listings report: Amazon could not build it (CANCELLED)'],
    ['an empty All Listings report', { L: { text: 'seller-sku\tasin1\tstatus\n' } }, 'L', 'All Listings report: the All Listings report came back with no listings'],
    ['no header row (its first line names no sku)', { L: { text: 'B0SP000001\tActive\t5\n' } }, 'L', 'All Listings report: the report came back without its header row'],
    ['a first line that only mentions sku counts as the header: then no listings', { L: { text: 'SKU-1\tB0001\tActive\n' } }, 'L',
      'All Listings report: the All Listings report came back with no listings'],
    ['Suppressed with no header row', { F: { text: '' } }, 'F', 'Suppressed listings report: the report came back without its header row'],
    ['a plain (not gzipped) file', { L: { gzip: false } }, 'L', ''],
    ['the download fails', { F: { code: 500 } }, 'F', 'Suppressed listings report: Report download failed (500).'],
    ['no download url', { L: { noUrl: true } }, 'L', 'All Listings report: Report document carries no download url.'],
    ['createReport refused', { L: { create: 400 } }, 'L', 'All Listings report: SP-API 400 on /reports/2021-06-30/reports :: {"errors":[{"code":"InvalidInput","message":"stand-in refusal"}]}'],
    ['accepted without a reportId', { F: { create: 'noId' } }, 'F', 'Suppressed listings report: Amazon accepted the request but returned no reportId.'],
    ['the stock report refused', { S: { create: 400 } }, 'S', 'FBA stock report: SP-API 400 on /reports/2021-06-30/reports :: {"errors":[{"code":"InvalidInput","message":"stand-in refusal"}]}'],
    ['the stock report FATAL', { S: { status: ['FATAL'] } }, 'S', 'FBA stock report: Report ended as FATAL'],
    ['the stock report with no rows', { S: { text: 'sku\tafn-fulfillable-quantity\n' } }, 'S', 'FBA stock report: the stock report came back with no rows'],
  ];
  for (const b of BRANDS) {
    for (const [name, plan, k, err] of cases) {
      const t = new Both(IST('12:30'), { [b]: plan });
      await t.reports(b);
      await t.same();
      const j = t.xb(b).rep[k];
      sameIn(b + ': ' + name, [j.st, t.ost.errors ?? []], err ? ['new', [ERR('12:30', b, err)]] : ['done', []]);   // no error: none written
    }
    const t = new Both(IST('12:30'), { [b]: { F: { status: ['CANCELLED'] } } });
    await t.reports(b);
    same((await lmScrGet_(t.x, lmScr_(b, 'R'))).F, { m: {}, at: IST('12:30'), empty: 1 });
  }
});

test('lmReports_ as the .gs: the time left (under 20 s nothing is asked, under 45 s nothing collected); a scratch write that fails → the reports are asked again', async () => {
  for (const b of BRANDS) {
    let t = new Both(IST('12:30'));
    await t.reports(b, 19_999);
    await t.same();
    same([t.amazon.lm.asked, t.xb(b).rep.L.st], [[], 'new']);
    await t.reports(b, 44_999);
    await t.same();
    same([t.amazon.lm.asked.length, t.xb(b).rep.L.st], [3, 'asked']);
    await t.reports(b, 45_000);
    await t.same();
    same(t.xb(b).rep.L.st, 'done');

    t = new Both(IST('12:30'));
    t.full = true;
    await t.reports(b);
    await t.same();
    same([t.xb(b).rep.L.st, t.ost.errors], ['new', ['[2026-12-08 12:30] ' + (b === 'SP' ? 'Ridhi' : 'CPC') + ': could not write the cache sheet: stand-in: the sheet is full']]);
  }
});

test('lmReportsIn_ as the .gs: in once no report is new, asked or got (done or given up)', () => {
  const g = gsLm({ now: () => IST('12:30') });
  for (const L of ['new', 'asked', 'got', 'done', 'gave']) {
    for (const F of ['new', 'done', 'gave']) {
      for (const S of ['asked', 'done', 'gave']) {
        const xb = { rep: { L: { st: L }, F: { st: F }, S: { st: S } } };
        sameIn(L + F + S, lmReportsIn_(xb), g.lmReportsIn_(xb));
      }
    }
  }
});

test('lmSkuList_ as the .gs: the All Listings report\'s SKUs when it is in, else the last pass\'s (lmMeta\'s part tabs), else none yet; both brands; a side run reads Apps Script\'s copies', async () => {
  for (const b of BRANDS) {
    // the report is in: its SKUs, sorted
    let t = new Both(IST('12:30'));
    await t.reports(b);
    await t.skuList(b);
    await t.same();
    same([t.xb(b).kl, t.xb(b).ks, t.xb(b).kx, t.xb(b).n, t.xb(b).i], [1, 'report', 1, b === 'SP' ? 3 : 2, 0]);
    same((await lmScrGet_(t.x, lmScr_(b, 'K'))).list, (b === 'SP' ? [1, 2, 3] : [1, 2]).map(i => 'SKU-' + b + '-' + i));

    // not in yet: the last pass's SKUs from lmMeta's part tabs
    const meta = { parts: { listings: { [b]: ['lmListings_' + b + '_2_0', 'lmListings_' + b + '_2_1'] } } };
    const parts: [string, J][] = [['lmMeta', meta], ['lmListings_' + b + '_2_0', { items: { 'Z-9': {}, 'A-1': {} } }], ['lmListings_' + b + '_2_1', { items: { 'M-5': {} } }]];
    for (const side of [false, true]) {
      t = new Both(IST('12:30'), { [b]: { L: { status: ['IN_PROGRESS'] } } }, { side });
      for (const [n, v] of parts) { t.tabs.set(n, JSON.stringify(v)); await t.t.services.cacheDocs!.write('lm', n, v); }   // a side run: the real (mirrored) copies
      await t.reports(b);
      await t.skuList(b);
      await t.same();
      same([t.xb(b).kl, t.xb(b).ks, t.xb(b).kx, t.xb(b).n], [1, 'cache', 0, 3]);
      same((await lmScrGet_(t.x, lmScr_(b, 'K'))).list, ['A-1', 'M-5', 'Z-9']);
      if (side) same(await t.t.services.scratch!.readRaw('lm', lmScr_(b, 'K')), []);   // the side run wrote only side_lm's
    }

    // the very first pass: no report yet, no last pass → it waits
    t = new Both(IST('12:30'), { [b]: { L: { status: ['IN_PROGRESS'] } } });
    await t.reports(b);
    await t.skuList(b);
    await t.same();
    same([t.xb(b).kl, await lmScrGet_(t.x, lmScr_(b, 'K'))], [0, null]);

    // the SKU list cannot be written: next tick
    t = new Both(IST('12:30'));
    await t.reports(b);
    t.full = true;
    await t.skuList(b);
    await t.same();
    same([t.xb(b).kl, t.ost.errors.at(-1)], [0, '[2026-12-08 12:30] ' + (b === 'SP' ? 'Ridhi' : 'CPC') + ': could not write the SKU list — next tick: stand-in: the sheet is full']);
  }
});

test('reads only: the three report types are on the read-only list ("by" lmTick), each sent with AMAZON_WRITES=0', () => {
  const by = Object.fromEntries(SP_REPORT_TYPES_READ.map(r => [r.type, r.by]));
  for (const type of ['GET_MERCHANT_LISTINGS_ALL_DATA', 'GET_MERCHANTS_LISTINGS_FYP_REPORT', 'GET_FBA_INVENTORY_PLANNING_DATA']) {
    assert.match(by[type] ?? '', /lmTick: the (All Listings|Suppressed listings|FBA stock) report \(batch 12a-2\)/, type);
  }
  assert.equal(isSpWrite('POST', '/reports/2021-06-30/reports'), false);
  assert.doesNotThrow(() => guardAmazonWrite('SP-API', false, 'POST', '/reports/2021-06-30/reports'));
});

test('the timer: at 12:30 the 13:00 pass asks both brands\' reports and makes the SKU lists (the reading waits for 13:00); at 13:05 the reading needs 12a-3', async () => {
  const t = timers12({ clock: new Clock(IST('12:30')) });
  const job = adsJobs(t.services, t.log, t.clock.now).find(j => 'name' in j && j.name === 'lm');
  assert.ok(job && 'run' in job);
  let r = await job.run();
  same(r, { details: { wrote: [] } });
  const st = JSON.parse((await t.services.props!.getProperty('LM_STATE'))!);
  for (const b of BRANDS) same([st.run.B[b].ph, st.run.B[b].kl, st.run.B[b].ks, lmReportsIn_(st.run.B[b])], ['go', 1, 'report', true]);
  same(t.amazon.lm.asked.map(a => a.brand + a.kind), ['SPL', 'SPF', 'SPS', 'CPCL', 'CPCF', 'CPCS']);
  t.clock.t = IST('13:05');
  r = await job.run();
  same(r.details?.note, 'not built yet: lmItems_ (12a-3)');
  same(t.amazon.lm.asked.length, 6);                                       // asked once a pass
  same(Object.values(LM_PARTS).filter(Boolean).length, 3);
  assert.ok(t.amazon.calls.every(c => c.method === 'GET' || c.path === '/reports/2021-06-30/reports'), 'reads only');
});

test('the stand-in report file has what Amazon\'s has (the .gs reads the same text)', () => {
  assert.match(lmText('SP', 'L').split('\n')[0]!, /^seller-sku\tasin1\tstatus\tquantity\tprice\tfulfillment-channel$/);
  same(lmText('CPC', 'F').split('\n').length, 3);
});
