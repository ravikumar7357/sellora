# Live updates — the page stays fresh with no refresh button

**Status (7 Dec 2026):** the backend part is built and tested. **The page does not use it yet**: it changes after the
freeze. Before it works on a server, run migration 0003 (below).

## The idea in one paragraph

The backend tells each open page **"this changed"**, and only that: never the data itself. The page then reloads just
the screen that shows that thing, with the same request it already makes. Nothing is sent when nothing changes, so a
page left open all day costs almost nothing. A page that was asleep or offline asks "what changed since I last
looked?" when it wakes up. When a new version of Sellora is deployed, the page reloads itself, but only while nobody is
typing or clicking.

## What the backend has

| Address | What it does |
|---|---|
| `GET /events?key=…&idToken=…` | The live connection: one per open page. It stays open and sends a line whenever something changes. |
| `GET /changes?key=…&idToken=…&since=…` | Catch-up: the topics that changed since a time. |
| `GET /version` | Which version is running (git commit and build time). It needs no key, because nothing in it is private. |

All three answer only "this changed" or the version. Data still comes from the normal routes (`?cache=daily`, …).

### `/events`: the live connection

What a page receives:

```
retry: 3000

id: 2026-12-07T10:00:02.000Z
data: {"topic":"cache:daily","brand":null,"at":"2026-12-07T10:00:02.000Z"}

event: heartbeat
data: {"at":"2026-12-07T10:00:25.000Z"}
```

- **A change** (`data:` with no `event:` line) is `{topic, brand, at}`. `brand` is `"SP"` or `"CPC"` when the change
  belongs to one brand, and `null` when it doesn't (it may matter to both).
- **`heartbeat`**, every 25 seconds, keeps proxies from closing a quiet connection. If none has arrived for about a
  minute, the page knows the connection is dead.
- **`reset`** means the page was away longer than changes are kept (7 days), or missed too many. The page should
  reload everything.
- **Reconnecting is automatic.** If the connection drops, the browser reconnects after 3 seconds and sends the `id` of
  the last change it saw. The backend first sends everything since then, then carries on live. Nothing is lost. A
  change may occasionally arrive twice, which is harmless: the screen just reloads twice.

### `/changes`: catch-up

`since` is an ISO time or milliseconds since 1970. The answer:

```json
{ "ok": true, "since": "2026-12-07T10:00:01.000Z", "now": "2026-12-07T10:00:04.000Z", "complete": true,
  "changes": [ { "topic": "cache:daily", "brand": null, "at": "2026-12-07T10:00:02.000Z" } ] }
```

- There is one line per topic and brand: the latest change, oldest first.
- `complete: false` means it was too long ago (more than 7 days), or there were too many changes. Reload everything.
- Next time, ask with `since` = this answer's `now`.

### `/version`

```json
{ "ok": true, "version": "0.3.0-live", "commit": "60801ef…", "builtAt": "2026-12-07T09:00:00Z", "startedAt": "…" }
```

## Topics: what each signal is called

| Topic | Sent when | Brand |
|---|---|---|
| `cache:<name>` | any cache document is written (`cache_doc`, e.g. `cache:daily`, `cache:lmListings_SP_4_0`) | taken from the name (`_SP_`, `_CPC`), else `null` |
| `table:<name>` | another table is written: `table:job_cursor` (stored values such as NIGHTLY_STATE, which `?cacheState` reads), `table:listing_changes` (listing change history), `table:live_snapshot` (the live page's snapshot and months rows: the live job, batch 11b), and any table a later job writes (`orders`, `catalog`, `erp_stock` …) | the rows' brand, else `null` |
| `job:<name>` | a job run is finished: ok, failed, kept the old copy, or skipped (`job:cacheMirror`, later `job:nightly` …) | `null` |

**Brand rule for the page:** a screen showing brand X reloads on a change for X **or** for `null`.

## Which screens get which topics

| Screen (file in `src/app`) | Reload on |
|---|---|
| Sales dashboard (`sales/sales-dashboard.js`) | `cache:daily` |
| Sales alerts (`sales/sales-alerts.js`) | `cache:daily`, `cache:adsAsinDay` |
| Sales check (`sales/sales-check.js`) | `cache:daily`, `cache:ads`, `cache:adsAsin` |
| Sales insight (`sales/sales-insight.js`) | `cache:dailyAsin` |
| Returns (`sales/returns.js`) | `cache:returns` |
| Brand analytics (`sales/brand-analytics.js`) | `cache:srchTerm` |
| Account trends (`ads/account-trends.js`) | `cache:ads`, `cache:matchAds`, `cache:matchBiz` |
| Ads charts (`ads/ads-charts.js`) | `cache:adGroup`, `cache:sessions` |
| Daypart (`ads/daypart.js`) | `cache:adEntities` |
| Placement (`ads/placement.js`) | `cache:placement` |
| Budgets, and the Overview's Out of budget card (`ads/budgets.js`) | `cache:adEntities`, `cache:adBudgets`, `cache:tgtRecent` (until the nightly save is there); on the page also `cache:ads`, `cache:matchAds` |
| Today, and the Campaign builder while its figures load (`ads/night-list.js`) | `cache:adTodayList`, `cache:adReadyWords` (made every night; asked once a visit, not redrawn live) |
| PPC History's results of changes (`ads/results.js`) | `cache:adCampDays` |
| A whole campaign in the bulk file: its portfolio and end date (`ads/search-terms.js`, read with its other figures) | `cache:adPortfolios`, or `cache:side_adPortfolios` after a run by hand |
| The Parents tab of Campaigns (`ads/campaigns-parents.js`), its 7, 14 and 60 days once they were read | `cache:agD7`, `cache:agD14`, `cache:agD60` |
| Amazon's Ad IDs for the bulk file, on Today and Inventory Guard (`ads/ad-ids.js`) | `cache:adIds` (read once a visit, not redrawn live) |
| PPC History's changes made at Amazon (`ads/amz-changes.js`) | `cache:adChanges` |
| PPC vs organic (`ads/ppc-organic.js`) | `cache:adsAsin`, `cache:adsAsinDay`, `cache:dailyAsin`, `cache:sessions`, `cache:weekly` |
| Search terms, Placement decide, PPC new (`ads/search-terms.js`, `ads/placement-decide.js`, `ads/ppc-new.js`) | `cache:stSettled`, `cache:stRecent`, `cache:tgtSettled`, `cache:tgtRecent`, `cache:plcSettled`, `cache:plcRecent`; and once their windows are read, `cache:stD14`, `cache:stD60`, `cache:tgtD14`, `cache:tgtD60`, `cache:plcD14`, `cache:plcD60`, and (last week, this month) `cache:stLastWeek`, `cache:tgtLastWeek`, `cache:plcLastWeek`, `cache:stMonth`, `cache:tgtMonth`, `cache:plcMonth` |
| Keyword win (`listing/kw-win.js`) | `cache:kwScout` |
| Listing match (`listing/listing-match.js`) | `cache:lmMeta`, then that brand's `cache:lmListings_*`, `cache:lmCatalog_*`, `cache:lmAplus_<b>`, `cache:lmAplus_Mods_<b>` |
| Reimbursement (`reimb/reimb-core.js`, `reimb/reimb-data.js`) | `cache:reimbPaid`, `cache:reimbLedger`, `cache:reimbInbound` (nothing writes these yet) |
| Listing history lists (Fix, Images, Feed log) | `table:listing_changes` |
| "Last updated" / job status badges | `job:<name>`, `table:job_cursor` |

Listing Health, Fix, Images, A+ and BSR ask Amazon directly when they open. They have no cache to watch: they are as
fresh as the moment they were opened.

## How the page will use it (after the freeze)

1. **Listen.** One `EventSource` per page, not per screen:

   ```js
   const es = new EventSource(`${BACKEND}/events?key=${KEY}&idToken=${await user.getIdToken()}`);
   es.onmessage = e => { const c = JSON.parse(e.data); reloadScreensFor(c.topic, c.brand); };
   es.addEventListener('reset', () => reloadAllScreens());
   es.onerror = () => { if (es.readyState === EventSource.CLOSED) reopenWithFreshToken(); };
   ```

   The browser reconnects by itself after a network drop. It stops only when the backend refuses, for example because
   the sign-in token expired (Firebase tokens last 1 hour). The page then gets a fresh token and opens a new
   `EventSource`.
2. **Reload only the screen whose topic changed**, and only if it is on screen. A hidden screen remembers that it is
   out of date and reloads when it is shown. Several changes within a second or two should cause one reload, not
   several.
3. **Catch up after sleep.** When the tab becomes visible again or the computer wakes (`visibilitychange`, `online`),
   ask `/changes?since=<last time seen>` and reload what it lists. If `complete` is false, reload everything.
4. **Auto-reload on a new version.** Check `/version` when the tab becomes visible, and every few minutes. If `commit`
   differs from the one the page loaded with, reload the whole page, but only when the person is idle: no key or
   click for 2 minutes and no unsaved form.
5. **Nothing to do for fast answers.** Cache reads now carry an ETag. The browser's own cache asks "has it changed?"
   and gets a 304 with no body when it hasn't. Answers are compressed when the browser accepts it.

## Fast answers (built now, for every page)

- **Compression:** JSON answers of 1 KB or more are sent with brotli (or gzip). The compressed bytes of an unchanged
  cache answer are kept in memory, so they are made once, not once per page.
- **ETag + 304** on `?cache=`, `?cacheState`, and any later route that answers from `cache_doc`. The 7a/7b listing
  reads ask Amazon live, so they don't have this.
- **Answer memo:** a cache read first asks only *when* the document was written. If that hasn't changed, the answer kept
  in memory is used and the whole document is not moved from the database again.
- **One timing line per request** in the log: route, status, ms, bytes, encoding. A 1 MB cache read takes well under
  300 ms on the server (checked by a test).

## Keeping the key and the sign-in token safe

A browser's `EventSource` can't send headers, so `/events` takes the key and the sign-in token as query values in the
address. That is safe for these reasons:

- **Logs keep names only.** Every log line shows the address as `/events?key&idToken`, never the values (a test checks
  this). The sign-in check keeps only a SHA-256 hash of the token, never the token itself.
- **It travels encrypted.** The address goes over HTTPS (the shared droplet's front door), so nobody on the network sees it.
- **It doesn't show up anywhere else.** The `/events` address is never a page, so it isn't saved in browser history and
  isn't sent to other sites as a Referer.
- **A leak is worth little.** A sign-in token expires within 1 hour. The key is the same read key every GET already
  sends today. The connection carries only "this changed", never data.
- **The front door's own access log** must not record query values. See the server settings below.

## Server settings this needs

1. **Run migration 0003.** Paste `supabase/migrations/0003_live_changes.sql` into the Supabase SQL editor and run it,
   after 0001 and 0002. It is safe to run twice. Until it has run, changes still reach the pages connected to the same
   process, but `/changes` has nothing to catch up from and other processes hear nothing. The log then says "a change
   signal was not stored (has migration 0003 been run?)" at most once every 10 minutes.
2. **The front door in front of the backend** (the shared droplet's nginx; Sellora's file is
   `infra/server/front-door-sellora.conf`, batch 0). The page reaches the backend at `/backend/`, so the stream is
   `/backend/events`. That file already does what this needs:
   - `location /backend/events`: `proxy_buffering off`, `proxy_cache off`, `gzip off`, `Connection ""` and 120-second
     timeouts (the heartbeat comes every 25 seconds), so each "this changed" goes straight through;
   - every access log line uses `$uri` (the address without `?…`), so neither `key` nor `idToken` is ever written;
   - `http2 on` for HTTPS. Keep it that way: over HTTP/1.1, a browser allows only 6 open connections to one site across
     all its tabs, and each open page holds one.
   CI checks the file with `nginx -t`; `tools/infra-server.test.js` checks these lines are there.
3. **Anything else in front** (Cloudflare, a load balancer) must allow connections that stay open, and must not
   buffer `text/event-stream`. Idle limits of 100 seconds are fine, because the heartbeat comes every 25 seconds.
4. **The version:** the deploy workflow now builds the image with `SELLORA_COMMIT` and `SELLORA_BUILT_AT`. Nothing to
   set by hand.

## More than one server process

Each change is stored as a row of `sellora.live_changes`. On every new row:

- the database sends a Postgres `NOTIFY sellora_changes`;
- Supabase Realtime pushes the row to every backend process that is listening.

Each process then tells its own open pages. One process counts its own change only once.

- **When a process starts listening:** with its first open `/events` connection, and only when started by `npm start`
  (`index.ts`). Never in tests, and never in `npm run mirror`. The mirror's cache writes still reach the servers, as
  rows.
- **Why not LISTEN:** the backend can't LISTEN directly without the `pg` package (no new packages) and the database
  password. Realtime comes with the Supabase client that is already installed and uses the same two settings. Because
  the database already sends the `NOTIFY`, a LISTEN client could replace `backend/src/core/live/realtime.ts` later
  without changing anything else.
- **How to check it works:** after 0003 is run and a page connects, the server log says "live updates: hearing other
  server processes".

## The honest limit

The page is only as fresh as the data behind it, and that is only as fresh as Amazon's reports allow:

- **Amazon's own delay:** orders appear within minutes to hours, ads numbers within hours, Brand Analytics and
  settlements within days.
- **The jobs that fetch them:** today no job runs on its own (TIMERS = 0). While both backends run, the cache mirror
  copies Apps Script's caches every 15 minutes once timers are on, so the page can be up to about 15 minutes behind
  Apps Script.

Live updates remove the refresh button. They don't make Amazon faster: the moment our copy changes, every open page
knows within a second or two.
