/* Batch 11b-2: the live job's ad parts — liveAdsTick_ (LIVE_ADS_<b>) and liveAdsBackTick_ (LIVE_ADSB_<b>, cache adsDay),
 * translated from SalesLive.gs — and side-run addition 2: a side run of `live` starts from Apps Script's own LIVE_ADS_* /
 * LIVE_ADSB_*, copied into its side state first (state:copy … --side), and is refused without them unless --force.
 * Stand-ins only (test/sales-11-standin.ts): no real Amazon, Shopify, Apps Script, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADS_REPORT_TYPES_READ, isAdsWrite } from '../src/core/amazon/writes.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { ADS_REPORT_MIME } from '../src/modules/ads/plumbing.ts';
import { liveAdsRead_ } from '../src/modules/sales/live.ts';
import { LIVE_WRITES } from '../src/modules/sales/timers/job.ts';
import { liveCtx } from '../src/modules/sales/timers/deps.ts';
import { LIVE_COPY_KEYS, liveAdsBackTick_, liveAdsTick_ } from '../src/modules/sales/timers/ads.ts';
import { same } from './ads-standin.ts';
import { MIN, T0, type J } from './ads-13-standin.ts';
import { Amazon11, liveRows, NO_PARTS, standIns, timers11, withParts } from './sales-11-standin.ts';

const T15 = T0 + 15 * MIN;
// T0 = 2026-12-08 00:00 UTC = 7 Dec 16:00 Pacific: the live reports run 30 Nov – 7 Dec; the archive to 6 Dec
const COLS = (o: string, s: string) => ['date', 'impressions', 'clicks', 'cost', o, s];

function setup(o: { env?: Record<string, string> } = {}) {
  const amazon = new Amazon11();
  amazon.adsRows = liveRows;
  const t = timers11(amazon, o.env ? { env: o.env } : {});
  const props = t.services.props!, docs = t.services.cacheDocs!;
  const run = async (args: string[], stdin?: string) => {
    const out: string[] = [];
    const code = await adsByHand(t.services, args, { out: l => out.push(l), ...(stdin !== undefined ? { stdin: async () => stdin } : {}) }, { now: t.clock.now, log: t.log });
    return { code, out };
  };
  const side = async (key: string): Promise<J> => JSON.parse((await props.getProperty('side_' + key)) || 'null');
  const ctx = () => liveCtx(t.deps(true));
  return { amazon, t, props, docs, run, side, ctx };
}

test('liveAdsTick_: per brand the three types asked, a week back through today (DAILY, by campaign, the name carries the time); collected next run and asked afresh; Vansh\'s liveAdsRead_ adds them up', async () => {
  const { amazon, t, props, side, ctx } = setup();
  await liveAdsTick_(ctx(), 'SP');
  same(amazon.adsAsked.map(a => [a.brand, a.name, a.type, a.timeUnit, a.start, a.end, a.columns]), [
    ['SP', 'live-sp-SP-' + T0, 'spCampaigns', 'DAILY', '2026-11-30', '2026-12-07', COLS('purchases7d', 'sales7d')],
    ['SP', 'live-sb-SP-' + T0, 'sbCampaigns', 'DAILY', '2026-11-30', '2026-12-07', COLS('purchases', 'sales')],
    ['SP', 'live-sd-SP-' + T0, 'sdCampaigns', 'DAILY', '2026-11-30', '2026-12-07', COLS('purchases', 'sales')],
  ]);
  const post = amazon.calls.find(c => c.api === 'ads' && c.method === 'POST')!;
  same([post.body, post.accept], [{ name: 'live-sp-SP-' + T0, startDate: '2026-11-30', endDate: '2026-12-07', configuration: { adProduct: 'SPONSORED_PRODUCTS',
    groupBy: ['campaign'], reportTypeId: 'spCampaigns', columns: COLS('purchases7d', 'sales7d'), timeUnit: 'DAILY', format: 'GZIP_JSON' } }, ADS_REPORT_MIME]);
  const [r1, r2, r3] = amazon.adsAsked.map(a => a.id);
  const asked = (id: string, ms: number) => ({ pendingId: id, askedAt: new Date(ms).toISOString(), askedMs: ms });
  same(await side('LIVE_ADS_SP'), { t: { sp: asked(r1!, T0), sb: asked(r2!, T0), sd: asked(r3!, T0) } });
  assert.equal(await props.getProperty('LIVE_ADS_SP'), null, 'a side run never writes the real stored value');

  await t.clock.sleep(15 * MIN);
  await liveAdsTick_(ctx(), 'SP');
  const [r4, r5, r6] = amazon.adsAsked.slice(3).map(a => a.id);
  same(amazon.adsAsked.slice(3).map(a => a.name), ['live-sp-SP-' + T15, 'live-sb-SP-' + T15, 'live-sd-SP-' + T15]);
  const day = (i: number, c: number, sp: number, o: number, s: number) => ({ impressions: i, clicks: c, spend: sp, orders: o, sales: s });
  const first = day(1, 0, 0, 0, 0);
  same(await side('LIVE_ADS_SP'), { t: {
    sp: { ...asked(r4!, T15), days: { '2026-12-07': day(150, 15, 3.625, 3, 30.125), '2026-11-30': first }, at: new Date(T0).toISOString(), err: '' },
    sb: { ...asked(r5!, T15), days: { '2026-12-07': day(250, 25, 4.75, 3, 50.25), '2026-11-30': first }, at: new Date(T0).toISOString(), err: '' },
    sd: { ...asked(r6!, T15), days: { '2026-12-07': day(350, 35, 5.875, 3, 70.375), '2026-11-30': first }, at: new Date(T0).toISOString(), err: '' },
  } });
  // Vansh's liveAdsRead_ (live:yoy, unchanged), through the side view: the three types added up
  same(await liveAdsRead_(ctx().sd, 'SP'), { at: new Date(T0).toISOString(), days: { '2026-12-07': day(750, 75, 14.25, 9, 150.75), '2026-11-30': day(3, 0, 0, 0, 0) },
    types: ['Products', 'Brands', 'Display'], err: '' });
  assert.ok(amazon.calls.filter(c => c.api === 'ads').every(c => !isAdsWrite(c.method, c.path)), 'report requests and reads only');
});

test('liveAdsTick_: still building → left for next run; FAILED → its error and asked again; a status that cannot be read → "read: …"; stuck 90 minutes → asked again; an ask refused → "ask: …" or "no report id"', async () => {
  const { amazon, t, props, side, ctx } = setup();
  await liveAdsTick_(ctx(), 'CPC');
  const [sp, sb] = amazon.adsAsked.map(a => a.id);
  amazon.adsStatus = a => (a.id === sp ? 'PENDING' : a.id === sb ? 'FAILED' : 'COMPLETED');
  const st = await side('LIVE_ADS_CPC');
  st.t.sd.pendingId = 'gone';                                       // Amazon no longer knows it
  await props.setProperty('side_LIVE_ADS_CPC', JSON.stringify(st));
  await t.clock.sleep(15 * MIN);
  await liveAdsTick_(ctx(), 'CPC');
  let now = await side('LIVE_ADS_CPC');
  same(amazon.adsAsked.slice(3).map(a => a.name), ['live-sb-CPC-' + T15, 'live-sd-CPC-' + T15]);
  same([now.t.sp.pendingId, now.t.sp.err], [sp, undefined]);
  same([now.t.sb.pendingId, now.t.sb.err], [amazon.adsAsked[3]!.id, 'report FAILED: stand-in failure']);
  same([now.t.sd.pendingId, now.t.sd.err], [amazon.adsAsked[4]!.id, ('read: Ads API 404 on /reporting/reports/gone :: ' + JSON.stringify({ code: 'NOT_FOUND', detail: 'no report' })).slice(0, 140)]);
  // 91 minutes after it was asked, the Products report counts as stuck: asked afresh, no error
  await t.clock.sleep(76 * MIN);
  await liveAdsTick_(ctx(), 'CPC');
  now = await side('LIVE_ADS_CPC');
  same([amazon.adsAsked.at(-3)!.name, now.t.sp.pendingId === sp, now.t.sp.err], ['live-sp-CPC-' + (T0 + 91 * MIN), false, undefined]);

  // a fresh brand, its asks refused: Amazon's error, or an answer with no report id; the old Products-only shape dropped
  const u = setup();
  await u.props.setProperty('side_LIVE_ADS_SP', '{"days":{"2026-12-01":{}},"pendingId":"old"}');
  u.amazon.adsCreate = a => (a.type === 'spCampaigns' ? { status: 500, json: { code: 'INTERNAL_ERROR', details: 'boom' } } : a.type === 'sbCampaigns' ? 'noId' : undefined);
  await liveAdsTick_(u.ctx(), 'SP');
  const v = await u.side('LIVE_ADS_SP');
  same(Object.keys(v), ['t']);
  same([v.t.sp, v.t.sb, Object.keys(v.t.sd)], [
    { err: 'ask: Ads API 500 on /reporting/reports :: {"code":"INTERNAL_ERROR","details":"boom"}' }, { err: 'no report id (PENDING)' }, ['pendingId', 'askedAt', 'askedMs']]);
  await u.props.setProperty('side_LIVE_ADS_SP', 'not json');
  u.amazon.adsCreate = () => undefined;
  await liveAdsTick_(u.ctx(), 'SP');
  same(Object.keys((await u.side('LIVE_ADS_SP')).t), ['sp', 'sb', 'sd']);
});

test('liveAdsBackTick_: once a day per type every day Amazon still keeps (Products 90, Brands 59, Display 64 days, to yesterday), added to adsDay (Amazon\'s figure replaces an upload); asked again the next day', async () => {
  const { amazon, t, docs, side, ctx } = setup();
  const mirrored = { SP: { '2026-12-06': { sb: [1, 1, 1, 1, 1], u: { sp: 1, sb: 1 } } }, CPC: { '2026-01-01': { sp: [9, 9, 9, 9, 9] } } };
  await docs.write('main', 'adsDay', mirrored);                     // the real copy, from the mirror
  let x = ctx();
  await liveAdsBackTick_(x, 'SP');
  same(amazon.adsAsked.map(a => [a.name, a.type, a.start, a.end, a.columns.at(-1)]), [
    ['liveback-sp-SP-' + T0, 'spCampaigns', '2026-09-08', '2026-12-06', 'sales7d'],
    ['liveback-sb-SP-' + T0, 'sbCampaigns', '2026-10-09', '2026-12-06', 'sales'],
    ['liveback-sd-SP-' + T0, 'sdCampaigns', '2026-10-04', '2026-12-06', 'sales'],
  ]);
  const ids = amazon.adsAsked.map(a => a.id);
  const asked = (id: string) => ({ id, askedMs: T0, askDay: '2026-12-07' });
  same(await side('LIVE_ADSB_SP'), { sp: asked(ids[0]!), sb: asked(ids[1]!), sd: asked(ids[2]!) });
  same([x.wrote, await docs.read('main', 'side_adsDay')], [[], null]);

  await t.clock.sleep(15 * MIN);
  x = ctx();
  await liveAdsBackTick_(x, 'SP');
  same(amazon.adsAsked.length, 3);                                  // collected: nothing asked in the same run
  same(x.wrote, ['adsDay']);
  same(await docs.read('main', 'side_adsDay'), { SP: {
    '2026-12-06': { sb: [250, 25, 4.75, 3, 50.25], u: {}, sp: [150, 15, 3.63, 3, 30.13], sd: [350, 35, 5.88, 3, 70.38] },
    '2026-09-08': { sp: [1, 0, 0, 0, 0] }, '2026-10-09': { sb: [1, 0, 0, 0, 0] }, '2026-10-04': { sd: [1, 0, 0, 0, 0] },
  }, CPC: { '2026-01-01': { sp: [9, 9, 9, 9, 9] } } });
  same(await docs.read('main', 'adsDay'), mirrored);                // the real copy is not touched
  const done = (id: string) => ({ ...asked(id), doneDay: '2026-12-07', err: '', n: 2 });
  same(await side('LIVE_ADSB_SP'), { sp: { ...done(ids[0]!), id: '' }, sb: { ...done(ids[1]!), id: '' }, sd: { ...done(ids[2]!), id: '' } });

  await t.clock.sleep(15 * MIN);
  x = ctx();
  await liveAdsBackTick_(x, 'SP');
  same([amazon.adsAsked.length, x.wrote], [3, []]);                // done today: nothing asked, nothing written
  t.clock.set('2026-12-09T00:00:00Z');                              // 8 Dec in Pacific
  await liveAdsBackTick_(ctx(), 'SP');
  same(amazon.adsAsked.slice(3).map(a => [a.name, a.start, a.end]), [
    ['liveback-sp-SP-' + Date.parse('2026-12-09T00:00:00Z'), '2026-09-09', '2026-12-07'],
    ['liveback-sb-SP-' + Date.parse('2026-12-09T00:00:00Z'), '2026-10-10', '2026-12-07'],
    ['liveback-sd-SP-' + Date.parse('2026-12-09T00:00:00Z'), '2026-10-05', '2026-12-07'],
  ]);
});

test('liveAdsBackTick_: FAILED → its error, done for today; building over 3 hours → dropped, asked again next run; an ask refused → its error, done for today', async () => {
  const { amazon, t, side, ctx } = setup();
  await liveAdsBackTick_(ctx(), 'CPC');
  const [sp, sb] = amazon.adsAsked.map(a => a.id);
  amazon.adsStatus = a => (a.id === sb ? 'FAILED' : a.id === sp ? 'PROCESSING' : 'COMPLETED');
  await t.clock.sleep(181 * MIN);                                   // over 3 hours
  await liveAdsBackTick_(ctx(), 'CPC');
  let st = await side('LIVE_ADSB_CPC');
  same([st.sp.id, st.sp.doneDay, st.sp.err], ['', undefined, undefined]);
  same([st.sb.id, st.sb.doneDay, st.sb.err], ['', '2026-12-07', 'report FAILED: stand-in failure']);
  same([st.sd.id, st.sd.doneDay, st.sd.n], ['', '2026-12-07', 2]);
  same(amazon.adsAsked.length, 3);
  await liveAdsBackTick_(ctx(), 'CPC');                            // the stuck one is asked again; the others are done today
  same(amazon.adsAsked.slice(3).map(a => a.type), ['spCampaigns']);

  const u = setup();
  u.amazon.adsCreate = a => (a.type === 'spCampaigns' ? { status: 400, json: { code: 'BAD_REQUEST', detail: 'startDate too old' } } : a.type === 'sdCampaigns' ? 'noId' : undefined);
  await liveAdsBackTick_(u.ctx(), 'SP');
  st = await u.side('LIVE_ADSB_SP');
  same([st.sp, st.sd], [{ err: 'ask: Ads API 400 on /reporting/reports :: {"code":"BAD_REQUEST","detail":"startDate too old"}', doneDay: '2026-12-07' },
    { err: 'no report id (PENDING)', doneDay: '2026-12-07' }]);
  u.amazon.adsCreate = () => undefined;
  await liveAdsBackTick_(u.ctx(), 'SP');
  same(u.amazon.adsAsked.map(a => a.type), ['sbCampaigns']);        // a refused ask is not tried again the same day
});

test('side-run addition 2: refused until Apps Script\'s LIVE_ADS_* / LIVE_ADSB_* are copied into the side state (state:copy … --side, pasted); --force runs anyway and says so', async () => {
  const { amazon, props, run } = setup();
  const sides = LIVE_COPY_KEYS.map(k => 'side_' + k);
  let r = await run(['live']);
  same([r.code, r.out[1]], [2, 'Refused: a side run of live starts from Apps Script\'s own stored values, copied into its side state first. Not copied yet: '
    + sides.join(', ') + '. Paste each from Apps Script\'s Script properties (Project Settings): '
    + LIVE_COPY_KEYS.map(k => 'sellora adsjobs state:copy ' + k + ' --side').join(' · ') + ' (the value, then Ctrl-D). Or add --force.']);
  assert.equal(amazon.calls.filter(c => c.api !== 'apps').length, 0);

  const ads = { t: { sp: { days: { '2026-12-06': {}, '2026-12-07': {} }, at: '2026-12-07T23:45:00.000Z', pendingId: '', err: '' }, sb: { err: 'report FAILED' }, sd: { pendingId: 'r9', askedMs: 1 } } };
  const back = { sp: { doneDay: '2026-12-07', n: 91, id: '' }, sb: { id: 'r7', askedMs: 1, askDay: '2026-12-07' } };
  r = await run(['state:copy', 'LIVE_ADS_SP', '--side'], JSON.stringify(ads));
  same([r.code, r.out], [0, ['Saved side_LIVE_ADS_SP (' + JSON.stringify(ads).length + ' characters): Products 2 days as of 2026-12-07T23:45:00.000Z · '
    + 'Brands no days, error: report FAILED · Display no days, a report building']]);
  r = await run(['state:copy', 'LIVE_ADSB_CPC', '--side'], JSON.stringify(back));
  same(r.out, ['Saved side_LIVE_ADSB_CPC (' + JSON.stringify(back).length + ' characters): Products done 2026-12-07 (91 days) · Brands done —, a report building · Display —']);
  same([await props.getProperty('LIVE_ADS_SP'), await props.getProperty('LIVE_ADSB_CPC')], [null, null]);
  r = await run(['live']);
  assert.match(r.out[1]!, /Not copied yet: side_LIVE_ADS_CPC, side_LIVE_ADSB_SP\./);
  for (const k of ['LIVE_ADS_CPC', 'LIVE_ADSB_SP']) await run(['state:copy', k, '--side'], '{}');
  r = await run(['live']);
  assert.match(r.out[1]!, /^Refused: Apps Script has no cache recent \(nothing cached for "recent" yet\)/, 'all copied: now the quiet-gap gate (11b-5) is what refuses');

  const u = setup();
  r = await withParts(NO_PARTS, () => u.run(['live', '--force']));
  same(r.out.slice(1, 3), ['  --force: ' + sides.join(', ') + ' not copied: the side run starts them empty',
    '  --force: NOT checked that Apps Script\'s pass is done, nor that no other side run is going']);
  assert.equal(r.code, 0);
});

test('switch day: state:copy LIVE_ADS_* / LIVE_ADSB_* saves the REAL value while the job is not live; refused once it is (unless --force), a side copy still allowed', async () => {
  const { props, run } = setup();
  let r = await run(['state:copy', 'LIVE_ADSB_SP'], '{"sp":{"doneDay":"2026-12-07"}}');
  same([r.code, r.out[0]!.split(':')[0], await props.getProperty('LIVE_ADSB_SP')], [0, 'Saved LIVE_ADSB_SP (31 characters)', '{"sp":{"doneDay":"2026-12-07"}}']);
  r = await run(['state:copy', 'LIVE_ADS_SP'], '[1]');
  same([r.code, r.out], [2, ['That is not a JSON object; nothing saved.']]);
  const live = setup({ env: { MIRROR_SKIP: LIVE_WRITES.join(',') } });
  await withParts(standIns([]), async () => {
    r = await live.run(['state:copy', 'LIVE_ADS_SP'], '{"t":{}}');
    same([r.code, r.out], [2, ['live is already LIVE here, so its own ticks write LIVE_ADS_SP: copy it BEFORE its names go into MIRROR_SKIP (or add --force).']]);
    r = await live.run(['state:copy', 'LIVE_ADS_SP', '--side'], '{"t":{}}');
    same([r.code, r.out], [0, ['Saved side_LIVE_ADS_SP (8 characters): Products — · Brands — · Display —']]);
    r = await live.run(['state:copy', 'LIVE_ADS_SP', '--force'], '{"t":{}}');
    same([r.code, await live.props.getProperty('LIVE_ADS_SP')], [0, '{"t":{}}']);
  }, true);
});

test('through the job: SP then CPC — the live reports, then the archive (nothing asked for a type done today); the read-only list names liveSnapshotJob', async () => {
  const { amazon, props, run } = setup();
  for (const k of ['LIVE_ADS_SP', 'LIVE_ADS_CPC']) await props.setProperty('side_' + k, '{"t":{}}');
  const today = { doneDay: '2026-12-07', id: '' };
  await props.setProperty('side_LIVE_ADSB_SP', JSON.stringify({ sp: today, sb: today, sd: today }));
  await props.setProperty('side_LIVE_ADSB_CPC', JSON.stringify({ sp: today, sb: today }));
  const r = await withParts({ ...NO_PARTS, ads: liveAdsTick_, adsBack: liveAdsBackTick_ }, () => run(['live', '--force']));
  assert.equal(r.code, 0);
  same(amazon.adsAsked.map(a => a.name.replace(/-\d+$/, '')), ['live-sp-SP', 'live-sb-SP', 'live-sd-SP', 'live-sp-CPC', 'live-sb-CPC', 'live-sd-CPC', 'liveback-sd-CPC']);
  assert.match(r.out.at(-1)!, /^tick 1: ok · snapshot never made · months done for — · not in Sellora yet: liveYoy_, /);
  for (const type of ['spCampaigns', 'sbCampaigns', 'sdCampaigns']) {
    assert.match(ADS_REPORT_TYPES_READ.find(x => x.type === type)!.by, /liveSnapshotJob: liveAdsTick_, liveAdsBackTick_ \(batch 11b-2\)/);
  }
  assert.equal(isAdsWrite('POST', '/reporting/reports'), false);
});
