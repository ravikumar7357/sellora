/* ================= ADS · WHAT WAS CHANGED AT AMAZON, THE SUMS (26 Dec 2026) =================
 * Amazon's own record of ad changes (the cache adChanges, backend/src/modules/ads/timers/changes.ts) made ready for PPC History, and laid
 * beside Sellora's record so that NO CHANGE SHOWS TWICE. Pure: everything comes in, nothing is read or drawn here. On the page:
 * ads/amz-changes.js.
 *
 * ONE CHANGE, TWO RECORDS. A change sent from Sellora (a bulk file, Apply, or done by hand and ticked as done) is an item of adsActions;
 * once it is made, Amazon's record holds it too. achJoin finds the two: Sellora's row stays the one row, with a step more ("In Amazon's
 * change history", to the second), and Amazon's is not drawn. What nothing in Sellora explains gets a row of its own, "Made at Amazon".
 * ACH_WANT is the ONE PLACE that says what a kind of item looks like in Amazon's record: a new kind of item needs one line there, or its
 * changes show twice.
 *   the same change = the same campaign and ad group, the same thing (by its number, else by its words), the same new value, and at the
 *   right time: from the moment it was downloaded or applied (what was there before is another change) until ACH.NEAR days after Sellora saw
 *   it at Amazon; a downloaded file may be uploaded any time after. One done by hand: ACH.NEAR days either side of the day that was ticked
 *   the pairs nearest in time come first, and each of Amazon's changes is used once: a bid raised twice to the same figure is two changes.
 *   What is known to have reached Amazon chooses before what is only out in a file
 *   an item that never left Sellora (waiting, approved, removed) explains nothing
 *   an item older than the range that Amazon made inside it is shown, or the change would stand nowhere
 * A row Amazon made of many (a hundred negatives put in together) loses only the words Sellora has.
 *
 * Main functions: achJoin, achItem, achKey. */

const ACH = { BACK: 30, NEAR: 3, UNDO: 7, SHOWN: 3 };      // days, days, days, words named on a row of many
const achBack = () => ACH.BACK * 864e5;
const ACH_THING = { cp: 'campaign', ag: 'ad group', ad: 'product ad', kw: 'keyword', nk: 'negative keyword', pt: 'target' };
const ACH_STATE = { ENABLED: 'Enabled', PAUSED: 'Paused', ARCHIVED: 'Archived' };
const ACH_STRAT = { LEGACY_FOR_SALES: 'Down only', LEGACY: 'Down only', AUTO_FOR_SALES: 'Up and down', AUTO: 'Up and down', MANUAL: 'Fixed bids', RULE_BASED: 'By a rule' };
const ACH_PLACE = { top: ['tos', 'Top of Search'], ros: ['ros', 'Rest of Search'], pp: ['pp', 'Product Page'] };
const ACH_SENT = ['exported', 'applying', 'applied', 'done', 'undone', 'failed'];   // (an apply that failed for Sellora can have gone through)
const ACH_MOMENT = 600000;                                 // ms: two clocks

// (made once: a year of changes is thousands of rows)
const ACH_NF = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ACH_DF = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Los_Angeles' });
const achUsd = v => '$' + ACH_NF.format(Number(v) || 0);
const achCap = s => (s ? s[0].toUpperCase() + s.slice(1) : '');
const achDayTxt = sec => (sec ? ACH_DF.format(sec * 1000) : 'none');
const achStep = (act, t) => ({ t, act, email: '', uid: '', person: 'Amazon record', dev: { id: '', label: '', name: '' }, sys: true });

/* ---------- the words of a keyword, a negative or a target ---------- */
// Two records' words for one thing, made equal: a keyword by its text and match type, a target without its quotes and spaces.
const achText = s => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
const achTarget = s => achText(s).replace(/["'\s]/g, '').replace(/_/g, '-').replace(/^asin=/, '');
const achKey = (kw, mt) => (/^(exact|phrase|broad)$/i.test(mt || '') ? achText(kw) + '|' + String(mt)[0].toLowerCase() : achTarget(kw));
const achLabelKey = label => (/\|[epb]$/i.test(label) ? achText(label) : achTarget(label));
// A label of the cache → { t: as the page names it, w: the words alone, m: E / P / B }.
function achWord(what, label) {
  const m = what === 'pt' ? null : /^(.*)\|([EPB])$/.exec(String(label));
  if (m) return { t: `${m[1]} (${{ E: 'exact', P: 'phrase', B: 'broad' }[m[2]]})`, w: m[1], m: m[2] };
  const s = String(label || '');
  return { t: /^(close-match|loose-match|substitutes|complements)$/.test(s) ? 'Auto · ' + s : s, w: s, m: '' };
}

/* ---------- one of Amazon's rows → a change as the page draws it ---------- */
/** row: [seconds, what, change, campaignId, adGroupId, id, label, from, to] (changes.ts); labels: the words left of a row of many.
 *  Shaped like a review item (search-terms.js staItem), so the page's filters, export and results take it as it is. What only a row made at
 *  Amazon has is x.ach (not x.amz: that is Amazon's answer to an Apply, on Sellora's own items): its name, from, to, thing, where, level, and
 *  of a row of many how many (n) and every word (all). */
function achItem(brand, pack, row, labels) {
  const [t, what, ch, cid, ag, id, label, from, to] = row, ms = t * 1000;
  const cn = (pack.cp || {})[cid] || '', agn = (pack.ag || {})[ag] || '', words = Array.isArray(label) ? labels || label : null;
  const own = what === 'cp' ? cn || 'Campaign ' + cid : what === 'ag' ? agn || 'Ad group ' + ag : what === 'ad' ? 'Product ad' : '';
  const one = words && words.length === 1 ? words[0] : words ? '' : label, w = achWord(what, one || ''), n = words ? words.length : 1;
  const asin = what === 'nk' && (/^asin="?([a-z0-9]{10})"?$/i.exec(one || '') || [])[1], thing = asin ? 'negative ASIN target' : ACH_THING[what] || what;
  const x = { id: ['amz', brand, t, what + ch, id || ag || cid].join('-'), brand, kind: 'camp', term: '', target: own || w.t || achCap(thing), kw: '', mt: '', kid: id || '', cid, ag, cn, agn,
    what: '', status: 'done', by: '', byEmail: '', at: ms, exportedAt: ms, doneAt: ms, ach: { name: '', from: '', to: '', thing: '', at: [], level: '', n, all: [] },
    trail: [achStep('made-at-amazon', ms)] };
  if (w.m && !words) { x.kw = w.w; x.mt = { E: 'EXACT', P: 'PHRASE', B: 'BROAD' }[w.m]; } else if (what === 'pt' && one) x.kw = one;
  // in full, for the opened row: the thing, and the campaign and ad group it is in (none for a campaign itself)
  const plc = ch === 'plc', camp = cn || 'Campaign ' + cid;
  x.ach.at = what === 'cp' ? (plc ? [camp] : []) : what === 'ag' ? [camp] : [camp, agn || (ag ? 'Ad group ' + ag : '')].filter(Boolean);
  // (txt: what the narrow column "What changes" says, so it names the thing itself: the badge with the name can be cut there)
  const set = (kind, name, a, z, txt) => {
    x.kind = kind;
    Object.assign(x.ach, { name, from: a || '', to: z || '', thing: what === 'ad' || n > 1 || x.target === z ? '' : asin ? asin.toUpperCase() : x.target });
    x.what = txt || (a ? a + ' → ' + z : z);
    return x;
  };
  const up = Number(to) > Number(from || 0) ? 'Raise' : 'Lower';
  if (ch === 'st') return set(to === 'PAUSED' ? 'pause' : 'state', ({ PAUSED: 'Pause ', ENABLED: 'Enable ', ARCHIVED: 'Archive ' }[to] || 'Change ') + thing,
    from ? ACH_STATE[from] || achCap(achText(from)) : '', ACH_STATE[to] || achCap(achText(to)), `${achCap(thing)} ${achText(ACH_STATE[to] || to)}`);
  if (ch === 'bid') { x.bid = { from: from || null, to: Number(to), dir: up === 'Raise' ? 'up' : 'down' }; return set('bid', from ? `${up} ${what === 'ag' ? 'default bid' : 'bid'}` : 'Set bid', from ? achUsd(from) : '', achUsd(to), what === 'ag' ? `Default bid ${from ? achUsd(from) + ' → ' : ''}${achUsd(to)}` : ''); }
  if (ch === 'bud') { x.budget = { from: from || null, to: Number(to) }; return set('budget', from ? up + ' budget' : 'Set budget', from ? achUsd(from) : '', achUsd(to), `Budget ${from ? achUsd(from) + ' → ' : ''}${achUsd(to)}`); }
  if (plc) {
    const [pk, name] = ACH_PLACE[label] || ['', label ? achCap(achText(label).replace(/_/g, ' ')) : 'Placement'], pc = v => Math.round(Number(v) || 0) + '%';
    x.target = name; x.plc = { pk, name, from: Number(from) || 0, to: Number(to) };
    return set('plc', up + ' placement', pc(from), pc(to), `${name} ${pc(from)} → ${pc(to)}`);
  }
  const turn = (kind, name, short, a, z) => set(kind, name, a, z, `${short}: ${a ? a + ' → ' : ''}${z}`), strat = v => (v ? ACH_STRAT[v] || achCap(achText(v).replace(/_/g, ' ')) : '');
  if (ch === 'str') return turn('camp', 'Bidding strategy', 'Bidding', strat(from), strat(to));
  if (ch === 'nm') { x.doneAt = x.exportedAt = 0; return turn('camp', 'Rename ' + thing, 'Name', String(from), String(to)); }   // a new name moves no figure: no result is worked out for it
  if (ch === 'sd' || ch === 'ed') return turn('camp', ch === 'sd' ? 'Start date' : 'End date', ch === 'sd' ? 'Starts' : 'Ends', achDayTxt(from), achDayTxt(to));
  // new things
  if (words && n > 1) {
    const all = words.map(l => achWord(what, l).t).filter(Boolean);
    x.ach.all = all;
    x.target = all.length ? all.slice(0, ACH.SHOWN).join(', ') + (n > ACH.SHOWN ? ` and ${n - ACH.SHOWN} more` : '') : achCap(thing) + 's';
  }
  if (what === 'nk') {
    const level = x.ach.level = ag ? 'ad-group level' : 'campaign level';
    if (asin) {
      Object.assign(x, { term: asin.toUpperCase(), kw: '', neg: { type: 'na', level: ag ? 'ag' : 'cp' } });
      return set('neg', 'Add negative ASIN target', '', '', 'Negative ASIN target · ' + level);
    }
    const type = { E: 'negativeExact', P: 'negativePhrase' }[w.m];
    if (n === 1) { x.term = w.w; x.target = w.t; }
    if (n === 1 && type) x.neg = { type, level: ag ? 'ag' : 'cp' };
    return set('neg', n > 1 ? 'Add negatives' : type ? 'Add negative ' + (w.m === 'E' ? 'exact' : 'phrase') : 'Add negative', '', '', n > 1 ? `${n} negatives · ${ag ? 'ad group' : 'campaign'}` : (type ? 'Negative ' + (w.m === 'E' ? 'exact' : 'phrase') : 'Negative') + ' · ' + level);
  }
  if (what === 'kw' || what === 'pt') return set('kw', 'New ' + thing + (n > 1 ? 's' : ''), '', '', n > 1 ? `${n} new ${thing}s` : 'New ' + thing);
  return set('camp', 'New ' + thing + (n > 1 ? 's' : ''), '', '', n > 1 ? `${n} new ${thing}s` : 'New ' + thing);
}

/* ---------- the same change in both records ---------- */
const achOf = (x, w) => Object.assign({ cid: x.cid, ag: x.ag }, w);
const achBid = (x, b, kw, mt, id) => [achOf(x, { w: ['kw', 'pt'], c: 'bid', id, l: achKey(kw, mt), to: b.to, back: b.from })];
const achState = (x, w, on, more) => [achOf(x, Object.assign({ w, c: 'st', to: on ? 'ENABLED' : 'PAUSED', back: on ? 'PAUSED' : 'ENABLED' }, more))];
const ACH_SAME_STRAT = { LEGACY_FOR_SALES: ['LEGACY_FOR_SALES', 'LEGACY'], AUTO_FOR_SALES: ['AUTO_FOR_SALES', 'AUTO'] };      // (Amazon's record of changes writes some of them shorter)
const ACH_OFF = ['ARCHIVED', 'PAUSED'];                    // a new thing taken back
/** Kind of item → what Amazon's record says when it was made: { w: kinds of thing, c: the change, cid, ag ('' = the campaign's own), id, l: its
 *  words (achKey), to: the new value, back: the value once it is undone; names: a new campaign is found by its name; born: with everything put
 *  in it as it was made }. [] or nothing: Amazon's record does not hold this kind. */
const ACH_WANT = {
  bid: x => x.bid && achBid(x, x.bid, x.kw, x.mt, x.kid),
  pause: x => achState(x, ['kw', 'pt'], false, { id: x.kid, l: achKey(x.kw, x.mt) }),
  budget: x => x.budget && [achOf(x, { w: ['cp'], c: 'bud', ag: '', to: x.budget.to, back: x.budget.from })],
  strat: x => x.strat && [achOf(x, { w: ['cp'], c: 'str', ag: '', to: ACH_SAME_STRAT[x.strat.to] || x.strat.to, back: ACH_SAME_STRAT[x.strat.from] || x.strat.from })],
  agbid: x => x.agbid && [achOf(x, { w: ['ag'], c: 'bid', to: x.agbid.to, back: x.agbid.from })],
  agstate: x => x.agstate && achState(x, ['ag'], x.agstate.to !== 'PAUSED', {}),
  plc: x => { const p = x.plc && Object.keys(ACH_PLACE).find(k => ACH_PLACE[k][0] === x.plc.pk); return p && [achOf(x, { w: ['cp'], c: 'plc', ag: '', l: p, to: x.plc.to, back: x.plc.from })]; },
  neg: x => x.neg && [achOf(x, { w: ['nk', 'pt'], c: 'new', ag: x.neg.level === 'cp' ? '' : x.ag, l: x.neg.type === 'na' ? achTarget(x.term) : achKey(x.term, x.neg.type === 'negativePhrase' ? 'phrase' : 'exact'), back: ACH_OFF })],
  exact: x => x.dest && [{ w: ['kw'], c: 'new', cid: x.dest.cid, ag: x.dest.ag, l: achKey(x.term, 'exact'), back: ACH_OFF }],
  asinT: x => x.dest && [{ w: ['pt'], c: 'new', cid: x.dest.cid, ag: x.dest.ag, l: achTarget(x.term), back: ACH_OFF }],
  stock: x => {
    const s = x.stock || {}, a = /^(pause|enable)-(ad|cp)$/.exec(s.act || '');
    if (a) return achState(x, [a[2]], a[1] === 'enable', a[2] === 'cp' ? { ag: '' } : { id: s.adId });
    return s.bid ? achBid(x, s.bid, s.bid.kw, s.bid.mt, s.bid.id) : s.create ? [{ w: ['cp'], c: 'new', ag: '', names: s.create.name, born: true, back: ACH_OFF }] : [];
  },
  launch: x => ((x.launch && x.launch.camps) || []).map((c, i) => ({ w: ['cp'], c: 'new', ag: '', cid: (x.cids || [])[i], names: c.n, born: true, back: ['PAUSED', 'ARCHIVED'] })),
};
const ACH_BORN_S = 3600;                                   // seconds: what is put in a new campaign as it is made

// When an item can have reached Amazon: { a, z, ref } in ms, and for one taken back, { a, z, ref } of that. null: it never left Sellora.
function achWhen(x, now) {
  if (!x || !ACH_SENT.includes(x.status)) return null;
  const n = v => (Number(v) > 0 ? Number(v) : 0), D = 864e5, ts = [x.exportedAt, x.applyAt, x.appliedAt, x.doneAt].map(n).filter(Boolean);
  if (!ts.length && x.status === 'failed') return null;
  // sent from here (a file, Apply): not before that moment. By hand, or nothing says when it was sent: some days before as well
  const sent = !x.hand && (n(x.exportedAt) || n(x.applyAt));
  if (!ts.length) ts.push(n(x.at));
  const made = { a: sent ? sent - ACH_MOMENT : Math.min(...ts) - ACH.NEAR * D, z: (['exported', 'applying'].includes(x.status) ? Math.max(now, ...ts) : Math.max(...ts)) + ACH.NEAR * D, ref: Math.min(...ts) };
  const u = x.status === 'undone' ? n(x.undoneAt) : 0;
  return { made, back: u ? { a: u - ACH.NEAR * D, z: u + ACH.UNDO * D, ref: u } : null };
}

/** The page's list: Sellora's items (own), and what Amazon's record adds.
 *  o: { own, more (older items: one is shown only when Amazon made it inside the range), packs: { SP, CPC } (adChanges.d), from, now: ms, trailOf: ppchTrailOf }
 *  → { items: own (a matched one as a copy, a step longer; the item itself is never touched) then Amazon's own, n: how many of those }. */
function achJoin(o) {
  const packs = o.packs || {}, S = v => String(v == null ? '' : v), low = s => S(s).trim().toLowerCase();
  // 1. what the items ask of Amazon's record
  const asks = [];
  const ask = x => {
    const when = achWhen(x, o.now), pack = packs[x && x.brand], f = when && pack && ACH_WANT[x.kind];
    const ws = (f && f(x)) || [];
    if (!ws.length) return;
    ws.forEach(w => {
      const named = !w.cid && w.names ? Object.keys(pack.cp || {}).filter(c => low(pack.cp[c]) === low(w.names)) : [w.cid];
      asks.push({ x, w, pack, cids: named.filter(Boolean).map(S), when, all: ws.length });
    });
  };
  const more = o.more || [];
  o.own.concat(more).forEach(ask);
  // 2. Amazon's changes in those campaigns, by campaign
  const by = new Map();
  asks.forEach(a => a.cids.forEach(c => by.set(a.x.brand + ':' + c, [])));
  Object.keys(packs).forEach(b => ((packs[b] || {}).e || []).forEach(r => { const l = by.get(b + ':' + r[3]); if (l) l.push(r); }));
  // 3. each ask takes the nearest that is the same
  const used = new Map(), steps = new Map();                // Amazon's row → true, or the places taken in its list of words; item → its steps
  const free = (r, i) => { const u = used.get(r); return !u || (u !== true && !u.has(i)); };
  const take = (r, i) => { if (!Array.isArray(r[6])) used.set(r, true); else (used.get(r) || used.set(r, new Set()).get(r)).add(i); };
  const fits = (r, a, c, to) => {
    const w = a.w;
    if (!w.w.includes(r[1]) || r[2] !== c) return -1;
    if (c !== 'new' && !(Array.isArray(to) ? to.includes(r[8]) : typeof to === 'number' ? Math.abs(Number(r[8]) - to) < 0.005 : S(r[8]) === S(to))) return -1;
    const same = !!w.id && S(w.id) === r[5];
    if (w.id && r[1] === 'ad' && r[5] && !same) return -1;      // an ad has no words: where both numbers are known, only they decide
    // (Amazon may name an ad group by its other kind of name, with letters in it: then the campaign and the words decide)
    if (!same && r[1] !== 'cp' && S(w.ag) !== r[4] && !(w.ag && /\D/.test(r[4]))) return -1;
    if (!w.l) return Array.isArray(r[6]) ? r[6].findIndex((_l, i) => free(r, i)) : free(r) ? 0 : -1;
    if (Array.isArray(r[6])) return r[6].findIndex((l, i) => achLabelKey(l) === w.l && free(r, i));
    return free(r) && (same || achLabelKey(r[6]) === w.l) ? 0 : -1;
  };
  // some asks and what they look for (c, to, win) → each ask's row, the nearest pairs first
  const pair = (list, look) => {
    const all = [], out = new Map();
    list.forEach(a => {
      const [c, to, win] = look(a);
      a.cids.forEach(cid => by.get(a.x.brand + ':' + cid).forEach(r => {
        const ms = r[0] * 1000;
        if (ms >= win.a && ms <= win.z && fits(r, a, c, to) >= 0) all.push({ a, r, c, to, far: Math.abs(ms - win.ref) });
      }));
    });
    all.sort((p, q) => p.far - q.far).forEach(p => {
      const i = out.has(p.a) ? -1 : fits(p.r, p.a, p.c, p.to);
      if (i < 0) return;
      out.set(p.a, p.r);
      take(p.r, i);
      if (p.a.w.born) by.get(p.a.x.brand + ':' + p.r[3]).forEach(q => { if (q[2] === 'new' && Math.abs(q[0] - p.r[0]) <= ACH_BORN_S) used.set(q, true); });
    });
    return out;
  };
  const sure = a => ['done', 'applied', 'undone'].includes(a.x.status), made = a => [a.w.c, a.w.to, a.when.made];
  const m1 = pair(asks.filter(sure), made), m2 = pair(asks.filter(a => !sure(a)), made);
  const backs = pair(asks.filter(a => a.when.back && a.w.back != null), a => [a.w.c === 'new' ? 'st' : a.w.c, a.w.back, a.when.back]);
  asks.forEach(a => {
    const r = m1.get(a) || m2.get(a), got = [r, backs.get(a)].filter(Boolean);
    if (!got.length) return;
    const s = steps.get(a.x) || steps.set(a.x, { t: new Set(), made: 0, all: a.all }).get(a.x);
    if (r) s.made++;
    if (a.w.born && r) s.born = Math.min(s.born || Infinity, r[0] * 1000);      // a launch of ten campaigns is one step, not ten
    got.forEach(q => { if (!(a.w.born && q === r)) s.t.add(q[0] * 1000); });
  });
  // 4. the list
  const when = s => [...s.t].concat(s.born || []).sort((p, q) => p - q);
  const items = o.own.concat(more.filter(x => steps.has(x) && when(steps.get(x)).some(t => t >= o.from))).map(x => {
    const s = steps.get(x);
    if (!s) return x;
    const at = when(s), trail = o.trailOf(x).concat(at.map(t => achStep('in-amazon-history', t)));
    // a file that is out and is in Amazon's record: it is there, whatever the review list has noted so far
    return Object.assign({}, x, { trail }, x.status === 'exported' && s.made === s.all ? { status: 'done', doneAt: at[at.length - 1] } : {});
  });
  const ids = new Map();
  let n = 0;
  Object.keys(packs).forEach(b => ((packs[b] || {}).e || []).forEach(r => {
    if (r[0] * 1000 < o.from) return;
    const u = used.get(r), left = !u ? null : u === true ? [] : r[6].filter((_l, i) => !u.has(i));
    if (left && !left.length) return;
    const it = achItem(b, packs[b], r, left), k = (ids.get(it.id) || 0) + 1;
    ids.set(it.id, k);
    if (k > 1) it.id += '-' + k;
    items.push(it);
    n++;
  }));
  return { items, n };
}
