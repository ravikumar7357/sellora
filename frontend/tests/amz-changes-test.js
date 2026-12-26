/* OUR OWN TEST (never touched by the sync): WHAT WAS CHANGED AT AMAZON, ON PPC HISTORY (26 Dec 2026), over the real files in the stand-in
 * page of ads-audit-test.js. Every name and figure is made up. The nightly read itself: backend/test/vishesh-changes.test.ts.
 *   1. Amazon's rows in words: every kind of change, the start of a row of many, what has no result
 *   2. one change in both records is one row: every kind of item Sellora sends, by its number or its words, late ticks, undone, twice the same
 *   3. PPC History: without Amazon's record the page is what it was, to the letter; with it the rows, chips, filters, words and export
 *   node tests/amz-changes-test.js */
'use strict';
const { ads, strip, tick } = require('./ads-audit-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));
const BASE = ['sales/sales-charts.js', 'ads/cards-calc.js', 'ads/daypart.js', 'ads/daypart-cal.js', 'ads/ads-cal.js', 'ads/today-calc.js', 'ads/today.js', 'ads/night-list.js', 'ads/ads-cards.js', 'ads/small-terms.js', 'ads/results-calc.js', 'ads/results.js'];
const MINE = ['ads/amz-changes-calc.js', 'ads/amz-changes.js'];
const NOW = '2026-12-22T20:00:00Z', D = 864e5, now = Date.parse(NOW), sec = iso => Date.parse(iso) / 1000, ago = d => now - d * D;
const page = o => {
  const C = ads(Object.assign({ now: NOW, files: BASE.concat(MINE), globals: { TAB_OK: () => true, TABS: [], TAB_TITLE: {}, TAB_INHERIT: {}, adsSettled: () => new Promise(() => {}), adsLeft: () => false } }, o));
  C.run("STS.where = 'fs'; pkChartWire = () => {}");
  return C;
};

const P = { at: '2026-12-22 20:12', till: sec('2026-12-22T14:42:00Z'), low: sec('2026-09-24T00:00:00Z'), cp: { 11: 'SP - Napkins', 12: 'SP - Runner Auto', 13: 'SP - New one' }, ag: { 71: 'Napkins', 72: 'Runners', 'A9X': '' }, gone: {} };
const pack = e => Object.assign({}, P, { e });
const T = sec('2026-12-10T09:30:00Z'), row = (what, ch, o) => { o = o || {}; return [o.t || T, what, ch, o.cid || '11', o.ag != null ? o.ag : what === 'cp' ? '' : '71', o.id || '', o.l != null ? o.l : '', o.from != null ? o.from : '', o.to != null ? o.to : '']; };

console.log('== 1. Amazon\'s rows in words ==');
const C0 = page(), J = code => JSON.parse(C0.run(`JSON.stringify(${code})`));
{
  const it = (r, b) => { C0.__r = r; C0.__p = pack([]); return J(`(x => { const m = ppchModel(x); return Object.assign({}, x, { m: { label: m.label, sub: m.sub, kind: m.kind, name: m.kindName, ch: m.ch, reached: m.reached, last: m.last.act, all: m.all, hay: m.hay }, w: rslWhen(x, tPtDay) }); })(achItem('${b || 'SP'}', __p, __r, null))`); };
  const say = r => { const x = it(r); return [x.m.kind, x.m.name, x.m.label, x.m.ch.from, x.m.ch.to, x.m.ch.text]; };
  same('a keyword\'s bid', say(row('kw', 'bid', { l: 'blue napkins|E', from: 0.5, to: 1250.6 })), ['bid', 'Raise bid', 'blue napkins (exact)', '$0.50', '$1,250.60', '$0.50 → $1,250.60']);
  same('an automatic target\'s bid', say(row('pt', 'bid', { l: 'loose-match', from: 0.9, to: 0.4 })), ['bid', 'Lower bid', 'Auto · loose-match', '$0.90', '$0.40', '$0.90 → $0.40']);
  same('a bid that was not there before', say(row('kw', 'bid', { l: 'napkins|B', to: 0.4 })), ['bid', 'Set bid', 'napkins (broad)', '', '$0.40', '$0.40']);
  same('an ad group\'s default bid', say(row('ag', 'bid', { from: 0.9, to: 0.95 })), ['bid', 'Raise default bid', 'Napkins', '$0.90', '$0.95', 'Default bid $0.90 → $0.95']);
  same('a campaign\'s daily budget', say(row('cp', 'bud', { from: 20, to: 35 })), ['budget', 'Raise budget', 'SP - Napkins', '$20.00', '$35.00', 'Budget $20.00 → $35.00']);
  same('a placement, each kind, and one Amazon may add', [say(row('cp', 'plc', { l: 'ros', from: 0, to: 15 })), say(row('cp', 'plc', { l: 'new_place', from: 0, to: 15 })), say(row('cp', 'plc', { l: 'top', from: 0, to: 25 })), say(row('cp', 'plc', { l: 'pp', from: 40, to: 0 }))], [['plc', 'Raise placement', 'Rest of Search', '0%', '15%', 'Rest of Search 0% → 15%'], ['plc', 'Raise placement', 'New place', '0%', '15%', 'New place 0% → 15%'], ['plc', 'Raise placement', 'Top of Search', '0%', '25%', 'Top of Search 0% → 25%'], ['plc', 'Lower placement', 'Product Page', '40%', '0%', 'Product Page 40% → 0%']]);
  same('paused, switched on, archived', [say(row('kw', 'st', { l: 'red|P', from: 'ENABLED', to: 'PAUSED' })), say(row('cp', 'st', { from: 'PAUSED', to: 'ENABLED' })), say(row('nk', 'st', { l: 'red|E', from: 'ENABLED', to: 'ARCHIVED' })), say(row('ad', 'st', { from: 'ENABLED', to: 'PAUSED' }))],
    [['pause', 'Pause keyword', 'red (phrase)', 'Enabled', 'Paused', 'Keyword paused'], ['state', 'Enable campaign', 'SP - Napkins', 'Paused', 'Enabled', 'Campaign enabled'], ['state', 'Archive negative keyword', 'red (exact)', 'Enabled', 'Archived', 'Negative keyword archived'], ['pause', 'Pause product ad', 'Product ad', 'Enabled', 'Paused', 'Product ad paused']]);
  same('the bidding strategy, the name, the last day (Amazon\'s day, US Pacific)', [say(row('cp', 'str', { from: 'LEGACY_FOR_SALES', to: 'SOME_NEW_WAY' })), say(row('cp', 'nm', { from: 'Old', to: 'SP - Napkins' })), say(row('cp', 'ed', { to: sec('2027-01-01T05:00:00Z') }))],
    [['camp', 'Bidding strategy', 'SP - Napkins', 'Down only', 'Some new way', 'Bidding: Down only → Some new way'], ['camp', 'Rename campaign', 'SP - Napkins', 'Old', 'SP - Napkins', 'Name: Old → SP - Napkins'], ['camp', 'End date', 'SP - Napkins', 'none', '31 Dec 2026', 'Ends: none → 31 Dec 2026']]);
  same('a new negative looks as Sellora\'s own does', say(row('nk', 'new', { l: ['paper napkins|P'] })), ['neg', 'Add negative phrase', 'paper napkins', '', '', 'Negative phrase · ad-group level']);
  same('…at campaign level', say(row('nk', 'new', { ag: '', l: ['paper|E'] })).slice(4), ['', 'Negative exact · campaign level']);
  same('…and a blocked product', say(row('nk', 'new', { l: ['asin="B0ABCDEFGH"'] })), ['neg', 'Add negative ASIN target', 'B0ABCDEFGH', '', '', 'Negative ASIN target · ad-group level']);
  const many = it(row('nk', 'new', { l: ['a|E', 'b|E', 'c|P', 'd|E', 'asin zebra|E'] }));
  same('five put in together: one row that names three; the search and the export have them all', [many.m.name, many.m.label, many.m.ch.text, many.m.all, many.m.hay.includes('zebra')],
    ['Add negatives', 'a (exact), b (exact), c (phrase) and 2 more', '5 negatives · ad group', 'a (exact), b (exact), c (phrase), d (exact), asin zebra (exact)', true]);
  same('new keywords, targets, ads, an ad group, a campaign', [row('kw', 'new', { l: ['x|E'] }), row('pt', 'new', { l: ['asin="B0ABCDEFGH"', 'loose-match'] }), row('ad', 'new', { l: ['', ''] }), row('ag', 'new'), row('cp', 'new', { cid: '99' })].map(r => say(r).slice(0, 3)),
    [['kw', 'New keyword', 'x (exact)'], ['kw', 'New targets', 'asin="B0ABCDEFGH", Auto · loose-match'], ['camp', 'New product ads', 'Product ads'], ['camp', 'New ad group', 'Napkins'], ['camp', 'New campaign', 'Campaign 99']]);
  const open = (r, b) => { C0.__r = r; C0.__p = Object.assign(pack([]), b); return strip(C0.run(`achMore(ppchModel(achItem('SP', __p, __r, null)))`)).replace(/ ([:,])/g, '$1'); };
  same('opened, each says the whole of it once: what, which one, from and to, where', [row('kw', 'bid', { l: 'blue napkins|E', from: 0.5, to: 0.6 }), row('kw', 'bid', { l: 'napkins|B', to: 0.4 }), row('ag', 'bid', { from: 0.9, to: 0.95 }), row('cp', 'bud', { from: 20, to: 35 }), row('cp', 'plc', { l: 'top', from: 0, to: 25 }),
    row('kw', 'st', { l: 'red|P', from: 'ENABLED', to: 'PAUSED' }), row('ad', 'st', { from: 'PAUSED', to: 'ARCHIVED' }), row('cp', 'str', { from: 'LEGACY_FOR_SALES', to: 'AUTO_FOR_SALES' }), row('cp', 'nm', { from: 'Old', to: 'SP - Napkins' }), row('cp', 'nm', { from: 'Old', to: 'Older' }),
    row('cp', 'sd', { from: sec('2026-12-30T10:00:00Z'), to: sec('2027-01-01T05:00:00Z') }), row('cp', 'new'), row('ag', 'new'), row('kw', 'new', { l: ['x|E'] })].map(r => open(r)),
  ['Raise bid: blue napkins (exact), $0.50 → $0.60, in SP - Napkins · Napkins', 'Set bid: napkins (broad), $0.40, in SP - Napkins · Napkins', 'Raise default bid: Napkins, $0.90 → $0.95, in SP - Napkins', 'Raise budget: SP - Napkins, $20.00 → $35.00', 'Raise placement: Top of Search, 0% → 25%, in SP - Napkins',
    'Pause keyword: red (phrase), Enabled → Paused, in SP - Napkins · Napkins', 'Archive product ad: Paused → Archived, in SP - Napkins · Napkins', 'Bidding strategy: SP - Napkins, Down only → Up and down', 'Rename campaign: Old → SP - Napkins', 'Rename campaign: SP - Napkins, Old → Older',
    'Start date: SP - Napkins, 30 Dec 2026 → 31 Dec 2026', 'New campaign: SP - Napkins', 'New ad group: Napkins, in SP - Napkins', 'New keyword: x (exact), in SP - Napkins · Napkins']);
  same('…a negative with its words and its level, also in an ad group of the same name; one with no names', [open(row('nk', 'new', { l: ['paper napkins|P'] }), { ag: { 71: 'paper napkins' } }), open(row('nk', 'new', { ag: '', l: ['paper|E'] })), open(row('nk', 'new', { l: ['asin="B0ABCDEFGH"'] }), { cp: {}, ag: {} })],
    ['Add negative phrase: paper napkins (phrase), ad-group level, in SP - Napkins · paper napkins', 'Add negative exact: paper (exact), campaign level, in SP - Napkins', 'Add negative ASIN target: B0ABCDEFGH, ad-group level, in Campaign 11 · Ad group 71']);
  same('…many: how many, where, every word', [open(row('nk', 'new', { ag: '', l: ['a|E', 'b|P'] })), open(row('ad', 'new', { l: ['', ''] }))], ['Add negatives, 2 together, campaign level, in SP - Napkins: a (exact), b (phrase)', 'New product ads, 2 together, in SP - Napkins · Napkins']);
  same('a blocked product that is archived is no keyword', say(row('nk', 'st', { l: 'asin="B0ABCDEFGH"', from: 'ENABLED', to: 'ARCHIVED' })).filter((_, i) => i === 1 || i === 5), ['Archive negative ASIN target', 'Negative ASIN target archived']);
  C0.__p = Object.assign(pack([]), { cp: { 11: '<i>cp' }, ag: { 71: '<i>ag' } });
  ok('…and nothing in it is page code', [row('kw', 'bid', { l: '<i>kw|E', from: 0.5, to: 0.6 }), row('cp', 'nm', { from: '<i>old', to: '<i>new' }), row('cp', 'plc', { l: '<i>top', to: 5 }), row('kw', 'st', { l: '<i>|E', from: '<i>on', to: '<i>off' }), row('nk', 'new', { l: ['<i>a|E', '<i>b|E'] })].every(r => { C0.__r = r; const h = C0.run(`achMore(ppchModel(achItem('SP', __p, __r, null)))`); return /&lt;i&gt;/i.test(h) && !/<i>/i.test(h); }));
  same('the search finds them by the name of the change, its level and its ends too', [many.m.hay.includes('add negatives'), many.m.hay.includes('ad-group level'), it(row('ad', 'st', { from: 'PAUSED', to: 'ARCHIVED' })).m.hay.includes('paused')], [true, true, true]);
  const b = it(row('kw', 'bid', { l: 'blue napkins|E', from: 0.5, to: 0.6 }));
  same('it was at Amazon the moment it was made: it gets a result, a new name gets none', [b.m.reached, b.m.last, b.w.from, b.w.to, b.w.cids, it(row('cp', 'nm', { from: 'a', to: 'b' })).w], [true, 'made-at-amazon', '2026-12-10', '2026-12-10', ['11'], null]);
}

console.log('== 2. one change in both records is one row ==');
{
  const item = o => Object.assign({ id: 'i' + JSON.stringify(o).length + (o.id || ''), v: 2, brand: 'SP', term: '', target: '', kw: '', mt: '', kid: '', cid: '11', ag: '71', cn: 'SP - Napkins', agn: 'Napkins', what: 'x', status: 'done', at: ago(14), exportedAt: ago(13), doneAt: ago(11.5),
    trail: [{ t: ago(14), act: 'added', person: 'Asha' }] }, o);                     // T is 12.4 days ago: between the download and the day it was seen
  const join = (own, e, more, o) => { C0.__o = Object.assign({ own, more: more || [], packs: { SP: pack(e), CPC: Object.assign(pack([]), {}) }, from: ago(90), now }, o); return J('achJoin(Object.assign({ trailOf: ppchTrailOf }, __o))'); };
  const one = (x, r) => { const j = join([x], [].concat(r[0] instanceof Array ? r : [r])); return [j.items.length, (j.items[0].trail || []).filter(s => s.act === 'in-amazon-history').map(s => s.t / 1000)]; };
  const both = (name, x, r) => same(name, one(item(x), r), [1, [T]]);
  const apart = (name, x, r) => same(name, one(item(x), r), [2, []]);
  const bid = { kind: 'bid', kw: 'Blue  Napkins', mt: 'EXACT', bid: { from: 0.5, to: 0.6, dir: 'up' } }, bidRow = row('kw', 'bid', { l: 'blue napkins|E', id: '501', from: 0.5, to: 0.6 });
  both('a bid, by its words', bid, bidRow);
  both('…by its number, whatever the words', Object.assign({}, bid, { kid: '501', kw: 'other' }), bidRow);
  apart('…another ad group is another, also when its name is not known', bid, row('kw', 'bid', { l: 'blue napkins|E', ag: '79', from: 0.5, to: 0.6 }));
  both('…when Amazon names the ad group in its other way, with letters', bid, row('kw', 'bid', { l: 'blue napkins|E', ag: 'A9X', from: 0.5, to: 0.6 }));
  apart('another bid, another match type, another ad group, another campaign: two rows', bid, row('kw', 'bid', { l: 'blue napkins|E', from: 0.5, to: 0.7 }));
  apart('…match type', bid, row('kw', 'bid', { l: 'blue napkins|P', from: 0.5, to: 0.6 }));
  apart('…ad group', bid, row('kw', 'bid', { l: 'blue napkins|E', ag: '72', from: 0.5, to: 0.6 }));
  apart('…campaign', bid, row('kw', 'bid', { l: 'blue napkins|E', cid: '12', from: 0.5, to: 0.6 }));
  both('an automatic target\'s bid', { kind: 'bid', kw: 'loose-match', mt: 'TARGETING_EXPRESSION_PREDEFINED', bid: { from: 1, to: 0.6 } }, row('pt', 'bid', { l: 'loose-match', from: 1, to: 0.6 }));
  both('a product target\'s bid', { kind: 'bid', kw: 'asin="B0ABCDEFGH"', mt: 'TARGETING_EXPRESSION', bid: { from: 1, to: 0.6 } }, row('pt', 'bid', { l: 'asin = "B0ABCDEFGH"', from: 1, to: 0.6 }));
  both('a pause', { kind: 'pause', kw: 'red', mt: 'BROAD' }, row('kw', 'st', { l: 'red|B', from: 'ENABLED', to: 'PAUSED' }));
  both('a placement', { kind: 'plc', ag: '', plc: { pk: 'tos', ix: 4, from: 0, to: 25 } }, row('cp', 'plc', { l: 'top', from: 0, to: 25 }));
  apart('…the other placement is another change', { kind: 'plc', ag: '', plc: { pk: 'pp', ix: 6, from: 0, to: 25 } }, row('cp', 'plc', { l: 'top', from: 0, to: 25 }));
  both('…Rest of Search', { kind: 'plc', ag: '', plc: { pk: 'ros', ix: 5, from: 0, to: 15 } }, row('cp', 'plc', { l: 'ros', from: 0, to: 15 }));
  apart('…and it is not Product Page', { kind: 'plc', ag: '', plc: { pk: 'pp', ix: 6, from: 0, to: 15 }, status: 'exported', doneAt: 0 }, row('cp', 'plc', { l: 'ros', from: 0, to: 15 }));
  both('a budget set by hand and ticked as done', { kind: 'budget', ag: '', budget: { from: 20, to: 35 } }, row('cp', 'bud', { from: 20, to: 35 }));
  both('a negative, exact, in the ad group', { kind: 'neg', term: 'paper napkins', neg: { type: 'negativeExact', level: 'ag' } }, row('nk', 'new', { l: ['paper napkins|E'] }));
  both('…a phrase, for the campaign', { kind: 'neg', term: 'paper', neg: { type: 'negativePhrase', level: 'cp' } }, row('nk', 'new', { ag: '', l: ['paper|P'] }));
  apart('…the ad group\'s is not the campaign\'s', { kind: 'neg', term: 'paper', neg: { type: 'negativePhrase', level: 'cp' } }, row('nk', 'new', { l: ['paper|P'] }));
  both('…a product, as Amazon may name a blocked one', { kind: 'neg', term: 'b0abcdefgh', neg: { type: 'na', level: 'ag' } }, row('nk', 'new', { l: ['asin="B0ABCDEFGH"'] }));
  both('…a product', { kind: 'neg', term: 'b0abcdefgh', neg: { type: 'na', level: 'ag' } }, row('pt', 'new', { l: ['asin="B0ABCDEFGH"'] }));
  both('a new exact keyword, in the campaign it was put in', { kind: 'exact', cid: '12', ag: '72', term: 'blue napkins', newBid: 0.7, dest: { cid: '11', ag: '71' } }, row('kw', 'new', { l: ['blue napkins|E'] }));
  both('a new product target', { kind: 'asinT', cid: '12', ag: '72', term: 'B0ABCDEFGH', newBid: 0.7, dest: { cid: '11', ag: '71' } }, row('pt', 'new', { l: ['asin="B0ABCDEFGH"'] }));
  both('stock: a product ad paused, a campaign switched on, a bid', { kind: 'stock', stock: { act: 'pause-ad', sku: 'X' } }, row('ad', 'st', { from: 'ENABLED', to: 'PAUSED' }));
  {
    // two ads of one ad group paused, the other one by somebody else and nearer in time: with its Ad ID ours is laid beside its own
    const ads = [row('ad', 'st', { id: '99', from: 'ENABLED', to: 'PAUSED' }), Object.assign(row('ad', 'st', { id: '41', from: 'ENABLED', to: 'PAUSED' }), { 0: T + 3600 })], ours = adId => one(item({ kind: 'stock', stock: Object.assign({ act: 'pause-ad', sku: 'X' }, adId ? { adId } : {}), exportedAt: T * 1000 - 60000, doneAt: T * 1000 }), ads);
    same('a product ad that went out with its Ad ID is only that ad', [ours('41'), ours(''), one(item({ kind: 'stock', stock: { act: 'pause-ad', sku: 'X', adId: '77' } }), ads)], [[2, [T + 3600]], [2, [T]], [3, []]]);
  }
  both('…', { kind: 'stock', ag: '', stock: { act: 'enable-cp' } }, row('cp', 'st', { from: 'PAUSED', to: 'ENABLED' }));
  both('…', { kind: 'stock', stock: { act: 'bid', bid: { id: '9', kw: 'red', mt: 'BROAD', from: 1, to: 0.3 } } }, row('kw', 'bid', { l: 'red|B', from: 1, to: 0.3 }));
  const born = [row('cp', 'new', { cid: '13' }), row('ag', 'new', { cid: '13', ag: '72', t: T + 60 }), row('ad', 'new', { cid: '13', ag: '72', l: [''], t: T + 90 }), row('kw', 'new', { cid: '13', ag: '72', l: ['a|E', 'b|E'], t: T + 120 })];
  both('a launch: its campaign by its name, with all that was put in it', { kind: 'launch', cid: '', ag: '', launch: { camps: [{ n: 'SP - New one' }] } }, born);
  both('…an automatic campaign made for stock', { kind: 'stock', cid: '', ag: '', stock: { act: 'create', create: { name: 'sp - new one' } } }, born);
  same('…a keyword somebody adds to it the next day is a change of its own', join([item({ kind: 'launch', cid: '', launch: { camps: [{ n: 'SP - New one' }] } })], born.concat([row('kw', 'new', { cid: '13', ag: '72', l: ['later|E'], t: T + 86400 })])).items.map(x => x.what), ['x', 'New keyword']);

  // time
  const at = o => join([item(Object.assign({}, bid, o))], [bidRow]).items.length, ms = T * 1000;
  same('done by hand, ticked three days late, or a moment too early: still one', [at({ hand: 1, exportedAt: ms + 2.9 * D, doneAt: ms + 2.9 * D }), at({ hand: 1, exportedAt: ms - 60000, doneAt: ms + 60000 }), at({ hand: 1, exportedAt: ms - 60000, doneAt: 0, status: 'exported' })], [1, 1, 1]);
  same('…a week apart they are two changes', at({ hand: 1, exportedAt: ms + 7 * D, doneAt: ms + 7 * D }), 2);
  same('a file cannot have made what was there before it was downloaded', at({ status: 'exported', exportedAt: ms + D, doneAt: 0 }), 2);
  same('a file that is out may be uploaded weeks later', at({ status: 'exported', exportedAt: ms - 20 * D, doneAt: 0 }), 1);
  same('what never left Sellora explains nothing', ['review', 'approved', 'removed'].map(status => at({ status })).concat(at({ status: 'failed', exportedAt: 0, doneAt: 0 })), [2, 2, 2, 2]);
  same('…an apply that failed for Sellora and went through at Amazon is one change', at({ status: 'failed', exportedAt: 0, applyAt: ms - 60000, doneAt: 0 }), 1);
  const out = join([item(Object.assign({}, bid, { status: 'exported', doneAt: 0 }))], [bidRow]).items[0];
  same('a file that is out and in Amazon\'s record is at Amazon, from Amazon\'s own moment', [out.status, out.doneAt], ['done', ms]);
  // taken back
  const undone = join([item(Object.assign({}, bid, { status: 'undone', undoneAt: ms + 5 * D }))], [bidRow, row('kw', 'bid', { l: 'blue napkins|E', from: 0.6, to: 0.5, t: T + 5 * 86400 })].reverse()).items;
  same('undone: the change and its return, both on Sellora\'s row', [undone.length, undone[0].status, undone[0].trail.filter(s => s.act === 'in-amazon-history').length], [1, 'undone', 2]);
  same('…a negative taken back is archived at Amazon', one(item({ kind: 'neg', term: 'p', neg: { type: 'negativeExact', level: 'ag' }, status: 'undone', undoneAt: ms + D }), [row('nk', 'st', { l: 'p|E', from: 'ENABLED', to: 'ARCHIVED', t: T + 86400 }), row('nk', 'new', { l: ['p|E'] })]), [1, [T, T + 86400]]);
  // twice
  const twice = [row('kw', 'bid', { l: 'blue napkins|E', from: 0.5, to: 0.6, t: T + 86400 }), bidRow];
  same('the same bid set twice: Sellora\'s takes the nearer one, the other stays', join([item(Object.assign({}, bid, { exportedAt: ms, doneAt: ms }))], twice).items.map(x => (x.ach ? x.at / 1000 : 'own')), ['own', T + 86400]);
  same('two items, one change at Amazon: it is given once', join([item(Object.assign({ id: 'a' }, bid)), item(Object.assign({ id: 'b' }, bid))], [bidRow]).items.map(x => x.trail.length), [2, 1]);
  // two items that look for the same change: the nearer one has it, and one known to be at Amazon goes before a file that may never have been uploaded
  const which = (a, b) => join([item(Object.assign({ id: 'a' }, bid, a)), item(Object.assign({ id: 'b' }, bid, b))], [bidRow]).items.map(x => [x.status, x.trail.length]);
  same('…the one that was sent nearest to it', which({ exportedAt: ms - 2 * D, doneAt: ms + D }, { exportedAt: ms - 3600000, doneAt: ms + D }), [['done', 1], ['done', 2]]);
  same('…not a file that was never uploaded', which({ status: 'exported', exportedAt: ms - 60000, doneAt: 0 }, { status: 'applied', exportedAt: 0, doneAt: 0, applyAt: ms - 9 * 60000, appliedAt: ms }), [['exported', 1], ['applied', 2]]);
  const list = join([item({ kind: 'neg', term: 'b', neg: { type: 'negativeExact', level: 'ag' } })], [row('nk', 'new', { l: ['a|E', 'b|E', 'c|E'] })]);
  same('a row of many loses only the word Sellora has', [list.items.length, list.items[1].target, list.items[1].what, list.n], [2, 'a (exact), c (exact)', '2 negatives · ad group', 1]);
  // older than the range
  const old = join([], [bidRow], [item(bid), item(Object.assign({ id: 'other' }, bid, { cid: '12' }))]);
  same('an item older than the range that Amazon made inside it is shown, as Sellora\'s; another old one is not', [old.items.map(x => [x.id, !!x.ach]), old.n], [[[item(bid).id, false]], 0]);
  same('…made before the range, neither is', join([], [bidRow], [item(bid)], { from: ms + D }).items.length, 0);
  same('Amazon\'s rows from before the range are not shown', [join([], [bidRow], [], { from: ms + 1 }).n, join([], [bidRow], [], { from: ms }).n], [0, 1]);
  same('the other brand\'s campaign with the same number is another campaign', join([item(Object.assign({}, bid, { brand: 'CPC' }))], [bidRow]).items.length, 2);
  C0.__o = { own: [item(bid)], more: [], packs: { SP: pack([bidRow]) }, from: 0, now };
  same('the review item itself is never touched', J('(() => { const was = JSON.stringify(__o.own); achJoin(Object.assign({ trailOf: ppchTrailOf }, __o)); return JSON.stringify(__o.own) === was; })()'), true);
  same('two of Amazon\'s rows never share a name in the page', join([], [row('ad', 'st', { from: 'ENABLED', to: 'PAUSED' }), row('ad', 'st', { from: 'ENABLED', to: 'PAUSED' })]).items.map(x => x.id), ['amz-SP-' + T + '-adst-71', 'amz-SP-' + T + '-adst-71-2']);
}

console.log('== 3. PPC History ==');
const OWN = [{ id: 'w1', brand: 'SP', kind: 'bid', cid: '11', ag: '71', cn: 'SP - Napkins', agn: 'Napkins', kw: 'blue napkins', mt: 'EXACT', term: '', target: 'blue napkins (exact)', what: '$0.50 → $0.60', bid: { from: 0.5, to: 0.6, dir: 'up' }, status: 'done', at: ago(14), exportedAt: ago(13), doneAt: ago(11.5),
  byEmail: 'asha.verma@example.com', by: 'Asha', trail: [{ t: ago(14), act: 'added', person: 'Asha', email: 'asha.verma@example.com', dev: { id: 'd1', label: 'Windows · Chrome 131', name: '' } }] },
{ id: 'w2', brand: 'CPC', kind: 'neg', cid: '21', ag: '', cn: 'CPC - Cloths', agn: '', term: 'plastic', target: '', what: 'Negative phrase · campaign level', neg: { type: 'negativePhrase', level: 'cp' }, status: 'review', at: ago(2), byEmail: 'ravi@example.com', by: 'Ravi', trail: [] }];
const HIS = { v: 1, at: '2026-12-22 20:12', err: {}, d: { SP: pack([row('cp', 'bud', { from: 20, to: 35, t: T + 9 * 86400 }), row('kw', 'bid', { l: 'blue napkins|E', from: 0.5, to: 0.6 }), row('nk', 'new', { l: ['a|E', 'b|E', 'c|E', 'zebra <b>|E'] })]),
  CPC: { at: '2026-12-22 20:14', till: P.till, low: P.low, cp: { 21: 'CPC - Cloths' }, ag: {}, gone: {}, e: [row('cp', 'st', { cid: '21', from: 'ENABLED', to: 'PAUSED' })] } } };
(async () => {
  const asked = [], draw = async (cache, files) => {
    const C = page({ files: files || BASE.concat(MINE), vals: { ppchBrand: 'ALL' }, baCall: async q => { asked.push(q.cache); if (q.cache === 'adChanges' && cache) return { ok: true, data: cache }; throw new Error('nothing cached for "' + q.cache + '" yet'); } });
    C.__items = OWN;
    ['ppchFAct', 'ppchFKind'].forEach(id => { const el = C.$(id); el.insertAdjacentHTML = (_where, h) => { el.innerHTML += h; }; });
    C.run(`getDocs = async () => ({ docs: __items.map(x => ({ id: x.id, data: () => x })), forEach() {} }); $('panePpch').classList.remove('hide'); TAB_NOW = 'ppch'; void ensurePpch();`);
    for (let i = 0; i < 40; i++) await tick();
    return C;
  };
  const IDS = ['ppchMsg', 'ppchSum', 'ppchActBar', 'ppchTitle', 'ppchSub', 'ppchTable', 'ppchFoot', 'ppchFAct', 'ppchFKind', 'ppchFPerson', 'ppchRes'];
  const all = C => (IDS.map(id => (C.els[id] || {}).innerHTML + '|' + (C.els[id] || {}).textContent).join('\n') + C.run('PK_PAGES.ppch.how')).split(C.run('ppchDeviceId()')).join('DEVICE').split(C.run('ppchDevShort(ppchDeviceId())')).join('DEVICE');
  const before = await draw(null, BASE), none = await draw(null), wrong = await draw({ v: 1, d: {} });
  ok('Amazon\'s record is not there yet: the page is the same as without these files, to the letter', all(before) === all(none) && all(none).length > 4000);
  ok('…also when the backend\'s first night has only begun', all(before) === all(wrong));
  // one that Sellora itself applied carries Amazon's answer (its amz field): it is Sellora's own, closed and opened
  const kept = OWN.slice();
  OWN.push(Object.assign({}, OWN[0], { id: 'w3', status: 'applied', appliedAt: ago(12), kw: 'red napkins', target: 'red napkins (exact)', amz: { keywordId: '501' } }));
  const was = await draw(null, BASE), now3 = await draw(null), on3 = await draw(HIS);
  const opened = C => { C.run(`PPCH.open.add('w3'); renderPpch();`); return C; };
  ok('…also with a change that Sellora applied at Amazon itself, closed and opened', all(was) === all(now3) && all(opened(was)) === all(opened(now3)) && /red napkins/.test(was.els.ppchTable.innerHTML));
  const w3 = strip((/<tr class="ppch-row(?:(?!<\/tr>)[\s\S])*red napkins[\s\S]*?<\/tr>/.exec(opened(on3).els.ppchTable.innerHTML) || [''])[0]);
  ok('…which stays Sellora\'s when Amazon\'s record is there', /Raise bid .*Applied/.test(w3) && !/Made at Amazon/.test(w3) && !/class="rsl-more"/.test(on3.els.ppchTable.innerHTML), w3);
  const csv3 = on3.run(`ppchCsvLines('item', PPCH_LAST).filter(l => /red napkins/.test(l)).join('\\n')`);
  ok('…in the export too', /Applied/.test(csv3) && !/Made at Amazon/.test(csv3), csv3);
  OWN.length = 0; OWN.push(...kept);
  same('…it was asked for once a page', asked.filter(x => x === 'adChanges').length, 4);

  const C = await draw(HIS), E = C.els, txt = id => strip(E[id].innerHTML), run = c => JSON.parse(C.run(`JSON.stringify(${c})`));
  const rows = () => [...E.ppchTable.innerHTML.matchAll(/<tr class="ppch-row[^>]*>([\s\S]*?)<\/tr>/g)].map(m => strip(m[1]));
  same('the rows: Sellora\'s two, and the three that nothing in Sellora explains', rows().length, 5);
  ok('…the bid sent from Sellora is there once, as Sellora\'s, a step longer', rows().filter(r => /blue napkins/.test(r)).length === 1 && /Done · seen at Amazon 2 steps/.test(rows().find(r => /blue napkins/.test(r))), rows());
  ok('…the budget: what, from and to, when, and "Made at Amazon"', rows().some(r => /SP - Napkins .*Raise budget Budget \$20\.00 → \$35\.00 Made at Amazon 1 step/.test(r)), rows());
  ok('…words from Amazon are text, never page code', !/zebra <b>/.test(E.ppchTable.innerHTML));
  same('the title', E.ppchTitle.textContent, 'Every change, from Sellora and at Amazon');
  ok('the line above: how many, as of when, what Amazon does not say; the old sentence is gone', /Sellora's record and Amazon's · last 90 days · 5 changes/.test(txt('ppchMsg')) && /3 made at Amazon, its record as of 22 Dec, \d\d:\d\d ?\. Sponsored Products only; Amazon does not say who made them\./.test(txt('ppchMsg')) && !/are not in this record/.test(txt('ppchMsg')), txt('ppchMsg'));
  same('the filters know the new words, once each', run(`[$('ppchFAct').innerHTML, $('ppchFKind').innerHTML].map(h => ['made-at-amazon', 'in-amazon-history', 'budget', 'state', 'camp'].map(k => h.split('value="' + k + '"').length - 1))`), [[1, 1, 0, 0, 0], [0, 0, 1, 1, 1]]);
  ok('…and the page\'s own explanation', /come from Amazon's record, read once a night/.test(C.run('PK_PAGES.ppch.how')) && !/are not in this record/.test(C.run('PK_PAGES.ppch.how')));
  C.run(`$('ppchFAct').value = 'made-at-amazon'; renderPpch();`);
  same('the action "Made at Amazon": Amazon\'s alone', rows().length, 3);
  C.run(`$('ppchFAct').value = ''; PPCH.kind = 'budget'; renderPpch();`);
  same('the change type "Budget"', rows().length, 1);
  C.run(`PPCH.kind = ''; $('ppchFilter').value = 'zebra'; renderPpch();`);
  same('the search finds a word inside a row of many', rows().length, 1);
  C.run(`PPCH.open.add(PPCH_LAST[0].id); renderPpch();`);
  ok('…which opens to all of them', /Add negatives, 4 together, ad-group level, in SP - Napkins · Napkins: a \(exact\), b \(exact\), c \(exact\), zebra &lt;b&gt; \(exact\)/.test(E.ppchTable.innerHTML.replace(/<\/?b>/g, '')), strip(E.ppchTable.innerHTML));
  C.run(`$('ppchFilter').value = ''; PPCH.open.clear(); PPCH.open.add('w1'); PPCH.open.add(ppchAll().find(x => x.budget).id); renderPpch();`);
  ok('a budget opened: the whole change in a line; Sellora\'s own has none', /Raise budget : SP - Napkins, \$20\.00 → \$35\.00 1[89] Dec/.test(txt('ppchTable')) && E.ppchTable.innerHTML.split('class="rsl-more"').length === 2, txt('ppchTable'));
  C.run(`$('ppchFilter').value = 'zebra'; renderPpch();`);
  ok('…and the export has them in full', C.run(`ppchCsvLines('item', PPCH_LAST).join('\\n')`).includes('"a (exact), b (exact), c (exact), zebra <b> (exact)"'));
  C.run(`$('ppchFilter').value = ''; PPCH.view = 'step'; renderPpch();`);
  ok('every step: Amazon\'s own moments among them', /In Amazon's change history/.test(txt('ppchTable')) && /Made at Amazon/.test(txt('ppchTable')));
  const x = run(`(s => ({ src: s.sources, n: s.totals[0], sheets: s.sheets.length }))(ppchXlSpec())`);
  ok('the Excel file says where the rows come from', x.n[1] === 5 && x.src.length === 2 && /change/.test(x.src[1][0]) && /as of 2026-12-22/.test(x.src[1][1]), x);
  C.run(`PPCH.view = 'item'; $('ppchBrand').value = 'CPC'; renderPpch();`);
  ok('one brand picked: its rows and its count', rows().length === 2 && /1 made at Amazon/.test(txt('ppchMsg')), txt('ppchMsg'));

  C.__long = { x: { ach: { all: Array.from({ length: 3000 }, (_, i) => 'a long made up word ' + i + ' (exact)') } }, label: 'short' };
  C.run(`__long.all = __long.x.ach.all.join(', ')`);
  const cell = C.run(`ppchCell(__long)`);
  ok('an Excel cell ends at a whole word and says that there is more', cell.length < 32767 && / \(exact\) … and more, in the CSV$/.test(cell), cell.slice(-60));

  // a night that failed, a first read that is not whole, a short record
  const bad = await draw({ v: 1, err: { SP: 'REFUSED: Amazon does not let this login read the change history' }, d: { SP: Object.assign(pack(HIS.d.SP.e), { stale: true }), CPC: Object.assign({}, HIS.d.CPC, { till: 0 }) } });
  ok('a night that failed is said, with the reason in its tip; a brand still being read too', /Amazon's changes could not all be read last night, so some may be missing until the next one/.test(strip(bad.els.ppchMsg.innerHTML)) && /title="REFUSED: Amazon does not let/.test(bad.els.ppchMsg.innerHTML) && /are being read for the first time/.test(strip(bad.els.ppchMsg.innerHTML)), strip(bad.els.ppchMsg.innerHTML));
  C.run(`$('ppchBrand').value = 'ALL'; PPCH.from = ${ago(365)}; renderPpch();`);
  ok('a year picked: how far back Amazon\'s record goes', /back to 2[34] Sep/.test(txt('ppchMsg')), txt('ppchMsg'));

  // someone ticks one as done while the page is open: the two rows become one at once
  C.run(`PPCH.items.push({ id: 'hand', brand: 'SP', kind: 'budget', budget: { from: 20, to: 35 }, cid: '11', ag: '', cn: 'SP - Napkins', what: '$20 → $35', status: 'done', at: ${(T + 9 * 86400) * 1000 + 3600000}, doneAt: ${(T + 9 * 86400) * 1000 + 3600000}, trail: [] }); renderPpch();`);
  same('a change ticked as done in Sellora and read from Amazon shows once', [rows().length, rows().filter(r => /\$20/.test(r)).length], [5, 1]);

  // a year of a busy account
  C.__many = { v: 1, err: {}, d: { SP: pack(Array.from({ length: 30000 }, (_, i) => row('kw', 'bid', { cid: '1' + (i % 40), id: String(i), l: 'w' + (i % 900) + '|E', from: 1, to: 1.1, t: Math.floor(now / 1000) - i * 200 }))) } };
  const t0 = Date.now();
  C.run(`ACHS.d = __many.d; ACHS.got++; renderPpch(); renderPpch();`);
  const took = Date.now() - t0;
  ok('30,000 of Amazon\'s changes draw at once, twenty-five a page', rows().length === 25 && took < 5000, took + ' ms');
  console.log('  (30,000 changes, drawn twice: ' + took + ' ms)');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
