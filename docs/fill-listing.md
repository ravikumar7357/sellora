# Listing from Amazon (19 Dec 2026)

**What it is.** On the test server (the shared droplet) new Sellora builds its **Listing** caches itself, from Amazon
(our keys, reads only). Every other cache (PPC / ads, sales, the ads tabs) is still **copied from old Sellora by the cache
mirror**, every 15 minutes, as before. Old Sellora (Apps Script) keeps running unchanged until switch day.

**Sales waits for Vishesh.** The timers that build the sales caches also write PPC caches, so their sales part cannot go
live on its own yet:

| Timer | Sales caches | PPC caches it also writes | Code |
|---|---|---|---|
| nightly | daily, weekly, dailyAsin, sessions | ads, adsAsin, adsAsinDay, srchTerm, targeting, adGroup, placement | `modules/ads/timers/nightly.ts` |
| v2 | v2_weekly, v2_dailyAsin | v2_adsAsin, v2_adsAsinDay | `modules/ads/timers/v2.ts` |
| match | matchBiz | matchAds | `modules/ads/timers/match.ts` |
| live | recent, monthAsin, monthWip, amzPage, amzWip | adsDay (shopCPC gone: no Shopify since 19 Dec 2026) | `modules/sales/timers/job.ts` (registered in `modules/ads/timers/jobs.ts`) |

Once Vishesh splits them (his ads code), their sales names are added to `MIRROR_SKIP` the same way.

## How it works (no new switch in code)

The existing rule (`core/jobs/live.ts`): a timer runs on its own only when **every** cache it writes is in `MIRROR_SKIP`,
and the mirror leaves every name in `MIRROR_SKIP` alone. So the server sets:

- `TIMERS=1`: forced in `infra/server/docker-compose.yml` (a reviewed change). `AMAZON_WRITES=0` and `MAIL_OUT=0` stay forced.
- in `/opt/sellora/.env`, the six listing caches (the list is in `backend/src/modules/listing/timers/from-amazon.ts`):

```
MIRROR_SKIP=lmMeta,lmAplus_SP,lmAplus_CPC,lmAplus_Mods_SP,lmAplus_Mods_CPC,kwScout
```

What then runs on its own:

| Job | What | How often | Amazon |
|---|---|---|---|
| cacheMirror | copies every cache from old Sellora **except** the six above (with `lmMeta` skipped, also the `lmListings_*` / `lmCatalog_*` tabs it names) | every 15 min | none (reads Apps Script) |
| jobRunsTrim | trims `sellora.job_runs` | daily 03:00 | none |
| erpCopy | orders, catalog, stock into Sellora's tables (`ORDERS_SOURCE` / `CATALOG_SOURCE` / `STOCK_SOURCE` = `amazon`) | every hour | reads only |
| lm | listings + catalog + A+ read → `lmMeta`, `lmListings_*`, `lmCatalog_*`, `lmAplus_SP/CPC` | every 5–10 min | reads only (SP-API reports, catalog) |
| apm | A+ modules → `lmAplus_Mods_SP/CPC` | every 15 min (from 14:00) | reads only |
| kws | keyword scout → `kwScout` | hourly check, a run every 7 days | reads only (catalog search) |

What stays off (not planned, so no Amazon call): **nightly, v2, match, ent, dec, live** (their caches are not in
`MIRROR_SKIP`), **style** (Claude, costs money; left out on purpose), and the three **reimbursement** jobs (`reimbPaid`,
`reimbLedger`, `reimbInbound`: since this change each one names the cache it writes, so it waits until that name is in
`MIRROR_SKIP`; Apps Script builds none of them, so the mirror never copies them anyway; `sellora reimb` by hand still works).

**Works with PR #35** (the mirror every 15 minutes with `TIMERS_ONLY`): with `TIMERS=1` every planned job runs, the mirror
included, so `TIMERS_ONLY` has no effect here; #35's "an unchanged cache is not written again" works the same for the names
the mirror still copies.

## The droplet commands (once, after `devA` is merged into `main`)

Order matters: **the new image first**, then the new compose file. An old image with `TIMERS=1` would start the
reimbursement jobs (they did not name their caches before this change).

1. **Merge, then wait for the test deploy.** GitHub's checks pass → "Sellora — deploy TEST" puts `test-<commit>` on the
   droplet by itself (still with the old compose file: `TIMERS=0`, nothing new runs). Check:
   `sudo /opt/sellora/sellora health` → `version` shows the new commit.
2. **The two changed server files** (someone with sudo; from the repository's `main`, Unix line endings). From a PC with
   a checkout of `main`: `scp infra/server/docker-compose.yml infra/server/sellora <user>@<droplet>:/tmp/`, then on the
   droplet:
   ```
   sudo install -m 644 -o root -g root /tmp/docker-compose.yml /opt/sellora/docker-compose.yml
   sudo install -m 755 -o root -g root /tmp/sellora /opt/sellora/sellora
   sudo sed -i 's/\r$//' /opt/sellora/docker-compose.yml /opt/sellora/sellora
   rm /tmp/docker-compose.yml /tmp/sellora
   ```
3. **The setting**: `sudo nano /opt/sellora/.env`, one line (replace an empty `MIRROR_SKIP=` line if there is one):
   ```
   MIRROR_SKIP=lmMeta,lmAplus_SP,lmAplus_CPC,lmAplus_Mods_SP,lmAplus_Mods_CPC,kwScout
   ```
   Nothing else changes in `.env` (`ORDERS_SOURCE`, `CATALOG_SOURCE`, `STOCK_SOURCE` are already `amazon`; `TIMERS` in
   `.env` does nothing, the compose file wins).
4. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`

## How to check it worked

- `sudo /opt/sellora/sellora health`:
  - `switches    AMAZON_WRITES=0  MAIL_OUT=0  TIMERS=1`
  - `from Amazon lmMeta, lmAplus_SP, lmAplus_CPC, lmAplus_Mods_SP, lmAplus_Mods_CPC, kwScout (the mirror skips these; …)`
  - **no** `WARNING` line (a warning names a `MIRROR_SKIP` entry outside the listing caches: take it out).
- `sudo /opt/sellora/sellora adsjobs status`: `lm: LIVE`, `apm: LIVE`, `kws: LIVE`; nightly, v2, match, ent, dec, live,
  style: `WAITING … not in MIRROR_SKIP: …`. Under each, the `real` line shows the timer's progress (lm: listings n/m,
  catalog n/m).
- `sudo /opt/sellora/sellora logs backend 400 | grep -E "job planned|job is LIVE|job is WAITING"`: planned = `cacheMirror`,
  `erpCopy`, `jobRunsTrim`, `lm`, `apm`, `kws` only; `reimbPaid` / `reimbLedger` / `reimbInbound` are WAITING. (If
  `erpCopy` or `cacheMirror` is missing, `sellora health`'s `not set` lines name the settings it needs.)
- After about an hour, in Supabase (Vishesh): `sellora.cache_doc` row `lmMeta` has `job = lm` (not `cacheMirror`), and
  `sellora.job_runs` has `lm` runs that finished `ok`; `cacheMirror` runs list the six names under `skipped`.

## Kill switch and watching old Sellora

Both backends use the **same Amazon keys** until switch day, so they share Amazon's limits. For the first 2 days, twice a
day: `sudo /opt/sellora/sellora logs backend 400 | grep -iE "429|quota|throttl"` and ask the team whether old Sellora's
Listing screens still update. On a limit error or a listing screen in old Sellora that stopped updating:

1. `sudo nano /opt/sellora/.env` → delete the `MIRROR_SKIP=…` line (or leave it empty);
2. `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.

lm, apm and kws stop (WAITING again); the mirror copies the listing caches from old Sellora again at its next pass; the
mirror, the trim and erpCopy keep running. Tell Vansh and Vishesh. Putting the line back turns listing on again (lm goes
on from its stored state).

## Switch day (old Sellora turned off)

New Sellora's listing timers already run: Apps Script's `lmTick`, `apmTick` and `kwsTick` triggers go off. The sales
and PPC timers move as `docs/runbook.md` ("Ads timers") says, once Vishesh's split is in. `aiLearnStyleTick` (style)
moves on its own when someone adds its caches to `MIRROR_SKIP` (it costs money).

Note: `infra/server/README.md` step 10 still says `TIMERS=0`; it is in an open PR (#35), so it is fixed after that merges.
