/* Every module and the routes it has ported. A module adds a route by putting a RouteHandler in its own index.ts `routes`
 * list; its README says which Apps Script routes and functions it will port.
 * JOBS (batch 14, 8 Dec 2026; agreed with Vansh): a module may also give `jobs(services, log)` — its scheduled work, each
 * job ready or LEFT OUT with the setting names it misses, as core's coreJobs. moduleJobs() collects them; the server starts
 * them with the core's jobs, and only when TIMERS = 1 (src/index.ts, core/jobs/scheduler.ts). */
import type { RouteHandler } from '../core/router/registry.ts';
import type { JobDef } from '../core/jobs/scheduler.ts';
import type { Services } from '../core/services.ts';
import * as listing from './listing/index.ts';
import * as sales from './sales/index.ts';
import * as research from './research/index.ts';
import * as ads from './ads/index.ts';
import * as reimbursement from './reimbursement/index.ts';
import * as inventory from './inventory/index.ts';
import * as changelog from './changelog/index.ts';

export type ModuleJob = JobDef | { skipped: string; missing: string[] };
export interface JobLog { info(o: object, msg: string): void; warn(o: object, msg: string): void }

export interface ModuleInfo {
  name: string;
  owner: string;
  routes: RouteHandler[];
  jobs?: (s: Services, log?: JobLog) => ModuleJob[];
}

export const MODULES: ModuleInfo[] = [listing, sales, research, ads, reimbursement, inventory, changelog].map(m => m.MODULE as ModuleInfo);

export function allRoutes(): RouteHandler[] {
  return MODULES.flatMap(m => m.routes);
}

/** Every module's jobs that can run, and the ones left out with the names they miss (as coreJobs). */
export function moduleJobs(s: Services, log?: JobLog): { jobs: JobDef[]; left: { job: string; missing: string[] }[] } {
  const jobs: JobDef[] = [], left: { job: string; missing: string[] }[] = [];
  for (const m of MODULES) {
    for (const j of m.jobs?.(s, log) ?? []) {
      if ('skipped' in j) left.push({ job: j.skipped, missing: j.missing }); else jobs.push(j);
    }
  }
  return { jobs, left };
}
