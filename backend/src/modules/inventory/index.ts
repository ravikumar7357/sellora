/* The inventory module (owner: Vishesh). Ported routes are listed below; the pages keep calling Apps Script
 * (frontend/config/backend.js is not switched): these routes are SHADOW, built here and compared with tools/parity.ts.
 *
 * Batch 4 (8 Dec 2026): FBA inventory age, InventoryAge.gs ageCreate_ / agePoll_. Reads only: asking Amazon to build a
 * report changes nothing there (core/amazon/writes.ts SP_REPORT_TYPES_READ).
 * Code.gs: `if (p.age === 'create') { setBrand_(p.brand); return json_(ageCreate_()); }` and the same for 'poll' (p.id).
 * 24 Dec 2026: people who ask for the same brand within 30 minutes share one report (share.ts). */
import type { RouteContext, RouteHandler } from '../../core/router/registry.ts';
import { inventoryDeps, setBrand_, type InventoryDeps } from './age.ts';
import { ageCreateShared, agePollShared } from './share.ts';
import { stockGet } from './stock.ts';

const route = (key: string, replaces: string, run: (d: InventoryDeps, ctx: RouteContext) => Promise<unknown>): RouteHandler => ({
  key, module: 'inventory', replaces,
  handle: ctx => run(inventoryDeps(ctx.services, ctx.log), ctx),
});

export const routes: RouteHandler[] = [
  route('age:create', 'ageCreate_ (InventoryAge.gs)', (d, c) => ageCreateShared(d, c.services.scriptCache, setBrand_(c.query.brand))),
  route('age:poll', 'agePoll_ (InventoryAge.gs)', (d, c) => agePollShared(d, c.services.scriptCache, setBrand_(c.query.brand), c.query.id)),
  /* 16 Dec 2026, a NEW route (no Apps Script one): new Sellora's own stored stock for the Forecast and Inventory Guard, read
   * only (stock.ts). Asked as ?route=stock:get&brand=SP; with &more=1 also what the set knows of each SKU (2 Jan 2027, for Inventory Age). */
  { key: 'stock:get', module: 'inventory', replaces: 'NEW — no Apps Script function', handle: ctx => stockGet(ctx.services.erpStock, ctx.query.brand, ctx.query.more) },
];

export const MODULE = { name: 'inventory', owner: 'Vishesh', routes };
