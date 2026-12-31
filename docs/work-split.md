# Work split — Vansh and Vishesh

Every file, route, store, upload, timer and cache tab has one owner in [ownership.md](ownership.md). GitHub asks the
owner to review through `.github/CODEOWNERS`.

| | **Vansh** | **Vishesh** |
|---|---|---|
| Modules | listing (39 routes), sales (13), research (4) | ads (17), reimbursement (0 routes — reads `reimb*` cache tabs), inventory (2) |
| Frontend groups | core (auth, access, rights, nav, settings, dashboard), listing, sales, research | ads, reimb, inventory |
| Shared backend core | router (the door), auth (writerOf), SP-API gateway (`core/amazon`), `core/lib` | Ads login (`core/ads`), job runner (`core/jobs`), Supabase (`core/db`), settings (`core/config`) |
| Today's code | Sellora-Backend (Live vs Last Year) | — |
| Nightly.gs | its listing / sales parts | runner, cache store, ads / weekly / sessions parts (table 4b) |
| Platform | — | Docker, CI/CD, droplet, nginx/HTTPS, Supabase, backups, monitoring, secrets, Firestore rules, hosting/domain |

## Working together

- **Shared files** (`core/lib`, `route-key.ts`, `config/backend.js`, `ownership.md`): either may change them. The other
  reviews.
- **A route that crosses modules** (for example `ads:ppc*`, which launch review also calls, or `age:*`, which Listing
  Health and Forecast read): the module in table 3 owns it. The other module calls it.
- **Before porting**, re-read Code.gs and the function. The tables were read on 4 Dec 2026, and Pricing-API keeps
  changing.
- **Status changes** (AS → SHADOW → NEW) go into ownership.md in the same commit as the change. CI fails on a row with no
  owner or with a status it does not know.
- **Branches**: agreed with Ravi for this repo. CI (`.github/workflows/ci.yml`) runs on every push and pull request.

## Open questions (from the scan — settle them, then update ownership.md)

- AmazonMatch.gs (read by both ads/account-trends and sales/sales-check), FriBooks.gs and CreatorProbe.gs: the owner is
  unclear. They are marked in table 4.
- Routes nothing in the repository calls (`ping`, `cacheState`, `ba:check`, `agNow:*`, `adState:build`, `listing:audit`,
  `listing:keywords`, `lh:aplus`, `shopSkuBuild`, `shopify:daily`): confirm, then mark them **retire** rather than port.
- The cache tabs the pages read but no `.gs` file writes (`stD14/60`, `tgtD14/60`, `plcD14/60`, `reimbPaid`,
  `reimbLedger`, `reimbInbound`): these are marked NEW. They are built here first (the three
  `reimb*` on 8 Dec, the six ads ones on 22 Dec 2026, by the ads job `windows`; and
  `adBudgets` on 23 Dec 2026, by the ads job `budgets`; and `adTodayList`, `adReadyWords` on
  24 Dec 2026, by the ads job `today`; `weekSaved` on 25 Dec 2026, by the ads job `weeksave`; `adChanges` on 26 Dec 2026, by the
  ads job `changes`; `adIds` on 26 Dec 2026, by the ads job `adids`; `stLastWeek`, `tgtLastWeek`, `plcLastWeek`, `stMonth`,
  `tgtMonth`, `plcMonth` on 29 Dec 2026, by the ads job `periods`; `agD7/14/60` on
  30 Dec 2026, by the ads job `adproducts`).
- `public/prime-ads.json` (nothing refers to it) and the `soImpFile` dialog in `src/index.html` (it has no handler):
  retire them?
