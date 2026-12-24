/* ================= ADS · THE CAMPAIGN BUILDER FROM THE OTHER PAGES (PR 22, 23 Dec 2026) =================
 * Three pages link to the Campaign builder (ads/builder.js) with something filled in already:
 *   Search Term Analysis   a search term that is ready for its own campaign: that word, in the days on screen (cblRow, under the row's next step);
 *                          several ticked: all of them that are ready (cblSel, in the bar of the ticked rows)
 *   Product Performance    a product opened by its name ("Why did it move?"): its ready words, or, with no ads running, the goal New product (cblProduct)
 *   Inventory Guard        Ready to advertise: a size in stock whose product has no ads: the goal New product with that size (cblStock)
 *
 * WHAT IS OFFERED IS WHAT THE BUILDER WOULD TAKE. The same functions decide, so the two never disagree: cbWords (3 orders, 10 clicks, ACoS at or under the
 * target of the product or of its brand, in season, no exact keyword running, in no draft or launch) and cbChecks (30 days of stock, for sale). A product that
 * is short of stock or not for sale gets no link but the reason; one whose ads are over the target says so. Who may not open the builder sees no link
 * (cblMay), and the address itself is refused by core/nav.js as any page's is.
 * Nothing more is read for it when a page opens. Product Performance holds no search terms: they are read when a product is opened there.
 *
 * THE ADDRESS: #cbuild?tab=build&goal=&p=<brand|product>&w=<words>&s=<sizes>&win=<days>&from=<page>. w: "SP|cloth napkins", a line each. With words and no
 * product: those words, ticked on the Words tab. from is taken off once the link is opened, so that Back, Forward and a reload are told from a new press.
 * WHAT IT OPENS (cblIn, called by ads/builder.js once the figures are read): a word that is not ready any more stays out, and the page says which and why.
 * A BUILD THAT IS ON SCREEN ALREADY IS NEVER REPLACED WITHOUT ASKING (cblAskHtml): one a person began or changed, or a draft. Only a build that
 * another link opened and nobody touched makes room by itself. The same link again shows the build it opened, changes and all.
 * Nothing goes to Amazon from here. Main functions: cblRow, cblSel, cblProduct, cblStock, cblHref; cblRead, cblIn, cblOpen, cblAskHtml. */

const CBL_FROM = { st: 'Search Term Analysis', ppcn: 'Product Performance', invguard: 'Inventory Guard' };
// f: what the words of a model are judged by (cblFacts), p: the read Product Performance asked for, err: why it failed, asked: the listings were asked for, e: the product
// on screen there.
const CBL = { f: null, p: null, err: '', asked: false, e: null };
// A link that cannot be worked out is left out: the page it stands on is drawn all the same.
const cblTry = f => { try { return f() || ''; } catch (e) { console.error('Campaign builder link:', e); return ''; } };
const cblMay = () => typeof TAB_OK === 'function' && !!TAB_OK('cbuild');

/* ---------- the address ---------- */
// o: { from, goal, key: 'SP|<product>', words: [word], sizes: [ASIN], win }
const cblHref = o => pkHref('cbuild', { win: o.win && o.win !== '30' ? o.win : '', tab: o.key ? 'build' : '', goal: o.goal && o.goal !== 'best' ? o.goal : '', p: o.key || '',
  w: (o.words || []).map(w => w.brand + '|' + String(w.t).replace(/\s+/g, ' ').trim()).join('\n'), s: (o.sizes || []).join(), from: o.from });
// The words of an address: [{ b, t, k: 'SP|<key>' }], each once.
function cblWordsIn(text) {
  const m = new Map();
  String(text || '').split('\n').slice(0, 1000).forEach(l => {
    const x = /^(SP|CPC)\|(.+)$/.exec(l.trim()), k = x ? x[1] + '|' + staWordKey(x[2]) : '';
    if (x && !m.has(k)) m.set(k, { b: x[1], t: x[2].slice(0, 200), k });
  });
  return [...m.values()];
}
const cblSizesIn = s => [...new Set(String(s || '').toUpperCase().split(',').filter(a => /^[A-Z0-9]{10}$/.test(a)))].slice(0, 200);
/** What an address asks for (h: its parts, p: its product, win: its days, all read by cbFromHash): { d: a draft, key, goal, words, sizes, win, from }, or null for one
 *  that only says what to show. */
function cblRead(h, p, win) {
  const from = Object.prototype.hasOwnProperty.call(CBL_FROM, h.from || '') ? h.from : '';
  if (CB.tab === 'build') {
    const d = /^[a-z0-9]+$/.test(h.d || '') ? h.d : '';
    return p || d ? { d, key: p, goal: CB.goal, words: CB.goal === 'best' ? cblWordsIn(h.w) : [], sizes: cblSizesIn(h.s), win, from } : null;
  }
  const words = CB.tab === 'words' ? cblWordsIn(h.w) : [];
  return words.length ? { d: '', key: '', goal: 'best', words, sizes: [], win, from } : null;
}

/* ---------- a build: whose is it, was it touched ---------- */
// Everything a person can change in a build, as text. born: the same when a link, an address or a draft opened it; '' for one a person began.
const cblState = B => JSON.stringify([B.prod, B.tgt, B.sizes && [...B.sizes].sort(), B.only && [...B.only.keys()].sort(), [...B.force].sort(), [...B.drop].sort(), B.typed, Object.entries(B.bids).sort(), Object.entries(B.buds).sort(), B.total, B.state]);
const cblBorn = B => { B.born = cblState(B); return B; };
const cblChanged = B => B.born !== cblState(B);
const cblKept = B => !!B.id && !!lndDraft(B.id);   // it is a draft (somebody else may have sent or deleted it since)
const cblSig = L => JSON.stringify([L.key, L.goal, L.words.map(w => w.k).sort(), L.sizes.slice().sort()]);
// Is it what the link opened before? (An address without from is this page's own, met again by Back, Forward or a copy: the words in it are enough.)
const cblSame = (B, L) => (L.d ? B.id === L.d : B.key === L.key && B.goal === L.goal && (L.from ? B.sig === cblSig(L) : L.words.every(w => (B.lw || []).includes(w.b + '|' + w.t))));
// Does this build stand in the way of what a link opens?
const cblHeld = (B, L) => !!B.id || cblChanged(B) || (!!L.words.length && !!B.lw && B.lw.length > 0 && B.key === L.key && B.goal === L.goal);

/* ---------- opening it ---------- */
/** What the address asked for, once it can be opened: the figures and the review list are read, and nothing is being sent. now: the days of the address were asked
 *  for, so what is there is all there is. */
function cblIn(now) {
  const L = CB.link, B = CB.b;
  if (!L || !CB.ready || CB.busy || !staHave() || adsLeft('cbuild') || (cbLate(CB.win) && !now)) return;
  CB.link = null;
  if (L.from) cblShow();
  if (!L.key && !L.d) { cblTick(L); return; }
  const x = L.d ? lndDraft(L.d) : null, b = x ? x.brand : L.key.split('|')[0];
  if (!x) L.d = '';                                                        // sent or deleted since: its product alone
  if (!b) return;
  if (!adBrands().includes(b)) { pkMsg(`This link is for ${staBrandName(b)}, which your account does not show.`, true); return; }
  // the build on screen keeps its days, whatever days the link counts
  if (B && cblSame(B, L) && (L.d || B.win === L.win || cblChanged(B))) Object.assign(CB, { win: B.win || L.win, done: L.from ? null : CB.done });
  else if (B && !cblSame(B, L) && cblHeld(B, L)) Object.assign(CB, { ask: L, done: null, tab: 'build', goal: B.goal, win: B.win || CB.win });
  else cblOpen(L);
}
// On a phone the five boxes fill the first screen: what a link opened is brought up, under the bar at the top.
function cblShow() {
  if (!(window.innerWidth <= 760)) return;
  setTimeout(() => { const el = $('cbTabs'); if (el && cbOpen()) window.scrollBy(0, el.getBoundingClientRect().top - 76); }, 80);
}
function cblOpen(L) {
  Object.assign(CB, { ask: null, note: '', done: null, tab: 'build', win: L.win });
  const x = L.d ? lndDraft(L.d) : null;
  if (x) { cbDraftOpen(x); return; }
  const [b, pk] = [L.key.slice(0, L.key.indexOf('|')), L.key.slice(L.key.indexOf('|') + 1)];
  const B = CB.b = Object.assign(cbNew(L.key, L.goal), { sig: cblSig(L), lw: L.words.map(w => w.b + '|' + w.t), ls: L.sizes, fit: true });
  CB.goal = B.goal;
  if (CB.brand !== 'ALL' && CB.brand !== b) CB.brand = 'ALL';
  if (L.sizes.length) B.sizes = new Set(L.sizes);
  if (L.words.length) {
    B.only = new Map(L.words.filter(w => w.b === b).map(w => [w.k, w.t]));
    B.note = cblNote(cblTake(cbModel(), b, pk, L.words).miss, L.words.length);
  }
  cblBorn(B);
}
// Words into a build of this product: { on: the ones it takes, miss: [[word, why not]] }.
function cblTake(M, b, pk, words) {
  const on = [], miss = [];
  words.forEach(x => {
    const w = M.byKey.get(x.k), why = x.b !== b ? 'It is a word of your other brand.' : !w ? 'It has no order in these days.' : w.why || w.pk !== pk ? cbWhyOf(w.why || 'product')[2] : '';
    if (why) miss.push([x.t, why]); else on.push(w);
  });
  return { on, miss };
}
// Words for the Words tab: the ready ones ticked, instead of the ticks that were there.
function cblTick(L) {
  const M = cbModel(), on = [], miss = [], bs = adBrands();
  L.words.forEach(x => { const w = M.byKey.get(x.k); if (w && !w.why) on.push(w.k); else miss.push([x.t, !bs.includes(x.b) ? `It is a word of ${staBrandName(x.b)}, which your account does not show.` : w ? cbWhyOf(w.why)[2] : 'It has no order in these days.']); });
  const had = [...CB.sel].filter(k => !on.includes(k)).length;
  // a link from another page shows its words in Ready to launch; the page's own address (a reload, Back, a copy) keeps the box it names
  Object.assign(CB, { sel: new Set(on), box: L.from ? 'ready' : CB.box, tw: true });
  if (CB.b && CB.b.win && CB.b.win !== CB.win) CB.b.own = CB.b.win;        // (the build that is open keeps its days: back on its tab they are there again)
  CB.note = cblNote(miss, L.words.length, had ? `The ${cbS(had, 'word')} you had picked before ${had === 1 ? 'is' : 'are'} not picked any more.` : '');
}
// The words a link ticked, as they are ticked now: in the address of the Words tab, so a reload or a copy of it keeps them.
const cblTicks = () => (CB.tw && CB.m ? [...CB.sel].slice(0, 1000).map(k => { const w = CB.m.byKey.get(k); return w ? w.brand + '|' + w.t : ''; }).filter(Boolean).join('\n') : '');
const cblNote = (miss, all, more) => (miss.length || more ? { miss, all, more: more || '' } : '');
// What did not come along, and why: as long as the build (or the ticks) it belongs to is on screen.
function cblNoteHtml(N) {
  if (!N) return '';
  const l = N.miss || [], n = l.length, li = ([t, why]) => `<li><b>${cbEsc(t)}</b> <span>${cbEsc(why)}</span></li>`;
  return `<div class="cbl-note" role="status">${N.text ? `<p>${cbEsc(N.text)}</p>` : ''}${n ? `<p>${n === N.all ? (n === 1 ? 'This word did not come along:' : `None of the ${n} words came along:`) : `${n} of the ${N.all} words did not come along:`}</p><ul>${l.slice(0, 5).map(li).join('')}${n > 5 ? `<li>and ${n - 5} more</li>` : ''}</ul>` : ''}`
    + `${N.more ? `<p>${cbEsc(N.more)}</p>` : ''}</div>`;
}
/** Once the listings are read: a size typed for its product, a size or a product Sellora does not know. (Until then a product without ads is not known yet.) */
function cblFit() {
  if (CB.ask && !CB.b && !CB.done) cblOpen(CB.ask);                        // the build that stood in the way is gone (sent, or taken off): the link's turn
  const B = CB.b;
  if (!B || !B.fit || CB.lm !== 'done' || !staTitlesIn()) return;
  B.fit = false;
  const M = cbListings(cbModel());
  const same = !cblChanged(B), i = B.key.indexOf('|'), b = B.key.slice(0, i), a = B.key.slice(i + 1);
  if (!M.fam.has(B.key)) {
    const k = [...M.fam.keys()].find(x => x.startsWith(b + '|') && M.fam.get(x).has(a));
    if (!k) { CB.b = null; CB.note = { text: `Sellora does not know the product ${a} in ${staBrandName(b)}.` }; return; }
    B.key = k;
    if (!B.sizes) B.sizes = new Set([a]);
  }
  if (B.sizes && B.sizes.size && ![...B.sizes].some(x => M.fam.get(B.key).has(x))) {
    B.sizes = null;
    B.note = Object.assign({ miss: [], all: 0, more: '' }, B.note, { text: 'The size of this link is not one of this product, so Sellora picked the sizes.' });
  }
  if (same) cblBorn(B);
}

/* ---------- a build in the way: the question ---------- */
function cblAskHtml(M) {
  const L = CB.ask, B = CB.b;
  if (!L || !B) return '';
  const name = (k, goal) => { const i = k.indexOf('|'); return `<b>${cbEsc(cbName(M, k.slice(0, i), k.slice(i + 1)))}</b> (${cbEsc(staBrandName(k.slice(0, i)))}), ${cbEsc(cbGoalOf(goal).t)}`; };
  const x = L.d ? lndDraft(L.d) : null, n = L.words.length, add = !L.d && n > 0 && L.goal === 'best' && B.goal === 'best' && B.key === L.key, words = n ? `, with ${n === 1 ? `“${cbEsc(L.words[0].t)}”` : cbS(n, 'word')}` : '';
  const btn = (k, t, cls) => `<button type="button" class="${cls || 'ghost'}" data-cblask="${k}"${CB.busy ? ' disabled' : ''}>${t}</button>`;
  return `<div class="cbl-ask" role="region" tabindex="-1" aria-label="A build is open already" aria-describedby="cblAskT"><div id="cblAskT"><p>You have a build open: ${name(B.key, B.goal)}${cblKept(B) ? (cblChanged(B) ? ', a draft with changes you did not save' : ', a saved draft') : ', not saved'}.</p>`
    + `<p>${L.from ? `The link from ${CBL_FROM[L.from]}` : 'This address'} opens ${x ? `the draft of ${name(x.brand + '|' + x.launch.pk, x.launch.goal)}` : name(L.key, L.goal)}${words}.</p></div><div class="cb-btns">`
    + (add ? btn('add', n === 1 ? 'Add the word to my build' : 'Add the words to my build', 'cb-dl') + btn('open', 'Open it, without mine')
      : cblKept(B) && !cblChanged(B) ? btn('open', 'Open it. My draft stays under Launched', 'cb-dl') : btn('save', CB.busy === 'draft' ? 'Saving…' : 'Save mine as a draft, then open it', 'cb-dl') + btn('open', 'Open it, without mine'))
    + btn('keep', 'Keep mine') + '</div></div>';
}
// The keyboard: it goes to the question when that comes up, and stays on its buttons when the page is drawn again meanwhile (cblAt: where it is before that).
const cblAt = () => { const a = document.activeElement, box = a && a.closest ? a.closest('.cbl-ask') : null; return box ? (a.dataset || {}).cblask || 'box' : ''; };
function cblFocus(at) {
  const L = CB.ask, box = L ? $('cbBody').querySelector('.cbl-ask') : null;
  if (!box || !box.focus || (L.shown && !at)) return;
  L.shown = true;
  const b = at && at !== 'box' ? box.querySelector(`[data-cblask="${at}"]`) : null;
  (b && !b.disabled ? b : box).focus({ preventScroll: true });
}
async function cblAnswer(k) {
  const L = CB.ask, B = CB.b;
  if (!L || !B || CB.busy) return;
  if (k === 'save') {
    await cbDraftSave();
    if (CB.b !== B || CB.ask !== L || !B.id || cblChanged(B)) return;      // not saved (it said why), or changed meanwhile: the question stands
    cblOpen(L);
  } else if (k === 'open') cblOpen(L);
  else {
    if (k === 'add') {
      const i = B.key.indexOf('|'), T = cblTake(cbModel(), B.key.slice(0, i), B.key.slice(i + 1), L.words);
      T.on.forEach(w => { B.drop.delete(w.k); if (B.only) B.only.set(w.k, w.t); });
      B.lw = [...new Set((B.lw || []).concat(L.words.map(w => w.b + '|' + w.t)))];
      B.sig = cblSig(L);
      B.note = cblNote(T.miss, L.words.length);
    }
    CB.ask = null;
  }
  renderBuilder();
  cbUpTop();
  const tab = document.querySelector ? document.querySelector('#cbTabs [data-cbtab="build"]') : null;      // answered: the keyboard goes on at the build
  if (tab) tab.focus({ preventScroll: true });
}

/* ---------- what the other pages ask ---------- */
/** What the words of a model are judged by: the builder's own facts, kept until the model, the review list or the listings change. S: Search Term Analysis's model;
 *  null: about products only (Inventory Guard holds no model). can: a product's checks, w: the words asked for, rows: the model's rows by word. */
function cblFacts(S) {
  const key = [ST_RL.stamp, ST_RL.items.length, staTitlesIn(), CB.lm, STS.stamp || 0, CP.read || 0, cbStockAge('SP'), cbStockAge('CPC'), (typeof WEEKLY !== 'undefined' && WEEKLY.at) || '', S ? '' : ST.at + '|' + ((ST.ent || {}).at || '')].join('|');
  if (CBL.f && CBL.f.S === S && CBL.f.key === key) return CBL.f;
  return (CBL.f = Object.assign(cbFacts(S, S ? S.win : '30', S ? S.brands : adBrands(), ''), { key, can: new Map(), w: new Map(), rows: null }));
}
// A word of the model as the builder has it (brand|key), or null: no order, or not there.
function cblWord(F, k) {
  if (F.w.has(k)) return F.w.get(k);
  if (!F.rows) { F.rows = new Map(); F.S.rows.forEach(r => { const x = r.brand + '|' + (r.tk || r.tl), l = F.rows.get(x); if (l) l.push(r); else F.rows.set(x, [r]); }); }
  const w = cbWords({ rows: F.rows.get(k) || [], running: F.run, taken: F.taken, days: F.days, tgt: F.tgt, stale: F.stale })[0] || null;
  F.w.set(k, w);
  return w;
}
/** The builder's two checks of a product, here: { bad: a few words when it would stop there ('' = it would not), why: the sentence, ask: the stock is not known }.
 *  asins: only these sizes. (Whether a listing is for sale is known where the listings are read; the builder looks at it in any case.) */
function cblCan(F, b, pk, goal, asins) {
  const k = [b, pk, goal, (asins || []).join()].join('|');
  if (F.can.has(k)) return F.can.get(k);
  const quiet = cbQuiet(goal, b), all = cbSizes(F, b, pk), on = asins && asins.length ? new Set(asins) : cbSizePick(all, quiet), sizes = all.filter(x => on.has(x.asin));
  const [stock, sale] = cbChecks({ goal, pk, brand: b, sizes, stockAge: cbStockAge(b), reading: true, camps: [], running: null, taken: new Map(), quiet });
  const hit = !sizes.length ? ['no size known', 'Sellora knows no size of this product.'] : stock.ok === false ? ['low stock', stock.why] : sale.ok === false ? ['not for sale', sale.why] : !F.run[b] ? ['not known now', 'Amazon\'s list of keywords could not be read.'] : ['', ''];
  const out = { bad: hit[0], why: hit[1], ask: stock.ok == null ? stock.why : '' };
  F.can.set(k, out);
  return out;
}
// With unit costs a product has its own target, and it may be looser than its brand's: what is within the first and over the second says so
// ("Over Ridhi's 16%"), as no other page raises a bid there. '' when it is not so.
const cblOwn = (b, acos) => { const own = atgOf(b); return own.set && acos != null && atgR(acos) > own.high ? `${staBrandName(b)}'s ${own.high}%` : ''; };
const cblSum = l => l.reduce((t, r) => ({ sp: t.sp + (Number(r.sp) || 0), s: t.s + (Number(r.s) || 0) }), { sp: 0, s: 0 });
// A product with ads of which none is running: somebody may have paused them for what they cost, so it is no new product. What they did in the last 30 days, in
// words; '' for a product with an ad running, and for one that never had an ad. Its figures: those of its keywords and targets, as the line of Product
// Performance has them; where no search terms are read (Inventory Guard), those of its ads.
function cblOff(F, b, pk) {
  const k = b + '|' + pk, t = F.tgt(b, pk);
  if (!F.had.has(k) || F.ads.has(k)) return '';
  const g = F.S ? cblSum(F.S.tgAll.filter(x => x.brand === b && x.ai && x.ai.pk === pk)) : null, h = g && g.sp > 0 ? g : F.had.get(k), acos = h.s > 0 ? h.sp / h.s * 100 : null, over = h.sp > 0 && (acos == null || atgR(acos) > t);
  return 'None of its ads is running now. In the last 30 days they ' + (!(h.sp > 0) ? 'cost nothing.' : `${over ? 'cost more than the target allows' : 'were within the target'}: ${acos == null ? `${staMoney0(h.sp)} with no sale` : 'ACoS ' + staPct(acos)}, target ${t}%.`);
}
// The product some ASINs belong to in the builder: the one that holds the most of them.
function cblPk(F, b, asins) {
  cbListings(F);
  const n = new Map(), pm = (ST.ag[b] || {}).parent || {};
  if (!F.own) { F.own = new Map(); F.fam.forEach((as, k) => as.forEach(a => F.own.set(k.split('|')[0] + '|' + a, k.slice(k.indexOf('|') + 1)))); }
  asins.forEach(a => { const pk = pm[a] || F.own.get(b + '|' + a); if (pk) n.set(pk, (n.get(pk) || 0) + 1); });
  return ([...n].sort((x, y) => y[1] - x[1])[0] || [''])[0];
}
// (data-pkclose: pressed in a side panel, the panel closes)
const cblLink = (href, text, title, cls) => `<a class="${cls || 'sta-linkbtn'} cbl-go" data-cbl="1" data-pkclose="1" href="${staEsc(href)}" title="${staEsc(title)}">${text}</a>`;
const CBL_SAFE = 'Nothing goes to Amazon.';

/* ---------- Search Term Analysis ---------- */
// A row that may lead to a campaign: a search term, or all its paths together (All terms), that is not one to cut back here and not in the review list already.
const CBL_MAX = 300;   // words in one address, those with the most orders
const cblUp = r => !!r && (r.type === 'term' || !!r.paths) && !!(r.tk || r.tl) && !/^(neg|reduce|pause|iso|word)$/.test(r.next || '') && !(r.paths || [r]).some(x => x.asin || x.status === 'In review' || x.status === 'Negated');
/** Under a row's next step: the link, why there is none for a word that is ready, or ''. */
function cblRow(r) {
  if (!cblMay() || !cblUp(r) || !staHave()) return '';
  const F = cblFacts(STM || staModel()), w = cblWord(F, r.brand + '|' + (r.tk || r.tl));
  if (!w || w.why) return '';
  const C = cblCan(F, w.brand, w.pk, 'best'), name = cbName(F, w.brand, w.pk), own = cblOwn(w.brand, w.acos), no = t => `<small class="cbl-no">${staEsc(t)}</small>`;
  if (C.bad) return `<small class="cbl-no" title="${staEsc(`${w.t}: ready for its own campaign, but ${name} is not. ${C.why}`)}">No new campaign: ${C.bad}</small>`;
  return `<div class="cbl-row">${cblLink(cblHref({ from: 'st', key: w.brand + '|' + w.pk, words: [w], win: F.win }), 'Campaign builder →', `Build a campaign for “${w.t}” (${name}), filled in already. ${own ? `ACoS ${staPct(w.acos)}: within this product's own target of ${w.tgt}%, over ${own}. ` : ''}${C.ask ? C.ask + ' ' : ''}${CBL_SAFE}`)}${own ? no('Over ' + own) : ''}${r.next === 'lowstock' ? no(`Sizes with ${CBC.COVER} days of stock only, FC transfer counted`) : ''}${C.ask ? no('Stock not known') : ''}</div>`;
}
/** In the bar of the ticked rows: the ticked words that are ready, together. One product: its build; several: the Words tab with them ticked. */
function cblSel(rows) {
  if (!cblMay() || !staHave()) return '';
  const F = cblFacts(STM || staModel()), all = new Set(rows.filter(r => r.type === 'term' && !r.asin).map(r => r.brand + '|' + (r.tk || r.tl)));
  const up = [...new Set(rows.filter(cblUp).map(r => r.brand + '|' + (r.tk || r.tl)))].map(k => cblWord(F, k)).filter(w => w && !w.why && !cblCan(F, w.brand, w.pk, 'best').bad).sort(cbByOrders), on = up.slice(0, CBL_MAX), n = on.length;
  if (!n) return '';
  const ps = [...new Set(on.map(w => w.brand + '|' + w.pk))];
  return cblLink(cblHref({ from: 'st', key: ps.length === 1 ? ps[0] : '', words: on, win: F.win }), `Build with ${cbS(n, 'word')} →`,
    `${up.length > n ? `The ${n} with the most orders of ${staInt(up.length)} that are ready. ` : n === all.size ? '' : `${n} of the ${all.size} search terms picked ${n === 1 ? 'is' : 'are'} ready for ${n === 1 ? 'its' : 'their'} own campaign. `}Opens the Campaign builder${ps.length === 1 ? ` on ${cbName(F, ...ps[0].split('|'))}` : `: ${ps.length} products, one build each`}. ${CBL_SAFE}`);
}

/* ---------- Product Performance ---------- */
/** Over "Why did it move?": what the Campaign builder can do for the product opened (e: { key, asins, brand, old, disc }). The search terms are read now if no page of
 *  this visit has read them; the line is filled in then (cblPaint). */
function cblProduct(e) {
  CBL.e = null;
  if (!cblMay() || !e || e.old || e.disc || !adBrands().includes(e.brand)) return '';
  CBL.e = e;
  return `<section class="cbl-prod" id="cblProd" aria-live="polite">${cblProductIn(e)}</section>`;
}
const cblHead = '<b class="cbl-t">Campaign builder</b>';
function cblProductIn(e) {
  if (!(ST.loaded && ST.extra) || !(staTitlesIn() || CBL.asked) || !CB_STM['30']) {
    if (CBL.err) return `${cblHead}<span>The search terms could not be read. <button type="button" class="sta-linkbtn" data-cblagain="1">Try again</button></span>`;
    cblLoad();
    return `${cblHead}<span class="cbl-wait">Looking for words that are ready…</span>`;
  }
  const b = e.brand, S = cbSta('30'), F = cblFacts(S), pk = cblPk(F, b, e.asins), key = b + '|' + pk, one = e.asins.length === 1 && (F.fam.get(key) || new Set()).size > 1 ? e.asins : [];
  if (!pk) return '';
  if (S.info[b] && S.info[b].stale) return `${cblHead}<span>${staEsc(S.info[b].stale)}. No word can be launched now.</span>`;
  // its words, and its ads' own ACoS: of its keywords and targets, since the small search terms are in no list
  const mine = S.rows.filter(r => r.brand === b && r.ai && r.ai.pk === pk && !r.bad), tg = S.tgAll.filter(g => g.brand === b && g.ai && g.ai.pk === pk), sum = k => (tg.length ? tg : mine).reduce((t, r) => t + (Number(r[k]) || 0), 0), sp = sum('sp'), s = sum('s');
  const words = [...new Set(mine.filter(r => r.o > 0 && !r.asin).map(r => b + '|' + (r.tk || r.tl)))].map(k => cblWord(F, k)).filter(w => w && !w.why && w.pk === pk).sort(cbByOrders), n = words.length;
  const tgt = F.tgt(b, pk), acos = s > 0 ? sp / s * 100 : null, over = sp > 0 && (acos == null || atgR(acos) > tgt);
  const cost = over ? ` Its ads are over the target in these 30 days: ACoS ${acos == null ? 'with no sale' : staPct(acos)}, target ${tgt}%.` : cblOwn(b, acos) ? ` Its ads' ACoS is ${staPct(acos)}: within this product's own target of ${tgt}%, over ${cblOwn(b, acos)}.` : '';
  const off = cblOff(F, b, pk);
  if (!n && off) return `${cblHead}<span>${off} It has campaigns already, so no new one is suggested.</span>`;
  if (!n && !F.ads.has(key)) return cblNewHtml(F, b, pk, one, 'ppcn');
  if (!n) return `${cblHead}<span>No word of this product is ready for its own campaign.${cost}</span>`;
  const C = cblCan(F, b, pk, 'best', one), few = words.slice(0, 3).map(w => staEsc(w.t)).join(', ') + (n > 3 ? ` and ${n - 3} more` : ''), has = `${cbS(n, 'word')} ${n === 1 ? 'is' : 'are'} ready for ${n === 1 ? 'its' : 'their'} own campaign: ${few}.`;
  if (C.bad) return `${cblHead}<span>${has} <span class="cbl-no">Not now: ${staEsc(C.why)}</span></span>`;
  return `${cblHead}<span>${off ? 'None of its ads is running now. ' : ''}${has}${over ? `${cost} Only ${n === 1 ? 'this word, which is' : 'these words, which are'} under it, go${n === 1 ? 'es' : ''} along.` : cost}${C.ask ? ` <span class="cbl-no">${staEsc(C.ask)}</span>` : ''}</span>`
    + cblLink(cblHref({ from: 'ppcn', key, sizes: one }), 'Open in Campaign builder', `Opens a build with ${n === 1 ? 'this word' : `these ${n} words`} filled in. ${CBL_SAFE}`, 'cbl-btn');
}
function cblLoad() {
  if (CBL.p) return;
  CBL.p = (async () => {
    await new Promise(r => setTimeout(r, 400));                              // what was pressed is drawn, and moves in, first
    if (!(await staLoadSure())) throw new Error(ST.loadErr || 'no answer');
    if (!ST.extra) throw new Error(ST.extraErr || 'no answer');
    await staTitlesLoad();                                                   // (the listings not read: the words stand without them)
    CBL.asked = true;
    await new Promise(r => setTimeout(r, 30));                               // the line is on screen before the model is worked out
    cbSta('30');
  })().then(() => '', e => String((e && e.message) || e) || 'no answer').then(err => { CBL.err = err; CBL.p = null; cblPaint(); });
}
function cblPaint() { const el = $('cblProd'); if (el && CBL.e) el.innerHTML = cblProductIn(CBL.e); }
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('click', e => {
  const t = e.target && e.target.closest ? e.target : null;
  if (t && t.closest('[data-cblagain]')) { CBL.err = ''; cblPaint(); }
});

/* ---------- a product with stock and no ads: the goal New product ---------- */
// { x: a draft or launch that makes its first campaigns already, bad / why / ask: cblCan's, go: the link }
function cblNew(F, b, pk, sizes, from) {
  const x = F.taken.get(b + '|' + lnfNewKey(pk)), C = cblCan(F, b, pk, 'new', sizes);
  return Object.assign({ x }, C, { go: x ? (x.status === 'draft' ? cblLink(pkHref('cbuild', { tab: 'build', d: x.id, from }), 'Open the draft', `The draft everyone sees under Launched. ${CBL_SAFE}`, 'cbl-btn') : '')
    : C.bad ? '' : cblLink(cblHref({ from, goal: 'new', key: b + '|' + pk, sizes }), 'Open in Campaign builder', `Opens the goal New product with ${sizes.length ? 'this size' : 'this product'} filled in. ${CBL_SAFE}`, 'cbl-btn') });
}
const cblHadTxt = x => (x.status === 'draft' ? 'Its first campaigns are in a draft.' : 'Its first campaigns are in the review list or launched already.');
function cblNewHtml(F, b, pk, sizes, from) {
  const N = cblNew(F, b, pk, sizes, from), no = (t, s) => `<span>${t}${s ? ` <span class="cbl-no">${staEsc(s)}</span>` : ''}</span>`;
  return cblHead + (N.x ? no(cblHadTxt(N.x)) : N.bad ? no('No ads running.', 'Not for a new campaign now: ' + N.why) : no('No ads running. It can start with an auto and a phrase campaign.', N.ask)) + N.go;
}
/** Inventory Guard, Ready to advertise (c: a line of that card): a size in stock that is in no campaign. Other sizes of its product advertised: it is no new product, and
 *  the line says so. Nothing while the page's own suggestion is held (old stock) or in the review list. */
function cblStock(c) {
  const p = c && c.p, b = c && c.b;
  if (!cblMay() || !p || c.block || p.ads.length || !adBrands().includes(b) || !staHave() || !staTitlesIn() || c.rows.some(r => r.act === 'create' && r.note)) return '';
  const F = cblFacts(null), pk = cblPk(F, b, [p.asin]), key = b + '|' + pk, no = (t, dim) => `<small class="cbl-no${dim ? ' cbl-dim' : ''}">${staEsc(t)}</small>`;
  if (!pk) return '';
  if (F.ads.has(key)) return no('Other sizes of this product have ads running already.', true);
  const off = cblOff(F, b, pk);
  if (off) return no('Other sizes of this product have had ads. ' + off.replace('None of its ads', 'None of them'));
  const N = cblNew(F, b, pk, (F.fam.get(key) || new Set()).size > 1 ? [p.asin] : [], 'invguard');
  return N.x ? no(cblHadTxt(N.x), true) + N.go : N.bad ? no('Campaign builder: not now. ' + N.why) : N.go + (N.ask ? no(N.ask) : '');
}
