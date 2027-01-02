/* WHICH BACKEND ANSWERS EACH ROUTE (frontend/config/backend.js).
 *
 * The page asks one backend address today: the Apps Script web app named in Firestore config/api ({ url, key }). That does
 * not change. This file only says, route by route, whether a request goes there ("apps-script", the default for EVERY
 * route) or to the new Sellora backend ("new"). The build puts this file and runtime/backend-switch.js into the page.
 *
 * A route is named the way the backend names it (backend/src/core/router/route-key.ts):
 *   GET  ?lh=poll&brand=CPC      → "lh:poll"          GET  ?children=B0…        → "children"
 *   GET  ?cache=daily            → "cache=daily"      GET  ?asin=…  (default)   → "asin"
 *   POST { lfix: 'patch', … }    → "POST lfix:patch"  (a bare "lfix:patch" means GET and POST alike)
 *
 * TO MOVE A ROUTE (Step 3 of docs/migration-plan.md — only after tools/parity.ts says "Same answer"):
 *   1. set newBackendUrl to the new backend's address, e.g. "https://sellora-api.example.com/exec"
 *   2. add the route under routes, e.g.  "lh:poll": "new"
 *   3. node scripts/assemble.js, test, deploy. To go back, delete the line: Apps Script answers again at once.
 * The new backend checks the same key as Apps Script, so nothing else changes in the page. */
window.SELLORA_BACKEND = {
  /* The new backend's address (Stage 1 of the plan, 12 Dec 2026: the droplet, behind the ERP's front door at /sellora/backend/).
   * Same site as the page, so no CORS. Setting it moves NOTHING: only the routes listed below go there.
   * Empty = a route set to "new" still goes to Apps Script. */
  newBackendUrl: 'https://erp.ridhiblockprint.info/sellora/backend/exec',

  /* 14 Dec 2026: 'new' for manual testing on the test server */
  default: 'new',

  /* Route by route: "apps-script" or "new". To undo one, delete its line: Apps Script answers it again on the next load. */
  routes: {
    /* G1 research (12 Dec 2026): parity batch-3 "Same answer" on both brands. Amazon live reads, no Supabase data needed.
     * NOT children yet: its 30-day sales (qty30, amt30) come from the orders copy, empty until ERP_SYNC_URL + token are set. */
    'asin': 'new',
    'research': 'new',
    'dd': 'new',
    /* G6a listing reads (12 Dec 2026): parity batch-7a "Same answer" on both brands (CPC once CPC_SELLER_ID was set).
     * limg:get: Amazon may list a SKU's statuses in either order (BUYABLE,DISCOVERABLE) — the same .join(',') as Apps Script.
     * NOT yet: limg:page (Amazon gives a new page code each ask, so parity cannot compare it), lfix:history, limg:history,
     * lfeed:* (the change logs are copied on switch day; lfeed:* is not in the live Apps Script yet). */
    'limg:get': 'new',
    'lfix:get': 'new',
    'lfix:schema': 'new',
    'lfix:content': 'new',
    'lfix:cat': 'new',
    'lfix:comp': 'new',
    /* G6b Listing Health / A+ / BSR reads (12 Dec 2026): parity batch-7b "Same answer" on both brands. Live Amazon reads.
     * NOT yet: lh:create + lh:poll (the report pair: they move together, after lh:poll matches), notify:approval (sends
     * mail: waits for MAIL_OUT=1, Stage 6). */
    'lh:content': 'new',
    'lh:aplusasin': 'new',
    'lh:aplusdoc': 'new',
    'lh:bsr': 'new',
    /* G5 ads + traffic reads (12 Dec 2026): parity batch-6 "Same answer" (ads profile ids left empty, as old Sellora: the
     * US profile is picked by itself). traffic:fetch answers 5 values per ASIN where the LIVE Apps Script (ridhi-apps main)
     * gives 4: the 5th (buy-box page views) is in WeeklyPpc.gs on devA, which this page is copied from — the new answer is
     * the one this page expects. NOT yet: ads:ppcCreate (Amazon refuses a 2nd identical ask, so parity cannot compare it),
     * daily:sales / weekly:sales (they read the orders copy), imgs / parents. */
    'ads:profiles': 'new',
    'ads:ppcRange': 'new',
    'ads:ppcStatus': 'new',
    'ads:ppcFetch': 'new',
    'traffic:create': 'new',
    'traffic:status': 'new',
    'traffic:fetch': 'new',
    /* Live vs Last Year's figures (2 Jan 2027). Made for new Sellora, so Apps Script has no such route: named here, the page
     * asks this backend for them whatever the default above says. */
    'live:page': 'new',
  },
};
