/* WATCHING OLD SELLORA WHILE BOTH READ AMAZON (19 Dec 2026, core/jobs/fill.ts) — `sellora fill old`, READ ONLY.
 * Until switch day both backends use the SAME Amazon keys, so they share Amazon's limits. Old Sellora is the one the team
 * uses: if it starts failing, new Sellora pauses (sellora fill pause). This asks Apps Script only through the routes the
 * page already uses (GET ?cacheState, ?cache=<name>) and prints, per timer, when its cache was last written and any error
 * it kept. A line marked AMAZON LIMIT = an error that says Amazon refused for too many calls (429, quota, throttl…). */
import { askAppsScript, type AppsScriptAsk } from './side-run.ts';

type J = Record<string, unknown>;

/** The caches old Sellora's timers write, and which timer (docs/port-map.md table 2). */
export const OLD_WATCH: readonly (readonly [string, string])[] = [
  ['v2', 'v2_adsAsin'], ['match', 'matchBiz'], ['match', 'matchAds'], ['ent', 'adEntities'], ['dec', 'stSettled'],
  ['live', 'recent'], ['live', 'monthAsin'], ['live', 'amzPage'], ['lm', 'lmMeta'], ['apm', 'lmAplus_Mods_SP'], ['kws', 'kwScout'],
];

export const LIMIT_RE = /429|quota|throttl|too many requests|rate.?limit/i;

const cut = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').slice(0, 160);
const flag = (text: string) => (LIMIT_RE.test(text) ? '   <<< AMAZON LIMIT' : '');

export async function watchOld(ask: AppsScriptAsk, out: (line: string) => void): Promise<number> {
  let failed = 0;
  try {
    const a = await askAppsScript(ask, { cacheState: '1' });
    const st = (a.state ?? {}) as J;
    const err = st.lastError ? ` · lastError [${cut(st.lastErrorAt) || '?'}] ${cut(st.lastError)}` : ' · no lastError';
    out(`nightly   day ${cut(st.day) || '—'} · phase ${cut(st.phase) || 'idle'}${st.finishedAt ? ' · finished ' + cut(st.finishedAt) : ''}${err}${flag(String(st.lastError ?? ''))}`);
  } catch (e) { failed++; out('nightly   could not ask Apps Script: ' + cut(e instanceof Error ? e.message : e)); }
  for (const [timer, name] of OLD_WATCH) {
    try {
      const a = await askAppsScript(ask, { cache: name });
      if (!a.ok) { out(`${timer.padEnd(9)} ${name.padEnd(16)} ${cut(a.error) || 'nothing cached'}`); continue; }
      const d = (a.data ?? {}) as J;
      const err = [d.err, d.error, d.lastError].map(cut).filter(Boolean).join(' · ');
      const missing = Array.isArray(d.missing) && d.missing.length ? ` · ${d.missing.length} window(s) Amazon did not deliver` : '';
      out(`${timer.padEnd(9)} ${name.padEnd(16)} written ${cut(d.at) || '?'}${missing}${err ? ' · error: ' + err : ''}${flag(err)}`);
    } catch (e) { failed++; out(`${timer.padEnd(9)} ${name.padEnd(16)} could not ask Apps Script: ${cut(e instanceof Error ? e.message : e)}`); }
  }
  return failed === OLD_WATCH.length + 1 ? 1 : 0;
}
