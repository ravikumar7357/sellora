/* Every module and the routes it has ported. Step 1: none. A module adds a route by putting a RouteHandler in its own
 * index.ts `routes` list; its README says which Apps Script routes and functions it will port. */
import type { RouteHandler } from '../core/router/registry.ts';
import * as listing from './listing/index.ts';
import * as sales from './sales/index.ts';
import * as research from './research/index.ts';
import * as ads from './ads/index.ts';
import * as reimbursement from './reimbursement/index.ts';
import * as inventory from './inventory/index.ts';

export interface ModuleInfo { name: string; owner: string; routes: RouteHandler[] }

export const MODULES: ModuleInfo[] = [listing, sales, research, ads, reimbursement, inventory].map(m => m.MODULE);

export function allRoutes(): RouteHandler[] {
  return MODULES.flatMap(m => m.routes);
}
