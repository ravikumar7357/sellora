/* `sellora keywords` — THE SEARCH TERMS FROM DATADIVE, BY HAND (17 Dec 2026). Run it ON THE DROPLET, where the real DataDive key
 * is (cli/keywords.ts; `npm run keywords -- …` on a PC has no key and says so):
 *
 *   sellora keywords <SKU|ASIN> [--brand SP|CPC] [--niche <id>] [--refresh] [--raw]
 *
 * Prints: the setting, where things are kept, DataDive's quota (Dive tokens), the product (from Sellora's own copies), how its
 * niche was found (or our niche rule when there is none), the niche, its top 30 keywords, today's title and search terms, and the
 * search terms Sellora would write — what was used, held back and left out, and why. The same answer as POST st:terms.
 *   --brand    SP (Ridhi) or CPC; not given: the brand whose listing has this SKU / ASIN (Ridhi first)
 *   --niche    use this niche (as a person picking it would); not given: found (st-dd.ts stFind_)
 *   --refresh  read the niche, the ASIN index and the ASIN search from DataDive again now (all kept 7 days otherwise)
 *   --raw      also print DataDive's answers as sent (the field names), to check the shapes Sellora reads
 * Whatever SEARCH_TERMS_SOURCE says. READS ONLY: DataDive (GET; never a dive), Sellora's listing cache and catalog copy. Writes only
 * Sellora's DataDive cache (sellora.dd_cache). Nothing is sent to Amazon. Exit: 0 = done (a niche or not), 1 = DataDive could not
 * be read, 2 = wrong words or DD_API_KEY not set. */
import type { Brand } from '../../core/amazon/types.ts';
import { DD_KEEP_MS, ddNiche_, ddRead_, ddStore_ } from './create-dd.ts';
import { ddValue_ } from './create-dd-score.ts';
import type { J, ListingDeps } from './plumbing.ts';
import { stIndexAll_, stIndexOf_, stIndexSum_, stProduct_, stQuota_, stSource_, stTermsFor_, type StProduct } from './st-dd.ts';
import { stBytes_, stRanked_ } from './st-dd-terms.ts';

export const KEYWORDS_USAGE = [
  'sellora keywords <SKU|ASIN> [--brand SP|CPC] [--niche <id>] [--refresh] [--raw]',
  '  the DataDive niche of one product, its top 30 keywords and the search terms Sellora would write. Reads only.',
];

const nf = (n: number) => Math.round(n).toLocaleString('en-US');
const pad = (s: string, n: number) => (s.length >= n ? s : ' '.repeat(n - s.length) + s);
const day = (iso: string) => String(iso || '').slice(0, 10) || '—';

/** The first list of objects in an answer, and the answer's own field names: what --raw prints. */
function peek_(b: J): { keys: string[]; inner: string[]; first: J } {
  const keys = b && typeof b === 'object' && !Array.isArray(b) ? Object.keys(b) : [];
  const inner = b && b.data && typeof b.data === 'object' && !Array.isArray(b.data) ? Object.keys(b.data) : [];
  const seen = new Set<unknown>();
  const find = (x: J, depth: number): J => {
    if (!x || typeof x !== 'object' || depth > 4 || seen.has(x)) return null;
    seen.add(x);
    if (Array.isArray(x)) return x.length && x[0] && typeof x[0] === 'object' ? x[0] : null;
    for (const v of Object.values(x)) { const f = find(v, depth + 1); if (f) return f; }
    return null;
  };
  return { keys, inner, first: find(b, 0) };
}

async function raw_(d: ListingDeps, path: string, out: (s: string) => void) {
  const r = await ddRead_(d, path);
  if (!r.ok) { out('raw ' + path + '  could not be read: ' + r.error.slice(0, 200)); return; }
  const p = peek_(r.data);
  out('raw ' + path);
  out('    fields: ' + (p.keys.join(', ') || '(not an object)') + (p.inner.length ? '   data: ' + p.inner.join(', ') : ''));
  if (p.first) out('    first item: ' + JSON.stringify(p.first).slice(0, 700));
}

/** Runs the command; answers the exit code. `out` gets one line at a time. */
export async function keywordsByHand(d: ListingDeps, argv: string[], out: (line: string) => void): Promise<number> {
  let id = '', brand: Brand | '' = '', niche = '', refresh = false, raw = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--brand') { const b = String(argv[++i] || '').toUpperCase(); if (b !== 'SP' && b !== 'CPC') { out('--brand is SP (Ridhi) or CPC'); return 2; } brand = b; }
    else if (a === '--niche') { niche = String(argv[++i] || ''); if (!/^[A-Za-z0-9_-]{4,40}$/.test(niche)) { out('--niche needs a DataDive niche id'); return 2; } }
    else if (a === '--refresh') refresh = true;
    else if (a === '--raw') raw = true;
    else if (a === '--help' || a === '-h') { KEYWORDS_USAGE.forEach(out); return 0; }
    else if (a.startsWith('-') || id) { out('not understood: ' + a); KEYWORDS_USAGE.forEach(out); return 2; }
    else id = a.trim();
  }
  if (!id) { KEYWORDS_USAGE.forEach(out); return 2; }
  if (!d.config.DD_API_KEY) { out('not set: DD_API_KEY (a setting on the droplet; this command needs the real DataDive key)'); return 2; }
  const isAsin = /^B0[A-Z0-9]{8}$/i.test(id);
  const sku = isAsin ? '' : id, asin = isAsin ? id.toUpperCase() : '';

  out('SEARCH TERMS FROM DATADIVE — by hand (reads only: nothing is sent to Amazon or DataDive)');
  const src = stSource_(d);
  out('setting       SEARCH_TERMS_SOURCE=' + src + (src === 'legacy' ? ' (the screens use today\'s rules; this shows what DataDive would give)' : ' (the screens use DataDive)'));
  out('kept in       ' + (ddStore_(d).where === 'database' ? 'the database (sellora.dd_cache)' : 'memory only (no database settings: gone after this run)'));
  const q = await stQuota_(d);
  out('quota         ' + (q.ok ? 'Dive tokens: ' + (q.quota.used == null ? '?' : nf(q.quota.used)) + ' used of ' + (q.quota.capacity == null ? '?' : nf(q.quota.capacity))
    + (q.quota.left == null ? '' : ' — ' + nf(q.quota.left) + ' left') + (q.quota.refresh ? ' · renews ' + day(q.quota.refresh) : '') : 'not shown: ' + q.error.slice(0, 160)));
  if (raw) await raw_(d, '/v1/quota', out);

  // the product: Sellora's own copies (the listing cache, the ERP catalog)
  let P: StProduct | null = null;
  for (const b of (brand ? [brand] : ['SP', 'CPC']) as Brand[]) {
    const p = await stProduct_(d, b, sku, asin);
    if (p.from !== 'none' || brand) { P = p; break; }
  }
  if (!P) P = await stProduct_(d, 'SP', sku, asin);
  if (P.from === 'none' && sku) { out('product       SKU ' + sku + ' is not in the listing cache or the catalog copy' + (brand ? ' of ' + brand : ' of either brand') + '.'); return 2; }
  out('product       ' + P.brand + (P.sku ? ' · SKU ' + P.sku : '') + ' · ASIN ' + (P.asin || '—') + (P.parent ? ' · parent ' + P.parent : '') + (P.siblings.length ? ' · ' + P.siblings.length + ' sibling(s)' : '')
    + (P.productType ? ' · ' + P.productType : '') + ' (' + (P.from === 'listing' ? 'from the listing cache' : P.from === 'catalog' ? 'from the catalog copy only: no title or bullets' : 'not ours: no title or bullets') + ')');

  // the ASIN index: read when missing, 7 days old, or --refresh
  let idx = await stIndexOf_(d);
  if (!idx || !idx.builtAt || d.now() - idx.builtAt >= DD_KEEP_MS || refresh) {
    out('index         reading our DataDive niches' + (idx ? ' again' : '') + ' (25 a step)…');
    const r = await stIndexAll_(d, { refresh, step: s => out('              ' + s.read + ' of ' + s.of) });
    if (!r.ok) out('index         could not be read: ' + String(r.error).slice(0, 160) + ' — DataDive\'s search by ASIN is still tried');
    idx = await stIndexOf_(d);
  }
  if (idx) {
    const s = stIndexSum_(idx, d.now());
    out('index         read ' + day(s.builtAt || '') + ' · ' + s.niches + ' niche(s), ' + nf(s.asins) + ' ASINs, ' + s.withOurs + ' with one of our ASINs'
      + (s.types.length ? ' · product types: ' + s.types.join(', ') : '') + (s.failed.length ? ' · ' + s.failed.length + ' niche(s) could not be read' : ''));
  }
  if (raw) await raw_(d, '/v1/niches?pageSize=1&currentPage=1' + (P.asin ? '&searchAsin=' + P.asin : ''), out);

  const r = await stTermsFor_(d, P, { niche, refresh });
  if (!r.ok) { out('DataDive      ' + r.error); (r.tried || []).forEach((t: string) => out('tried         ' + t)); return 1; }
  if (!r.niche) {
    out('niche         none — ' + r.note);
    (r.tried || []).forEach((t: string) => out('tried         ' + t));
    out('what to do    ' + r.how);
    out('              Then: sellora keywords ' + id + ' --refresh');
    return 0;
  }
  const n = r.niche;
  const via: Record<string, string> = { given: 'the --niche given', pick: 'a person\'s pick (' + n.by + ')', asin: 'the index, this ASIN', parent: 'the index, the parent ASIN ' + n.by,
    sibling: 'the index, a sibling ASIN ' + n.by, competitor: 'the index, a competitor ASIN ' + n.by, search: 'DataDive\'s search by ASIN ' + n.by,
    type: 'our niche rule: one niche per product type (' + n.by + ')' };
  out('niche         ' + n.id + (n.label ? ' "' + n.label + '"' : '') + (n.researched ? ' · researched ' + day(n.researched) : '') + ' · found by ' + (via[n.via] || n.via));
  if (n.others && n.others.length) out('              also: ' + n.others.map((o: J) => o.id + (o.label ? ' "' + o.label + '"' : '')).join(', '));
  out('keywords      ' + nf(n.keywords) + ' in the Master Keyword List (' + nf(n.outliers) + ' outlier/residue left out) · ' + n.competitors + ' competitors · read ' + day(n.readAt)
    + (n.cached ? ' (kept; --refresh reads again)' : ' (just read)') + (n.stale ? ' · DataDive could not be read: an older copy' : ''));
  (r.warnings || []).forEach((w: string) => out('warning       ' + w));
  if (raw) for (const p of ['/keywords', '/competitors']) await raw_(d, '/v1/niches/' + encodeURIComponent(n.id) + p, out);

  const got = await ddNiche_(d, n.id);                      // kept: no DataDive call
  if (got.ok) {
    out('');
    out('TOP 30 KEYWORDS (value = searches a month × (0.5 + relevancy))');
    out('   #      value   searches  relev.  keyword');
    stRanked_(got.niche.keywords).slice(0, 30).forEach((k, i) =>
      out(pad(String(i + 1), 4) + pad(nf(ddValue_(k)), 11) + pad(nf(k.sv), 11) + pad(k.rel.toFixed(2), 8) + '  ' + k.kw));
  }
  out('');
  out('TODAY');
  out('title         ' + (P.title || '—'));
  out('bullets       ' + P.bullets.length);
  out('search terms  ' + (P.now ? '"' + P.now + '" (' + stBytes_(P.now) + ' / ' + r.kwMax + ' bytes)' : '— (none in the listing cache)'));
  out('');
  out('THE SEARCH TERMS IT WOULD WRITE (' + r.bytes + ' / ' + r.kwMax + ' bytes; spaces and ; , . do not count)');
  out('  ' + (r.kw || '(none: every keyword was left out — see below)'));
  if (r.kept.length) out('kept (ours)   ' + r.kept.join(' ') + '   — our brand / hand-block-print words from today\'s search terms, once each');
  out('used          ' + r.used.length + ' keyword(s):');
  r.used.forEach((u: J) => out('  + ' + u.kw + ' (' + nf(u.sv) + ' a month) → ' + u.words.join(' ')));
  if (r.held.length) {
    out('held back     ' + r.held.length + ' — a claim our own text does not make:');
    r.held.slice(0, 15).forEach((h: J) => out('  ? ' + h.kw + ' (' + nf(h.sv) + '): "' + h.claim + '"'));
  }
  out('left out      ' + r.leftCount + (r.leftCount > 40 ? ' — the first 40:' : ':'));
  r.left.slice(0, 40).forEach((l: J) => out('  - ' + l.kw + ' (' + nf(l.sv) + '): ' + l.why));
  out('');
  out('Nothing was changed on Amazon or in DataDive.');
  return 0;
}
