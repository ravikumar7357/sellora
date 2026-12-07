/* The reimbursement module (owner: Vishesh). The Apps Script routes it will port are listed in README.md. Step 1: none ported yet —
 * every one of them answers 501 "not ported yet" from this backend, and Apps Script keeps answering the pages. */
import type { RouteHandler } from '../../core/router/registry.ts';

export const routes: RouteHandler[] = [];

export const MODULE = { name: 'reimbursement', owner: 'Vishesh', routes };
