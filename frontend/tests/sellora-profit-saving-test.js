/* PROFIT & MARGIN WHILE IT SAVES (2 Jan 2027).   node tests/sellora-profit-saving-test.js
 * sales/profit-margin.js on a made-up database whose answer comes when told to, with the question window (core/page-kit.js pkAsk) answered here.
 *   1. a cost is typed in Sellora's own window: what counts as a cost     2. the cell says "Saving…"; a save that fails keeps the old cost
 *   3. the cost model and     4. an import: "Saving…" on the button, the dialog stays when it can't be saved, with what was typed in it */
'use strict';
const { app, text, read, counter } = require('./sellora-sales-sandbox.js');
const { ok, eq, threw, done } = counter();
const WEEK = { weeks: ['2026-11-22', '2026-11-29', '2026-12-06', '2026-12-13'], at: '2026-12-16 05:47', chunks: 1 };
const ROWS = { K1: { brand: 'SP', weeks: { '2026-12-06': { u: 10, rev: 200, spend: 20 } } }, K2: { brand: 'SP', weeks: { '2026-12-06': { u: 5, rev: 100, spend: 0 } } } };
const WHY = 'Not saved: Sellora could not reach the database — check your internet connection and try again.';
const clone = v => JSON.parse(JSON.stringify(v)), tick = () => new Promise(r => setTimeout(r, 0));
const SAVING = (s => s.slice(s.indexOf("const STA_SAVING = 'Saving…';"), s.indexOf('/* UNDO AFTER EVERY "ADD TO REVIEW LIST"')))(read('ads/search-terms.js'));

async function page(costs) {
  const docs = { 'audit/weekly': WEEK, 'weeklyrows/0': { r: ROWS }, 'audit/costs': { c: costs || { K1: { c: 5, note: 'the sheet' } }, model: { ref: 15, fba: 11, ret: 10, oh: 10, sal: 10 }, at: '2026-12-01 10:00' } };
  const net = { let: null, sent: [], asked: [], answer: null };
  const snap = k => ({ exists: () => k in docs, data: () => clone(docs[k]) });
  const C = app({ now: '2026-12-16T18:00:00Z', files: ['ads/ppc-organic.js', 'sales/profit-margin.js'], vals: { pfWeeks: '4', pfBrand: 'ALL', pfView: 'asin', pfHave: '', pfFilter: '', wWeeks: '13', wBrand: 'ALL', wView: 'asin', wFilter: '', wMetric: 'sales' },
    ctx: { db: {}, doc: (d, a, b) => a + '/' + b, getDoc: async k => snap(k), sdToday: () => '2026-12-16', sdShift: (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10), serverTimestamp: () => 0, loadParentNames: async () => {}, HEALTH: { SP: { rows: [] }, CPC: { rows: [] } }, H_LOADED: true, H_UNREAD: {}, BSR_UNREAD: {},
      PNAME: {}, wParentOf: () => 'P', wTitle: a => 'Product ' + a, adsKit: f => f(), hLost: () => false, prompt: () => { throw new Error('the grey box'); },
      pkAsk: async o => { net.asked.push(o); const v = net.answer; if (v != null && o.field.check(v)) return null; return v; },
      // the save waits for net.let(ok)
      runTransaction: async (_, fn) => {
        const put = [];
        await fn({ get: async k => snap(k), set: (k, v) => put.push([k, v]), update: (k, v) => put.push([k, v]) });
        const good = await new Promise(r => { net.let = r; });
        if (!good) throw new Error('Failed to fetch');
        put.forEach(([k, v]) => { net.sent.push(clone(v)); Object.entries(v).forEach(([f, x]) => { const p = f.split('.'), last = p.pop(), at = p.reduce((o, n) => o[n], docs[k]); if (x === null) delete at[last]; else at[last] = clone(x); }); });
      } } });
  C.run(SAVING + '\n;globalThis.staSaving = staSaving;');
  await C.run('ensureProfit()');
  const click = asin => C.$('pfTable').on.click.forEach(f => f({ target: { closest: () => ({ dataset: { pf: asin } }) } }));
  const answered = async good => { const f = net.let; net.let = null; f(good); for (let i = 0; i < 4; i++) await tick(); };
  const row = asin => text(C, 'pfTable').split(/(?= K\d )/).map(r => r.trim() + ' ').find(r => r.startsWith(asin)) || '';
  return { C, docs, net, answered, row, async type(asin, v) { net.answer = v; click(asin); for (let i = 0; i < 4; i++) await tick(); }, msg: () => text(C, 'pfMsg'), box: () => net.asked[net.asked.length - 1] };
}

(async () => {
  console.log('== 1. typing a cost ==');
  {
    const P = await page();
    await P.type('K1', null);
    ok('asked in Sellora\'s own window: the product, what is meant, the cost of now, a number pad', P.box().title === 'Unit cost of K1' && /landed: goods, freight and duty/.test(P.box().text) && P.box().ok === 'Save' && P.box().field.value === '5' && P.box().field.mode === 'decimal' && /Leave it empty to clear/.test(P.box().field.hint), P.box());
    eq('left: nothing is saved', [P.net.sent.length, P.net.let], [0, null]);
    await P.type('K1', '5.00');
    eq('the same cost again: nothing to save', P.net.let, null);
    const check = P.box().field.check;
    eq('what is a cost', ['6', '5.2', '$5.20', '5,20', '1,234.50', '5.20 USD', '.99', '100000', ''].map(check), ['', '', '', '', '', '', '', '', '']);
    ok('what is not: said in the window', ['-5', '0', 'abc', '5.2.1', '100001', '5 or 6'].every(v => /positive number of dollars, \$100,000 at most/.test(check(v))), ['-5', '0', 'abc', '5.2.1', '100001', '5 or 6'].map(check));
    eq('…read as meant', P.C.run("['5,20', '1,234.50', '$5.204', '12,345'].map(pfTyped)"), [5.2, 1234.5, 5.2, 12345]);
    await P.type('K2', null);
    eq('a product without one: no word about clearing', P.box().field.hint, '');
  }

  console.log('== 2. the cell while it saves ==');
  {
    const P = await page();
    await P.type('K1', '6.5');
    ok('"$6.50 Saving…" in the cell', /\$6\.50 Saving…/.test(P.row('K1')), P.row('K1'));
    const n = P.net.asked.length;
    await P.type('K1', '9');
    eq('pressed again meanwhile: no second window', P.net.asked.length, n);
    await P.answered(true);
    ok('saved: the cost, and the line says what was saved', / \$6\.50 /.test(P.row('K1')) && !/Saving/.test(P.row('K1')) && P.msg() === 'Saved: one unit of K1 costs $6.50.', [P.row('K1'), P.msg()]);
    eq('…with who and when, and its note kept', P.docs['audit/costs'].c.K1, { c: 6.5, note: 'the sheet', at: '2026-12-16', by: 'x@example.com' });
    await P.type('K1', '7');
    await P.answered(false);
    ok('not saved: the old cost is back, with the reason', / \$6\.50 /.test(P.row('K1')) && P.msg() === WHY + ' K1 keeps its cost of $6.50.' && P.C.$('pfMsg').className === 'err', [P.row('K1'), P.msg()]);
    eq('…in the database too', P.docs['audit/costs'].c.K1.c, 6.5);
    await P.type('K2', '3');
    await P.answered(false);
    ok('a first cost that is not saved: none, as before', /— set —/.test(P.row('K2')) && P.msg() === WHY + ' K2 still has no cost.', [P.row('K2'), P.msg()]);
    await P.type('K1', '');
    await P.answered(true);
    ok('left empty: cleared', /— set —/.test(P.row('K1')) && !('K1' in P.docs['audit/costs'].c) && P.msg() === 'Saved: K1 has no unit cost any more.', [P.row('K1'), P.msg()]);
  }

  console.log('== 3. the cost model ==');
  {
    const P = await page(), { C } = P, save = C.$('pmSave'), dlg = C.$('pfModelModal').classList;
    save.innerHTML = 'Save';
    C.run('pfModelOpen()');
    C.$('pmRef').value = '12';
    save.onclick();
    for (let i = 0; i < 4; i++) await tick();
    ok('"Saving…" on the button, which takes no second press; the dialog stays', save.textContent === 'Saving…' && save.disabled === true && !dlg.contains('hide') && C.run('PF_MODEL.ref') === 15, [save.textContent, save.disabled]);
    await P.answered(false);
    ok('not saved: the reason in the dialog, what was typed still there, the page on the percentages of before', text(C, 'pmNote') === WHY + ' The percentages are as they were.' && !dlg.contains('hide') && C.$('pmRef').value === '12' && C.run('PF_MODEL.ref') === 15 && save.textContent === 'Save' && save.disabled === false, [text(C, 'pmNote'), save.textContent]);
    save.onclick();
    for (let i = 0; i < 4; i++) await tick();
    await P.answered(true);
    ok('pressed again with the line back: saved, closed, and every row on it', dlg.contains('hide') && C.run('PF_MODEL.ref') === 12 && /12% \/ 11% model|Cost model saved/.test(P.msg()) && P.docs['audit/costs'].model.ref === 12 && P.docs['audit/costs'].c.K1.c === 5, [P.msg(), P.docs['audit/costs'].model]);
  }

  console.log('== 4. an import ==');
  {
    const P = await page(), { C } = P, save = C.$('pfImpSave'), dlg = C.$('pfImpModal').classList;
    save.innerHTML = 'Import';
    C.$('pfImport').onclick();
    C.run("PF_IMP_STAGED = [{ asin: 'K1', c: 8 }, { asin: 'K2', c: 9, note: 'new' }]");
    save.disabled = false;
    save.onclick();
    for (let i = 0; i < 4; i++) await tick();
    ok('"Saving…" on the button, and both costs on their way', save.textContent === 'Saving…' && save.disabled === true && !dlg.contains('hide') && C.run('PF_WAIT.size') === 2, [save.textContent, C.run('PF_WAIT.size')]);
    await P.answered(false);
    ok('not saved: the dialog says nothing was imported, keeps the rows, and can be pressed again', text(C, 'pfImpErr') === WHY + ' Nothing was imported. Press Import to try again.' && !dlg.contains('hide') && save.textContent === 'Import' && save.disabled === false && C.run('PF_IMP_STAGED.length') === 2, [text(C, 'pfImpErr'), save.disabled]);
    ok('…and the page has the costs of before', / \$5\.00 /.test(P.row('K1')) && /— set —/.test(P.row('K2')), [P.row('K1'), P.row('K2')]);
    save.onclick();
    for (let i = 0; i < 4; i++) await tick();
    await P.answered(true);
    ok('…then saved, and closed', dlg.contains('hide') && P.msg() === 'Imported — 1 new, 1 updated.' && / \$8\.00 /.test(P.row('K1')) && P.docs['audit/costs'].c.K2.note === 'new' && P.docs['audit/costs'].c.K1.note === 'the sheet', [P.msg(), P.docs['audit/costs'].c]);
  }

  ok('no grey box of the browser on this page', !/[^.\w](prompt|confirm|alert)\(/.test(read('sales/profit-margin.js').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')));
})().catch(threw).then(done);
