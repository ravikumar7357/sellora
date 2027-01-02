/* TWO PEOPLE AT THE SAME TIME (2 Jan 2027).   node tests/sellora-two-at-once-test.js
 * Two computers on one stand-in database without locks, as the real one: a save is one call with a list of fields, and the last one wins.
 *   1. unit costs (sales/profit-margin.js saveCosts): each saves its own product, or only the percentages; a long import; a save that fails
 *   2. one task (sales/tasks.js tkUpdate): one comments while the other presses Done */
'use strict';
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS ' + n); } else { fail++; console.log('  FAIL ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const eq = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), { got, want });
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const src = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', f), 'utf8').replace(/\r\n/g, '\n');
// The named top-level functions and constants of a file, as they are.
const take = (f, names) => names.map(n => {
  const t = src(f), m = new RegExp('^(?:async )?function ' + n + '\\([\\s\\S]*?\\n}\\n', 'm').exec(t) || new RegExp('^(?:const|let) ' + n + ' = [^\\n]*\\n', 'm').exec(t);
  if (!m) throw new Error(f + ': ' + n + ' not found');
  return m[0];
}).join('\n');
const wait = ms => new Promise(r => setTimeout(r, ms));

// The database: a read takes a moment, a save lands in one step a moment later. `sent` = what each save carried.
function database(docs) {
  const store = clone(docs), sent = [], net = { down: false };
  const put = (o, at, v) => { const p = at.split('.'), last = p.pop(), x = p.reduce((y, k) => (y[k] && typeof y[k] === 'object' ? y[k] : (y[k] = {})), o); if (v === null) delete x[last]; else x[last] = clone(v); };
  const snap = (p, v) => ({ id: p, exists: () => v !== undefined, data: () => clone(v) });
  const get = async p => { await wait(5); return snap(p, clone(store[p])); };
  const api = { db: {}, doc: (_, c, id) => c + '/' + id, serverTimestamp: () => 'now', getDoc: get, setDoc: async () => { throw new Error('a whole document'); },
    runTransaction: async (_, fn) => {
      const w = [], r = await fn({ get, set: (p, d) => w.push({ p, d: clone(d) }), update: (p, d) => w.push({ p, f: clone(d) }) });
      await wait(20);
      if (net.down) throw new Error('Failed to fetch');
      w.forEach(x => { sent.push(x.f ? Object.keys(x.f) : 'all'); if (x.f) Object.entries(x.f).forEach(([k, v]) => put(store[x.p], k, v)); else store[x.p] = x.d; });
      return r;
    } };
  return { store, sent, net, api };
}
const WORDS = src('core/save-errors.js');
function computer(D, who, code, out) {
  const env = Object.assign({ ME: { email: who } }, D.api);
  return new Function(...Object.keys(env), WORDS + '\n' + code + '\nreturn { ' + out + ' };')(...Object.values(env));
}

(async () => {
  console.log('== 1. unit costs ==');
  const COSTS = take('sales/profit-margin.js', ['PF_DEFAULT_MODEL', 'PF_MODEL', 'COST', 'COST_AT', 'PF_LOADED', 'PF_UNREAD', 'PF_MANY', 'PF_SAVING', 'PF_WAIT', 'loadCosts', 'saveCosts']);
  const pc = (D, who) => computer(D, who, COSTS, `load: loadCosts, type: (a, c) => { if (c == null) delete COST[a]; else COST[a] = { c, by: ME.email }; return saveCosts({ costs: { [a]: COST[a] || null } }); },
    many: list => saveCosts({ costs: Object.fromEntries(list.map(([a, c]) => [a, { c }])) }), percent: m => saveCosts({ model: m }),
    cost: a => (COST[a] || {}).c, costs: () => COST, model: () => PF_MODEL, at: () => COST_AT, waiting: () => PF_WAIT.size`);
  const START = { 'audit/costs': { c: { K1: { c: 5, note: 'from the sheet' }, K2: { c: 6 }, K3: { c: 7 } }, model: { ref: 15, fba: 11, ret: 10, oh: 10, sal: 10 }, at: '2026-12-01 10:00', n: 3 } };
  const saved = D => Object.fromEntries(Object.entries(D.store['audit/costs'].c).map(([a, r]) => [a, r.c]));
  {
    const D = database(START), A = pc(D, 'asha'), B = pc(D, 'bharat');
    await Promise.all([A.load(), B.load()]);
    await Promise.all([A.type('K1', 5.5), B.type('K2', 6.5)]);
    eq('two computers, two products, the same moment: both costs are there', saved(D), { K1: 5.5, K2: 6.5, K3: 7 });
    eq('…each save carried its own product, no other', D.sent.map(f => f.filter(k => k.startsWith('c'))), [['c.K1'], ['c.K2']]);
    await A.type('K3', 7.5);
    eq('…and the next save brings the other\'s cost to this page too', [A.cost('K2'), B.cost('K3')], [6.5, 7]);
    await Promise.all([A.percent({ ref: 12, fba: 11, ret: 10, oh: 10, sal: 10 }), B.type('K9', 9)]);
    eq('one changes the percentages while the other types a cost: both stay', [D.store['audit/costs'].model.ref, saved(D).K9], [12, 9]);
    eq('…the percentages went alone', D.sent[3].filter(k => !/^(at|by|n|saved)$/.test(k)), ['model']);
    await B.type('K1', 5.6);
    eq('…and the other page works with them from its next save on', B.model().ref, 12);
    await B.type('K2', null);
    eq('a cost cleared is gone, the others stay', [saved(D), D.store['audit/costs'].n], [{ K1: 5.6, K3: 7.5, K9: 9 }, 3]);
  }
  {
    const D = database(START), A = pc(D, 'asha');
    await A.load();
    const first = A.type('K1', 1), second = A.type('K1', 2), third = A.type('K2', 8);
    eq('typed while the one before is still saving: on the page at once', [A.cost('K1'), A.cost('K2')], [2, 8]);
    await first;
    eq('…and still there when the first save is back', [A.cost('K1'), A.cost('K2')], [2, 8]);
    await Promise.all([second, third]);
    eq('…the last one typed is the one saved', [saved(D), A.waiting()], [{ K1: 2, K2: 8, K3: 7 }, 0]);
  }
  {
    const D = database(START), A = pc(D, 'asha'), B = pc(D, 'bharat');
    await Promise.all([A.load(), B.load()]);
    await B.type('K2', 6.5);
    await A.many(Array.from({ length: 500 }, (_, i) => ['N' + i, i + 1]));
    eq('an import of 500: one write of the list as it was read a moment before, B\'s newer cost in it', [Object.keys(saved(D)).length, saved(D).K2, D.sent[1].filter(k => k[0] === 'c')], [503, 6.5, ['c']]);
    await A.many([['K1', 4], ['K3', 3]]);
    eq('…a short one writes only its products', D.sent[2].filter(k => k[0] === 'c'), ['c.K1', 'c.K3']);
  }
  {
    const D = database(START), A = pc(D, 'asha');
    await A.load();
    D.net.down = true;
    const why = await A.type('K1', 9).then(() => '', e => e.message);
    D.net.down = false;
    await A.type('K2', 8);
    eq('a save that failed says so, and holds nothing up', [why, saved(D), A.waiting()], ['Failed to fetch', { K1: 5, K2: 8, K3: 7 }, 0]);
    const E = database({}), F = pc(E, 'asha');
    await F.load();
    await F.type('K1', 5);
    eq('the first cost of all: the list is made, with the percentages', [saved(E), E.store['audit/costs'].model.ref], [{ K1: 5 }, 15]);
  }

  console.log('== 2. one task ==');
  {
    const TASK = { 'history/t1': { kind: 'task', id: 't1', by: 'asha', to: { email: 'bharat' }, status: 'todo', upd: 1, doneAt: 0, doneBy: '', hist: [{ a: 'created', by: 'asha', at: 1 }], comments: [{ by: 'asha', at: 2, t: 'first' }], verdict: null, del: null } };
    const code = 'const TK = { tasks: {}, msg: "" }, tkWritable = () => true, tkMe = () => ME.email, tkWho = t => t.to, tkRepaint = () => {};\n' + take('sales/tasks.js', ['tkUpdate', 'tkMayMove', 'tkMoveFn', 'tkMove', 'tkComment']);
    const pcT = (D, who) => computer(D, who, code, 'TK, tkUpdate, tkMove, tkComment');
    const D = database(TASK), A = pcT(D, 'asha'), B = pcT(D, 'bharat');
    await Promise.all([A.tkComment('t1', 'second'), B.tkMove('t1', 'done')]);
    const t = D.store['history/t1'];
    eq('one comments while the other presses Done: both are there', [t.comments.map(c => c.t), t.status, t.doneBy, t.hist.map(h => h.a)], [['first', 'second'], 'done', 'bharat', ['created', 'done']]);
    ok('…neither save carried the other\'s fields', D.sent.length === 2 && D.sent.some(f => f.join() === 'upd,comments') && D.sent.some(f => f.includes('status') && !f.includes('comments')), D.sent);
    await B.tkMove('t1', 'todo');
    eq('opened again: what Done had set is cleared', [D.store['history/t1'].status, D.store['history/t1'].doneAt, D.store['history/t1'].doneBy], ['todo', 0, '']);
    const n = D.sent.length;
    await A.tkUpdate('t1', x => x);
    eq('nothing changed: nothing is written', D.sent.length, n);
    D.net.down = true;
    await A.tkComment('t1', 'third');
    ok('a comment that is not saved says so', /^The comment was not saved: Sellora could not reach the database/.test(A.TK.msg), A.TK.msg);
    await A.tkUpdate('t2', x => x).then(() => ok('a task that is gone', false), e => eq('a task that is gone is said', e.message, 'This task is no longer there.'));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
