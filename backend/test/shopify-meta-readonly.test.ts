/* SHOPIFY AND META ARE READ-ONLY FOR SELLORA'S NEW BACKEND (batch 5). The tokens could also change things (Shopify's Admin
 * token can fulfil orders), so these tests FAIL if:
 *   - any request a route sends to Shopify or Meta is anything but a GET (every route that reaches them, every branch:
 *     pages, 429s, errors, both brands);
 *   - the Shopify connection (core/shopify/shopify.ts) or the Meta connection (core/meta/graph.ts) grows a way to send
 *     anything else (a method other than GET, a payload, a second way out);
 *   - any other file talks to Shopify or Meta itself.
 * NO SHOPIFY (19 Dec 2026, Vansh — a deliberate change): live:yoy no longer asks a Shopify store at all. Only daily:recent
 * still can (its Shopify part is pinned by a test in Vishesh's open PR #37; to be removed after it), and only when
 * SHOPIFY_STORE and SHOPIFY_TOKEN are both set.
 * Stand-ins only (test/sales-standin.ts records every request). */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as shopifyModule from '../src/core/shopify/shopify.ts';
import * as metaModule from '../src/core/meta/graph.ts';
import { META_ENV, SHOP_ENV, order, ordersOf, salesServer, type OutReq, type ShopReq } from './sales-standin.ts';
import type { Req } from './listing-standin.ts';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : []; });
const rel = (p: string) => relative(SRC, p).split(sep).join('/');
/** The file's code with its comments out (a "//" right after ":" is an address, not a comment). */
const code = (p: string) => readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const metrics = (r: Req) => (r.path.startsWith('/sales/v1/orderMetrics?') ? { json: { payload: [] } } : undefined);

test('every request the routes send to Shopify and Meta is a GET — live:yoy (both brands, finished days: Meta only, never Shopify) and daily:recent (pages, 429, errors)', async t => {
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-08T20:00:00Z') }); t.after(() => mock.timers.reset());
  let n = 0;
  const shopify = (r: ShopReq) => {
    n++;
    if (n % 5 === 2) return { status: 429, text: 'slow' };
    if (n % 7 === 3) return { status: 500, text: 'oops' };
    return { json: { orders: [{ id: n, created_at: '2026-12-08T01:00:00-08:00', line_items: [{ quantity: 1, price: '1' }] }] },
      ...(new URL(r.url).searchParams.get('page_info') ? {} : { link: `<https://${r.store}/admin/api/2024-10/orders.json?page_info=N${n}>; rel="next"` }) };
  };
  const meta = (r: OutReq) => (r.url.includes('act_111') ? { json: { data: [] } } : { status: 400, json: { error: { message: 'no' } } });
  const s = await salesServer({ amazon: metrics, env: { ...SHOP_ENV, ...META_ENV }, shopify, meta, orders: await ordersOf([order('SP', '2026-12-08', 'a', 'A', 1, 1)]) });
  const isShop = (r: OutReq) => r.url.includes('.myshopify.com');
  for (const q of ['live=yoy&brand=SP&day=2026-12-08&ly=2025-12-09', 'live=yoy&brand=CPC&day=2026-12-08&ly=2025-12-09',
    'live=yoy&brand=SP&day=2026-12-07&ly=2025-12-08', 'live=yoy&brand=CPC&day=2026-11-01&ly=2025-11-02']) {
    assert.equal((await s.get(q)).ok, true, q);
  }
  same(s.outside.filter(isShop).length, 0);                                  // no Shopify: live:yoy never asks a store
  for (const q of ['daily=recent&days=40', 'daily=recent']) assert.equal((await s.get(q)).ok, true, q);
  const shop = s.outside.filter(isShop), fb = s.outside.filter(r => r.url.startsWith('https://graph.facebook.com/'));
  assert.ok(shop.length > 3 && fb.length >= 2, 'daily:recent did reach Shopify (' + shop.length + ') and live:yoy Meta (' + fb.length + ')');
  assert.equal(shop.length + fb.length, s.outside.length);
  for (const r of shop) {
    assert.equal(r.method, 'GET', r.url);
    assert.match(r.url, /^https:\/\/(ridhi-test|cpc-test)\.myshopify\.com\/admin\/api\/2024-10\/orders\.json\?/);
    assert.ok(!('content-type' in r.headers) || r.headers['content-type'] !== 'application/x-www-form-urlencoded');
  }
  for (const r of fb) {
    assert.equal(r.method, 'GET', r.url);
    assert.match(r.url, /^https:\/\/graph\.facebook\.com\/v23\.0\/act_(111|222)\/insights\?/);
    assert.ok(!r.url.includes('meta-tok'), 'the Meta token never goes in an address');
  }
  await s.app.close();
});

test('the Shopify connection has no way to write: no shopifyWrite_, every request built as a GET, no payload, one fetch', () => {
  assert.deepEqual(Object.keys(shopifyModule).sort(), ['SHOP_API_VERSION', 'hasShopSetting', 'shopDayOf_', 'shopInWindow_', 'shopPrefix', 'shopWindow_',
    'shopifyDaily_', 'shopifyGet_', 'shopifyNextPageInfo_', 'shopifyStore_', 'shopifyToken_']);
  const c = code(join(SRC, 'core', 'shopify', 'shopify.ts'));
  for (const bad of [/shopifyWrite_|shopifyPost|shopifyPut/, /payload\s*:/, /\b(POST|PUT|PATCH|DELETE)\b/i, /\bfetch\s*\(/]) assert.ok(!bad.test(c), 'shopify.ts must not contain ' + bad);
  const methods = [...c.matchAll(/method\s*:\s*([^,;}\n]+)/g)].map(m => m[1]!.trim());
  same(methods, ["'get'"]);
  assert.equal([...c.matchAll(/urlFetch\(/g)].length, 1, 'one way out');
});

test('the Meta connection has no way to write: ONE function, a GET of graph.facebook.com only, no payload; another host is refused', async () => {
  assert.deepEqual(Object.keys(metaModule).sort(), ['META_GRAPH', 'metaGet']);
  const c = code(join(SRC, 'core', 'meta', 'graph.ts'));
  for (const bad of [/payload\s*:/, /\b(POST|PUT|PATCH|DELETE)\b/i, /\bfetch\s*\(/]) assert.ok(!bad.test(c), 'graph.ts must not contain ' + bad);
  same([...c.matchAll(/method\s*:\s*([^,;}\n]+)/g)].map(m => m[1]!.trim()), ["'get'"]);
  const seen: string[] = [];
  const f = async (url: string, init: RequestInit) => { seen.push(init.method + ' ' + url); return new Response('{}', { status: 200 }); };
  await metaModule.metaGet(f, 'https://graph.facebook.com/v23.0/act_1/insights?x=1', 'tok');
  await assert.rejects(metaModule.metaGet(f, 'https://evil.example/graph.facebook.com/', 'tok'), /only https:\/\/graph\.facebook\.com\/ is asked/);
  same(seen, ['GET https://graph.facebook.com/v23.0/act_1/insights?x=1']);
});

test('only the two connections talk to Shopify and Meta: no other file builds a Shopify or Meta address or sends their tokens', () => {
  const shop = files(SRC).filter(f => /myshopify\.com\/admin|X-Shopify-Access-Token/.test(code(f))).map(rel);
  same(shop, ['core/shopify/shopify.ts']);
  const meta = files(SRC).filter(f => /graph\.facebook\.com/.test(code(f))).map(rel);
  same(meta, ['core/meta/graph.ts']);
  // the sales routes send nothing themselves: Amazon through core/amazon, Shopify / Meta through the two connections
  for (const f of files(join(SRC, 'modules', 'sales'))) assert.ok(!/\burlFetch\s*\(|\bfetch\s*\(/.test(code(f)), rel(f) + ' must not fetch by itself');
});

const same = (a: unknown, b: unknown) => assert.equal(JSON.stringify(a), JSON.stringify(b));
