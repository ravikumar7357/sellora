/* The core routes through the real door (app.inject, no port): ?cache=, ?ping=1, ?cacheState=1 — answering exactly as
 * Code.gs. The database is a memory store and Amazon is a fake fetch. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { buildServer } from '../src/server.ts';
import { createServices } from '../src/core/services.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { LWA_URL, SP_HOSTS } from '../src/core/amazon/types.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';

const nobody = async (): Promise<Writer> => ({ why: 'no token sent' });
const config = (extra: Record<string, string> = {}) => loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'read-key', ...extra });

async function server(extra: Record<string, string> = {}, lwa = { status: 200, body: '{"access_token":"t"}' }) {
  const cacheDocs = new MemoryCacheDocStore();
  const props = new MemoryPropertyStore();
  const amazon: string[] = [];
  const fetch = async (url: string) => { amazon.push(url); return new Response(url === LWA_URL ? lwa.body : '{}', { status: url === LWA_URL ? lwa.status : 200 }); };
  const cfg = config(extra);
  const services = createServices(cfg, { fetch, overrides: { cacheDocs, props } });
  const app = await buildServer(cfg, { writerOf: nobody, services });
  const get = async (q: string) => app.inject({ method: 'GET', url: '/exec?key=read-key&' + q });
  return { app, get, cacheDocs, props, amazon };
}

test('?cache=<name>: read from the store Code.gs reads it from; the same JSON text; "nothing cached" otherwise', async () => {
  const { app, get, cacheDocs } = await server();
  await cacheDocs.write('main', 'daily', { z: [1], a: { y: 2, b: 3 } });
  await cacheDocs.write('main', 'adEntities', { wrong: 'store' });
  await cacheDocs.write('ads', 'stRecent', [1]);
  await cacheDocs.write('lm', 'lmMeta', { parts: {} });

  const d = await get('cache=daily');
  assert.equal(d.statusCode, 200);
  assert.equal(d.payload, '{"ok":true,"name":"daily","data":{"z":[1],"a":{"y":2,"b":3}}}', 'key order as written');
  assert.deepEqual((await get('cache=stRecent')).json(), { ok: true, name: 'stRecent', data: [1] });
  assert.deepEqual((await get('cache=lmMeta')).json(), { ok: true, name: 'lmMeta', data: { parts: {} } });
  assert.deepEqual((await get('cache=adEntities')).json(), { ok: false, error: 'nothing cached for "adEntities" yet' }, 'an Ads name is read from the Ads cache only');
  assert.deepEqual((await get('cache=nope')).json(), { ok: false, error: 'nothing cached for "nope" yet' });
  await app.close();
});

test('?cacheState=1: NIGHTLY_STATE as an object, {} when not set or not JSON', async () => {
  const { app, get, props } = await server();
  assert.deepEqual((await get('cacheState=1')).json(), { ok: true, state: {} });
  await props.setProperty('NIGHTLY_STATE', '{"phase":"ads","i":4}');
  assert.deepEqual((await get('cacheState=1')).json(), { ok: true, state: { phase: 'ads', i: 4 } });
  await props.setProperty('NIGHTLY_STATE', '{broken');
  assert.deepEqual((await get('cacheState=1')).json(), { ok: true, state: {} });
  await app.close();
});

test('?ping=1: Amazon login for SP (a fake), then marketplace and host; a login failure is {ok:false}', async () => {
  const creds = { SP_CLIENT_ID: 'i', SP_CLIENT_SECRET: 's', SP_REFRESH_TOKEN: 'r' };
  const a = await server(creds);
  assert.deepEqual((await a.get('ping=1')).json(), { ok: true, pong: true, marketplace: 'ATVPDKIKX0DER', host: SP_HOSTS.na });
  assert.deepEqual(a.amazon, [LWA_URL], 'only the login, nothing else');
  await a.app.close();

  const b = await server(creds, { status: 401, body: '{"error":"invalid_client"}' });
  const r = await b.get('ping=1');
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.json(), { ok: false, error: 'LWA token failed: {"error":"invalid_client"}' });
  await b.app.close();
});
