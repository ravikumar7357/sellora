/* THE OLD AD HISTORY, COPIED ONCE (19 Dec 2026; `sellora copy-once --only adhist`, core/jobs/copy-once.ts part adhist).
 * Amazon hands out only the last ~95 days of Sponsored Products reports (Brands ~59, Display ~64), so last year's ad figures
 * exist only in old Sellora's caches, which kept every day they ever read:
 *   matchAds   { at, v, d: { brand: { day: { sp, sb, sd } } } }               the match timer (Ads console day totals)
 *   adsDay     { brand: { day: { sp, sb, sd, u: { type: 1 } } } }             the live job's daily archive (+ uploaded days, u)
 *   monthAds   { at, d: { brand: { 'yyyy-MM': { sp|sb|sd: rows } } }, files } the "By product" reports people uploaded
 * After the copy the timers add the new days from Amazon on top (match and live keep every day they hold), and new uploads
 * come through the ported lads:put route.
 *
 * THE MERGE — safe to run again (switch day: the uploads made in old Sellora meanwhile):
 *   - the cache here was last written by a Sellora job (match, live, the upload route …): for each brand / day (month) /
 *     ad type, Sellora's own figure WINS; old Sellora's only fills what Sellora does not have;
 *   - written by the cache mirror or by this copy (so it is only an older copy of old Sellora's): old Sellora's current copy
 *     replaces it whole (it holds everything the older copy did, and a month a person took back out stays out);
 *   - not here: old Sellora's copy, as it is.
 * A merged copy is written under the job that owns it (match, live …), so running the copy again still sees it as Sellora's;
 * a replaced or new one under copyOnce. */
/* old Sellora's loose JSON, read as the old JavaScript reads it */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;

export const AD_HISTORY = ['matchAds', 'adsDay', 'monthAds'] as const;
export type AdHistoryName = (typeof AD_HISTORY)[number];
export const AD_TYPES = ['sp', 'sb', 'sd'] as const;

export interface MergeCount { found: number; added: number; there: number; kept: number }
export interface Merged extends MergeCount {
  value: unknown; changed: boolean; span: string[];
  /** Sellora's own copy was merged into: write it under its own job's name, so a second run still knows it is Sellora's. */
  ours: boolean;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** brand → day/month → type cells of a doc (each name has its own shape). */
function cells(name: AdHistoryName, doc: J | null): Map<string, unknown> {
  const out = new Map<string, unknown>();
  if (!doc || typeof doc !== 'object') return out;
  const top: J = name === 'adsDay' ? doc : (doc.d ?? {});
  for (const [b, days] of Object.entries(top)) {
    if (!days || typeof days !== 'object' || Array.isArray(days)) continue;
    if (name === 'adsDay' && !/^(SP|CPC)$/.test(b)) continue;
    for (const [day, v] of Object.entries(days as J)) {
      if (!v || typeof v !== 'object') continue;
      for (const t of Object.keys(v as J)) {
        if (t === 'u') continue;
        const up = name === 'adsDay' ? ((v as J).u ?? {})[t] : undefined;
        out.set(`${b}|${day}|${t}`, up ? { v: (v as J)[t], u: up } : { v: (v as J)[t] });
      }
    }
  }
  return out;
}

function build(name: AdHistoryName, map: Map<string, unknown>, base: J | null): J {
  const keys = [...map.keys()].sort();
  const tree: J = {};
  for (const k of keys) {
    const [b, day, t] = k.split('|') as [string, string, string];
    const c = map.get(k) as { v: unknown; u?: unknown };
    const e = ((tree[b] ??= {})[day] ??= {});
    e[t] = c.v;
    if (c.u) (e.u ??= {})[t] = c.u;
  }
  if (name === 'adsDay') return tree;
  return { ...(base ?? {}), d: tree };
}

/** The oldest and newest day (month) per brand and ad type, for the screen: "SP sp 2024-03-01 .. 2026-12-18". */
export function spanOf(name: AdHistoryName, doc: unknown): string[] {
  const by = new Map<string, [string, string]>();
  for (const k of cells(name, doc as J | null).keys()) {
    const [b, day, t] = k.split('|') as [string, string, string];
    const g = `${b} ${t}`, s = by.get(g);
    by.set(g, s ? [day < s[0] ? day : s[0], day > s[1] ? day : s[1]] : [day, day]);
  }
  return [...by.entries()].sort().map(([g, [a, z]]) => `${name} ${g} ${a} .. ${z}`);
}

/** Old Sellora's copy (`old`) into Sellora's (`here`, last written by `hereJob`). */
export function mergeAdHistory(name: AdHistoryName, old: unknown, here: unknown, hereJob: string | null, oldCopies: readonly string[]): Merged {
  const o = cells(name, old as J | null), h = cells(name, here as J | null);
  const count: MergeCount = { found: o.size, added: 0, there: 0, kept: 0 };
  const ours = here != null && !!hereJob && !oldCopies.includes(hereJob);
  if (!ours) {
    for (const [k, v] of o) { if (h.has(k) && same(h.get(k), v)) count.there++; else count.added++; }
    const changed = !same(old, here);
    return { ...count, value: old, changed, span: spanOf(name, old), ours };
  }
  const out = new Map(h);
  for (const [k, v] of o) {
    if (!h.has(k)) { out.set(k, v); count.added++; } else if (same(h.get(k), v)) count.there++; else count.kept++;
  }
  let value: J = build(name, out, here as J), filesChanged = false;
  if (name === 'monthAds') {
    const files = [...(((here as J).files ?? []) as J[])];
    const seen = new Set(files.map(f => JSON.stringify([f.at, f.brand, f.kind, f.name])));
    for (const f of ((old as J | null)?.files ?? []) as J[]) if (!seen.has(JSON.stringify([f.at, f.brand, f.kind, f.name]))) files.push(f);
    files.sort((a, b) => String(b.at ?? '').localeCompare(String(a.at ?? '')));
    value = { ...value, files: files.slice(0, 60) };
    filesChanged = !same(value.files, (here as J).files ?? []);
  }
  if (!count.added && !filesChanged) value = here as J;           // nothing to add: Sellora's copy stays exactly as it is
  return { ...count, value, changed: count.added > 0 || filesChanged, span: spanOf(name, value), ours };
}
