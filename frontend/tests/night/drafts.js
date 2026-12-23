/* NIGHT CHECK, NEVER MERGED: drafts saved by the page of before (76), each by itself, opened again by that page and by the new one (GitHub 77). node drafts.js */
'use strict';
const L = require('./lib.js'), sleep = ms => new Promise(r => setTimeout(r, ms)), J = JSON.stringify;
const boot = async which => { const { X, T } = L.rich(which), H = await T.start(), R = X.reader(H); await H.fresh(); return Object.assign({}, R, { H, X }); };
const S = `(() => { const B = CB.b, X = B && cbBuild(cbModel()); return JSON.stringify({ key: B && B.key, id: B && B.id, goal: B && B.goal, words: X && X.words.map(w => w.t).sort(), camps: X && X.camps.map(c => [c.n, c.bud, c.bid, (c.pages || []).length]), bud: X && X.bud, sizes: X && X.on.map(x => x.asin), out: X && Object.entries(X.out.reduce((m, o) => { m[o.why] = (m[o.why] || 0) + 1; return m; }, {})), changed: B && typeof cblChanged === 'function' && cblChanged(B), note: (document.querySelector('.cbl-note') || { innerText: '' }).innerText.slice(0, 200) }); })()`;
const goal = g => `(() => { const l = cbGoalList(cbModel(), '${g}'); cbStart(l[0].key, '', null, '${g}'); return 1; })()`;
const best = more => `(() => { cbStart('SP|B0NAPPARNT'); ${more}; renderBuilder(); return 1; })()`;
const KINDS = {
  'all ready words': best(''),
  'two taken out by hand': best('cbBuild(cbModel()).words.slice(0, 2).forEach(w => CB.b.drop.add(w.k))'),
  'one added against the rules': best('CB.b.force.add(cbBuild(cbModel()).out.find(o => CB_SOFT.includes(o.why)).w.k)'),
  'own name, budget and target': best("Object.assign(CB.b, { prod: 'My Own Name', total: 44, tgt: 20 })"),
  'one ticked word': `(() => { const w = cbModel().words.find(w => w.t === 'cotton napkins'); cbStart('SP|B0NAPPARNT', '', [w.k]); return 1; })()`,
  'goal own': goal('own'), 'goal rivals': goal('rivals'), 'goal new': goal('new'),
};
const show = x => J([x.words, x.camps, x.bud, x.sizes, x.out]);
(async () => {
  const O = await boot('main'), base = O.H.MODE.store, N = await boot('pr');
  const open = async (R, id, doc) => {
    R.H.MODE.store = Object.assign({}, base, { ['adsActions/' + id]: doc });
    await R.H.fresh(); await R.nav('cbuild?tab=build&d=' + id); await sleep(6000); await R.stock(); await R.Hm('renderBuilder(); 1'); await sleep(400);
    return JSON.parse(await R.Hm(S));
  };
  for (const [n, f] of Object.entries(KINDS)) {
    O.H.MODE.store = base; await O.H.fresh(); await O.nav('cbuild'); await sleep(4500); await O.stock();
    await O.Hm(f); await sleep(2500); await O.Hm('(cbDraftSave(), 1)'); await sleep(1800);
    const id = await O.Hm('CB.b && CB.b.id'), doc = await O.ev(`window.__FB.STORE.get('adsActions/' + ${J(id)}) || null`);
    if (!doc) { L.say(n, 'was not saved'); continue; }
    const a = await open(O, id, doc), b = await open(N, id, doc);
    L.say(`${show(a) === show(b) ? 'SAME' : 'DIFF'} ${n}: goal ${b.goal}, ${b.words.length} words, ${b.camps.length} campaigns, $${b.bud}, counts as changed ${b.changed}, note ${b.note}`);
    if (show(a) !== show(b)) L.say('  before', show(a).slice(0, 900), '\n  now', show(b).slice(0, 900));
    await N.Hm('(cbDraftSave(), 1)'); await sleep(1500);
    const d2 = await N.ev(`window.__FB.STORE.get('adsActions/' + ${J(id)}) || null`), c = await open(O, id, d2);
    L.say('   saved again by the new page: picked words in it', ((d2.draft || {}).only || []).length, '; a page of before reads', c.words.length, 'words, the same', J(c.words) === J(b.words));
  }
  L.say('errors', [...new Set(O.H.errs)].slice(0, 4), [...new Set(N.H.errs)].slice(0, 4));
  O.H.stop(); N.H.stop(); L.done('drafts'); process.exit(0);
})().catch(e => { L.say('ERR', e.stack); process.exit(1); });
