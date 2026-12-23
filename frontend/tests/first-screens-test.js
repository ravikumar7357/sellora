/* OUR OWN TEST: the few functions the first screens share (src/app/ads/first-screens.js, PR 18 of the Advertising plan): the folds, the hours in
 * words, the best and the slowest hour; and that every fold in index.html has its own name.   node tests/first-screens-test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 300) : '')); } };
const APP = path.join(__dirname, '..', 'src', 'app'), SRC = fs.readFileSync(path.join(APP, 'ads', 'first-screens.js'), 'utf8');
function load(kept, statics) {
  const on = {}, store = { 'sellora.folds': kept }, sent = [];
  const C = vm.createContext({ localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } }, window: { dispatchEvent: e => sent.push(e.type) }, Event: class { constructor(t) { this.type = t; } },
    document: { addEventListener: (t, f) => { on[t] = f; }, querySelectorAll: () => statics || [] } });
  vm.runInContext(SRC, C);
  const fold = (id, open) => ({ open, dataset: { fold: id }, matches: s => s === 'details[data-fold]' });
  return { run: c => vm.runInContext(c, C), store, sent, toggle: (id, open) => on.toggle({ target: fold(id, open) }), on, fold };
}
console.log('== folds ==');
{
  const S = load(null);
  ok('a fold starts closed, with its name and a few words', S.run(`afFold('x', 'More', 'three lists', '<p>in</p>')`) === '<details class="af-fold" data-fold="x"><summary><b>More</b><small>three lists</small></summary><div class="af-in"><p>in</p></div></details>');
  ok('…one that would hold nothing is not drawn', S.run(`afFold('x', 'More', '', '')`) === '');
  S.toggle('x', true);
  ok('opened: kept in this browser, and what is in it measures itself again', S.store['sellora.folds'] === '["x"]' && S.sent.join() === 'resize' && / open>/.test(S.run(`afFold('x', 'More', '', 'in')`)));
  S.toggle('x', false);
  ok('closed again: forgotten', S.store['sellora.folds'] === '[]' && !/ open>/.test(S.run(`afFold('x', 'More', '', 'in')`)));
  S.on.toggle({ target: { matches: () => false } });
  ok('any other list that opens is left alone', S.store['sellora.folds'] === '[]');
  const d = { open: false, dataset: { fold: 'plc-boxes' } }, e = { open: false, dataset: { fold: 'dp-cal' } };
  load('["plc-boxes"]', [d, e]);
  ok('the next visit: the folds in index.html stand as they were left', d.open === true && e.open === false);
  ok('…and something else in its place breaks nothing', (() => { try { load('{oops'); load('{"a":1}'); return true; } catch (x) { return false; } })());
}
console.log('== the hours of a day ==');
{
  const S = load(null), best = v => JSON.stringify(S.run(`afBestHours(${JSON.stringify(v)})`)), day = f => Array.from({ length: 24 }, (_, h) => f(h));
  ok('in words, over noon and midnight too', [0, 8, 11, 12, 20, 23].map(h => S.run(`afHourTxt(${h})`)).join(' | ') === '12 to 1 AM | 8 to 9 AM | 11 AM to 12 PM | 12 to 1 PM | 8 to 9 PM | 11 PM to 12 AM', [0, 8, 11, 12, 20, 23].map(h => S.run(`afHourTxt(${h})`)));
  ok('the best is the highest, the slowest the lowest; the earlier of two equal ones', best(day(h => (h === 20 || h === 21 ? 9 : h === 3 || h === 4 ? 1 : 5))) === '{"best":20,"slow":3}');
  ok('no orders at all, or every hour the same: neither is named', best(day(() => 0)) === 'null' && best(day(() => 4)) === 'null' && best([]) === 'null');
  ok('averages: whole from 10, one decimal under it, money with its sign', S.run(`[afAvg(57.4), afAvg(4.46), afAvg(0), afAvg(1914.2, true), afAvg(1234)].join('|')`) === '57|4.5|0|$1,914|1,234', S.run(`[afAvg(57.4), afAvg(4.46), afAvg(0), afAvg(1914.2, true), afAvg(1234)].join('|')`));
}
console.log('== the pages ==');
{
  const html = fs.readFileSync(path.join(APP, '..', 'index.html'), 'utf8'), names = [...html.matchAll(/data-fold="([\w-]+)"/g)].map(m => m[1]);
  const js = fs.readdirSync(path.join(APP, 'ads')).filter(f => f.endsWith('.js')).flatMap(f => [...fs.readFileSync(path.join(APP, 'ads', f), 'utf8').matchAll(/afFold\('([\w-]+)'/g)].map(m => [f, m[1]]));
  ok('every fold in index.html has a name of its own, none of them also drawn by a page', names.length >= 8 && new Set(names).size === names.length && !js.some(([, n]) => names.includes(n)), names);
  const order = fs.readFileSync(path.join(APP, 'ORDER'), 'utf8').split(/\r?\n/), at = f => order.indexOf(f);
  ok('first-screens.js stands before the pages that draw folds', at('ads/first-screens.js') > 0 && [...new Set(js.map(x => 'ads/' + x[0]))].every(f => f === 'ads/first-screens.js' || at(f) > at('ads/first-screens.js')), js);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
