/* The reimbursement module (owner: Vishesh). No routes: its screens read three caches through the core's ?cache= route
 * (reimbPaid, reimbLedger, reimbInbound). Batch 14 (8 Dec 2026) adds the JOBS that build them (jobs.ts) — NEW code,
 * nothing builds them in Apps Script today. See README.md. */
import type { RouteHandler } from '../../core/router/registry.ts';
import { reimbJobs } from './jobs.ts';

export const routes: RouteHandler[] = [];

export const MODULE = { name: 'reimbursement', owner: 'Vishesh', routes, jobs: reimbJobs };
