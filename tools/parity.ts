/* PARITY: ask Apps Script and the new backend the SAME question; print "Same answer." or the differences.
 *
 *   node tools/parity.ts lh:poll brand=CPC id=12345
 *   node tools/parity.ts cache=daily
 *   node tools/parity.ts children=B0XXXXXXXX
 *   node tools/parity.ts weekly:keys weeks=8 --record     also saves Apps Script's answer as a golden file:
 *                                                          backend/test/golden/<route>.json
 *   node tools/parity.ts lh:poll --record --only-apps-script   record without asking the new backend (before it is built)
 *
 * The route is named as backend/src/core/router/route-key.ts names it: "x:v" → ?x=v, "x" → ?x=1, "x=v" → ?x=v.
 * Extra name=value words are added to the question.
 *
 * Settings, from the shell or .env (never written in a file in git):
 *   APPS_SCRIPT_URL   the Pricing-API web app (…/exec)
 *   PARITY_NEW_URL    the new backend (default http://localhost:3000/exec)
 *   API_KEY           the shared read key (the same on both)
 *
 * GET only. Anything that CHANGES something (POST: listing patches, sends, mail, MCF) is never sent from here — it is
 * checked with test data instead. Exit 0 = same answer, 1 = differences, 2 = not set up. */
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { diffJson, describe } from '../backend/src/core/lib/diff.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const GOLDEN = join(HERE, '..', 'backend', 'test', 'golden');

/** Fields that change on every call, per route. Add to this as routes move. */
const IGNORE: Record<string, string[]> = {
  'cache=*': ['at', 'updatedAt', 'built', 'stamp'],
};

/* .env, if there is one — read for the three names above only, never printed. */
function envFile(): Record<string, string> {
  const f = join(HERE, '..', '.env');
  if (!existsSync(f)) return {};
  const out: Record<string, string> = {};
  for (const ln of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = /^(APPS_SCRIPT_URL|PARITY_NEW_URL|API_KEY)=(.*)$/.exec(ln.trim());
    if (m && m[2]) out[m[1]!] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

export function questionFor(route: string, extra: string[]): URLSearchParams {
  const q = new URLSearchParams();
  const eq = route.indexOf('='), colon = route.indexOf(':');
  if (eq > 0 && (colon < 0 || eq < colon)) q.set(route.slice(0, eq), route.slice(eq + 1));
  else if (colon > 0) q.set(route.slice(0, colon), route.slice(colon + 1));
  else q.set(route, '1');
  for (const kv of extra) { const i = kv.indexOf('='); if (i > 0) q.set(kv.slice(0, i), kv.slice(i + 1)); }
  return q;
}

async function ask(base: string, q: URLSearchParams, key: string): Promise<{ ms: number; status: number; body: unknown }> {
  const u = new URL(base);
  q.forEach((v, k) => u.searchParams.set(k, v));
  u.searchParams.set('key', key);
  const t0 = Date.now();
  const r = await fetch(u, { redirect: 'follow' });
  const text = await r.text();
  let body: unknown;
  try { body = JSON.parse(text); } catch { body = { notJson: text.slice(0, 200) }; }
  return { ms: Date.now() - t0, status: r.status, body };
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const route = args.find(a => !a.startsWith('--') && (args.indexOf(a) === 0 || !a.includes('=')));
  if (!route) { console.log('Which route? e.g. node tools/parity.ts lh:poll brand=CPC id=123'); return 2; }
  if (route.startsWith('POST')) { console.log('POST routes change things — parity never sends them.'); return 2; }
  const extra = args.filter(a => a !== route && a.includes('=') && !a.startsWith('--'));
  const record = args.includes('--record'), onlyOld = args.includes('--only-apps-script');
  const env = { ...envFile(), ...process.env } as Record<string, string | undefined>;
  const oldUrl = env.APPS_SCRIPT_URL, newUrl = env.PARITY_NEW_URL || 'http://localhost:3000/exec', key = env.API_KEY;
  if (!oldUrl || !key) { console.log('Set APPS_SCRIPT_URL and API_KEY (shell or .env) first.'); return 2; }

  const q = questionFor(route, extra);
  const a = await ask(oldUrl, q, key);
  console.log(`Route ${route}   Apps Script ${a.ms} ms`);
  if (record) {
    mkdirSync(GOLDEN, { recursive: true });
    const file = join(GOLDEN, route.replace(/[^A-Za-z0-9_-]+/g, '_') + '.json');
    writeFileSync(file, JSON.stringify({ route, question: Object.fromEntries(q), answer: a.body }, null, 2) + '\n');
    console.log('Apps Script\'s answer saved: ' + file + '   (check it holds nothing private before committing it)');
  }
  if (onlyOld) return 0;
  const b = await ask(newUrl, q, key);
  console.log(`              new backend ${b.ms} ms (HTTP ${b.status})`);
  if (b.status === 501) { console.log('The new backend has not ported this route yet (501).'); return 1; }
  const ignore = IGNORE[route] ?? (route.startsWith('cache=') ? IGNORE['cache=*']! : []);
  const diffs = diffJson(a.body, b.body, { ignore, tolerance: 0.005 });
  console.log(diffs.length ? `${diffs.length} difference(s):\n${describe(diffs)}` : 'Same answer.');
  return diffs.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then(code => process.exit(code), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
}
