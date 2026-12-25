// TEMPORARY, never merged. node look.cjs <tree> <out.json> <w> <h> <mobile 0|1> <theme> : every Advertising page of a tree, as a picture and as the computed style of every element.
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const [tree, out, W, HH, mob, theme] = process.argv.slice(2);
const { start, sleep, ADS_PAGES, CACHE, PRODUCTS, WEEKS } = require(path.resolve(tree, 'frontend/tests/sellora-ads-harness.js'));
const STORE = { 'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 30, fallbackBe: 45 }, 'audit/costs': { c: {}, at: '' },
  'audit/weekly': { weeks: WEEKS, at: 'x', chunks: 1, n: 5 }, 'weeklyrows/0': { r: Object.fromEntries(PRODUCTS.map(([b, a, , , s, u]) => [a, { brand: b, weeks: Object.fromEntries(WEEKS.slice(4, 25).map(w => [w, { units: u * 7, revenue: s * 7, spend: s }])) }])) } };
const FP = pane => `(() => { const root = document.getElementById('${pane}'), els = [root, ...root.querySelectorAll('*')], o = []; const T = '::';
  const h = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36); };
  let props = null; const st = (e, p) => { const c = getComputedStyle(e, p); if (p && (c.content === 'none' || c.content === 'normal')) return ''; if (!props) props = [...c].sort(); let s = ''; for (const k of props) s += c.getPropertyValue(k) + ';'; return h(s); };
  { const c = getComputedStyle(root); window.__first = [...c].sort().map(k => k + ':' + c.getPropertyValue(k)); }
  for (const e of els) { const r = e.getBoundingClientRect(), cl = (typeof e.className === 'string' ? e.className : '').split(/\\s+/).filter(x => x && x !== 'has-dates').join('.'); o.push([e.tagName.toLowerCase() + (e.id ? '#' + e.id.replace(/^tabulator-.*/, 'tab') : '') + (cl ? '.' + cl : ''), [r.x, r.y + scrollY, r.width, r.height].map(v => Math.round(v * 10) / 10).join(), st(e), st(e, '::before'), st(e, '::after')].join(' | ')); }
  const bars = [...document.querySelectorAll('.px-toolbar')]; o.unshift('BARS ' + bars.map(b => [!!b.querySelector(':scope > .sx-dates'), getComputedStyle(b, '::after').content].join()).join(' ') ); return o; })()`;
(async () => {
  const H = await start({ out: path.dirname(path.resolve(out)) + '/shots' }), { ev, Hm, send, until, MODE } = H, res = {};
  MODE.lists = true;
  const load = async (hash, store) => { MODE.store = Object.assign({}, STORE, store || {}); await H.fresh(); await H.size(+W, +HH, mob === '1'); await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    await send('Page.navigate', { url: H.BASE + '/#' + hash }); await H.signedIn(); await H.theme(theme); };
  const keep = async (name, pane) => { await ev('document.fonts && document.fonts.ready.then(() => 1)'); await ev('window.scrollTo(0, 0)'); await sleep(700); let last = '', now = ''; for (let i = 0; i < 12; i++) { now = crypto.createHash('sha256').update(JSON.stringify(await ev(FP(pane)))).digest('hex'); if (now === last) break; last = now; await sleep(500); } const f = await H.shot(name, true); res[name] = { png: crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'), fp: await ev(FP(pane)), first: await ev('window.__first'), f }; };
  const has = () => ev(`[...document.querySelectorAll('#panePpcn .px-toolbar')].map(b => !!b.querySelector(':scope > .sx-dates') + '/' + b.classList.contains('has-dates')).join()`);
  await send('Emulation.setScrollbarsHidden', { hidden: true });
  await load('trends');
  for (const [t, pane] of ADS_PAGES.slice(0, 7)) { await H.open(t); await until(`!document.querySelector('#${pane} .adl')`, 20000, t); await keep('page-' + t, pane); }
  fs.writeFileSync(out, JSON.stringify({ res, note: {}, errs: H.errs })); H.stop(); process.exit(0);
  await H.open('ppcn'); await until(`!document.querySelector('#panePpcn .adl')`, 20000, 'ppcn');
  const set = code => Hm(`(() => { ${code}; pxRender(); })()`);
  const note = {};
  const st = async (name, before, after) => { if (before) await set(before); await sleep(400); if (after) { await ev(after); await sleep(400); } note[name] = await has(); await keep('ppcn-' + name, 'panePpcn'); };
  await st('range', `PX.mode = 'range'`);
  await st('range-30-days', `PX.dkey = 'd30'`);
  await st('child', `PX.level = 'child'`);
  await st('columns-by-date', `PX.level = 'parent'; PX.mode = 'cols'; PX.metric = 'rev'; PX.pc = { n: 4, len: 7, end: '', preset: null }`);
  await st('back-to-range', `PX.mode = 'range'`);
  await st('one-brand-picked', `PX.brand = 'CPC'`);
  await st('filters-open', `PX.brand = 'ALL'`, `document.querySelector('#panePpcn .sx-pxf').click()`);
  await st('menu-open', null, `(() => { document.querySelector('#panePpcn .sx-pxf').click(); document.querySelector('#panePpcn .sx-px .sx-more-btn').click(); })()`);
  await st('dates-more-open', null, `(() => { document.body.click(); document.querySelector('#panePpcn .sx-dmore-btn').click(); })()`);
  await st('nothing-found', `PX.q = 'no such product'`, 'document.body.click()');
  await load('ppcn', { 'perms/tester@example.com': { admin: false, tabs: ['weekly', 'trends', 'st'], brands: ['SP'] } });
  await until(`document.querySelectorAll('#panePpcn .px-toolbar').length > 0 && !document.querySelector('#panePpcn .adl')`, 25000, 'one brand');
  await st('one-brand-account');
  MODE.empty = true; await load('ppcn', { 'audit/weekly': undefined, 'weeklyrows/0': undefined }); await sleep(9000);
  await st('no-figures');
  fs.writeFileSync(out, JSON.stringify({ res, note, errs: H.errs })); H.stop(); process.exit(0);
})().catch(e => { console.log('LOOK stopped', e && e.stack); process.exit(1); });
