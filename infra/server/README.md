# Sellora on the shared Ridhi droplet: the files and the order of work

Written 9 Dec 2026 (batch 0, Vansh), brought up to date 2 Jan 2027. The team decided (9 Dec): **no new droplet.** Sellora
runs on the shared Ridhi droplet (`143.244.134.189`) in `/opt/sellora`, added the way Flowmerce and Creator Setu were
(ridhi-apps: `flowmerce-main/droplet/`, `Creator-Setu/droplet/`).

Sellora runs as two containers, `sellora-backend` and `sellora-frontend`, next to R-one, the ERP pages, Flowmerce,
Creator Setu and RidhiHR360. They are reached only through the shared front door (nginx in `/opt/edge`), **under the
ERP's own address**:

| You open | You get | The front door asks |
|---|---|---|
| `https://erp.ridhiblockprint.info/sellora/` | the Sellora page | `sellora-frontend:8080`, with `/sellora` taken off |
| `https://erp.ridhiblockprint.info/sellora/backend/health` | is the backend up (no key, nothing private) | `sellora-backend:3000`, with `/sellora/backend` taken off |
| `https://erp.ridhiblockprint.info/sellora/backend/exec?…` | the backend routes the page calls | the same |

These rules are kept in the ERP side's front-door files on the droplet. **Not in use:** `front-door-sellora.conf` and
`install-front-door.sh` (below). They are for an address of Sellora's own, which was planned first;
the file still holds a placeholder name, so the installer refuses it.

Old Sellora (Firebase + Apps Script) keeps running unchanged, at its own address, until switch day.

## The files

| File | What it is | On the droplet |
|---|---|---|
| `docker-compose.yml` | the two containers: no published port, memory caps, health checks, read-only, the three switches **forced** (`AMAZON_WRITES` and `MAIL_OUT` to 0, `TIMERS` to 1) | `/opt/sellora/` |
| `deploy-sellora.sh` | switches to `test-<commit>` or `live-<commit>`, waits until both are healthy, goes back to the last good tag by itself (root-owned); keeps the logs of the containers it replaces in `/opt/sellora/logs` (docs/runbook.md, "The server's logs") | `/opt/sellora/` |
| `setup-deploy-sellora-user.sh` | run once with sudo: the `deploy-sellora` login (and, optionally, `sellora-ops`) | `/opt/sellora/` |
| `front-door-sellora.conf` | not in use (above): the front-door file for an address of Sellora's own | `/opt/sellora/` (the setup script wants it there) |
| `install-front-door.sh` | not in use (above): puts that file live, runs `nginx -t`, takes it away again if nginx refuses, reloads only if the test passed | `/opt/sellora/` |
| `sellora` | the Sellora command: `health`, `logs`, `erp-copy`, `mirror`, `reimb`, `adsjobs`, `job-runs`, `keywords`, `copy-once`, `parity` | `/opt/sellora/` (root-owned) |
| `.env.example` | the list of setting NAMES (no values) | becomes `/opt/sellora/.env` |
| `../../.github/workflows/deploy-test.yml`, `deploy-live.yml` | checks, build, push to ghcr.io, deploy as `deploy-sellora` (TEST: by itself after CI passes on a push to main, or by hand; LIVE: by hand only) | GitHub |

**Never in any of these scripts:** installing Docker, the firewall, certbot, upgrades, reboots, another project's
folder or its `.env`, or the ERP's database keys. `tools/infra-server.test.js` fails the build if one appears.

## Memory

The droplet has **4 GB** (45% used on 9 Dec 2026; its DigitalOcean name `s-2vcpu-2gb` is from before a resize).
Sellora's caps: backend **1 GB** (Node's heap 768 MB inside it), page **128 MB**, each with `memswap_limit` = the same
number, so Sellora can never use the droplet's swap: if it needs more it is stopped on its own (and restarted), and
the other projects are not touched. A run of the `sellora` command (mirror, parity, …) is one more short-lived backend
container with the same 1 GB cap.

**Step 1 below checks the room first.** If `free -m` shows under about **1.3 GB available**, stop: nothing is deployed
until the senior decides (a bigger droplet, or less for Sellora).

## From an empty server to a working page, in order

Four roles; one person can hold several. **Server:** someone of the ERP team with sudo on the droplet. **Code:** whoever
works on this repository. **GitHub admin:** whoever owns it on GitHub. **Keys:** whoever holds each value. **No private key
is ever sent to anyone**: only `.pub` files travel.

1. **Server:** `free -m` and `sudo docker stats --no-stream`. Under about 1.3 GB "available": **stop** here (Memory, above).
2. **Server:** `sudo install -d -o ridhi -g ridhi /opt/sellora`. Copy the 7 files of `infra/server/`
   (`docker-compose.yml`, `deploy-sellora.sh`, `setup-deploy-sellora-user.sh`, `front-door-sellora.conf`,
   `install-front-door.sh`, `sellora`, `.env.example`) from the sellora repository's `main` into `/opt/sellora/`. They
   must keep Unix line endings (git does that for this folder; if copied by hand from Windows:
   `sed -i 's/\r$//' /opt/sellora/*`). **A deploy never copies these files:** after a change of one in git, it is copied
   again by hand (docs/runbook.md, "The server's logs").
3. **GitHub admin, on their own PC:** the deploy key.
   `ssh-keygen -t ed25519 -C sellora-ci -f $HOME\.ssh\sellora_deploy` (empty passphrase; do not overwrite another
   project's key). The **private** file `sellora_deploy` goes **straight into GitHub** (step 7) and nowhere else. Only
   `sellora_deploy.pub` goes to the server person, who puts it in `/opt/sellora/deploy-key.pub`.
4. **Optional — `sellora-ops` (the ERP team may say no):** each person who should run `sellora` commands makes a personal key
   on their own PC, `ssh-keygen -t ed25519 -C <name>-sellora-ops -f $HOME\.ssh\sellora_ops`, and sends **only the `.pub`**
   to the server person, who puts the lines in `/opt/sellora/ops-keys.pub` (one per line). Each key can
   then run **only** `/opt/sellora/sellora` with its checked words: no shell, no port forwarding, no other sudo.
   Without `ops-keys.pub` the next step simply skips it.
5. **Server:** `sudo bash /opt/sellora/setup-deploy-sellora-user.sh`. It ends with
   "DONE: deploy-sellora can only run …" (and "DONE: sellora-ops …" if step 4 was done). If it prints an ssh allow-list
   (`allowusers …`), add `deploy-sellora` (and `sellora-ops`) to it, as was done for `deploy-setu`.
6. **Server:** the droplet already signs in to GitHub's image store (ghcr.io) for R-one, Flowmerce and Setu. That
   sign-in must also read the two private images `ghcr.io/ravikumar7357/sellora-backend` and `…/sellora-frontend`
   (a classic token with `read:packages` covers them; a fine-grained one needs them added). Step 9 shows it: the pull
   fails if not.
7. **GitHub admin:** in the sellora repository, Settings → Environments: `sellora-test` and `sellora-live`
   (branch `main` only; `sellora-live` with a **required reviewer**). In **both**, three secrets:
   `SELLORA_DEPLOY_HOST` = `143.244.134.189`, `SELLORA_DEPLOY_KNOWN_HOSTS` = the same line as in `flowmerce-production`,
   `SELLORA_DEPLOY_SSH_KEY` = the whole private `sellora_deploy` file from step 3 (check the row says "now" afterwards).
   Then the private file can be deleted from the PC (a lost key is replaced by making a new one: steps 3 and 5 again).
8. **Keys: the settings, typed on the server** (any time; the backend also starts with an empty `.env` and `/health` lists
   what is missing). The server person opens `sudo nano /opt/sellora/.env` (mode 600, root only); whoever holds
   each value types or pastes it there — never in chat, git, GitHub or a file on a PC. Start from `.env.example`.
   - From old Sellora's Script Properties: `API_KEY`, `WRITE_KEY`, `REQUIRE_SIGNIN` (exactly as there: docs/runbook.md), the
     Amazon, Ads and other keys. Also `APPS_SCRIPT_URL`, the `PARITY_*` values, `CORS_ORIGINS=https://erp.ridhiblockprint.info`
     and `STORAGE_BUCKET=listing-images-test`.
   - From Supabase: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`.
   - Only when a source is `erp-sync` (`ORDERS_SOURCE`, `CATALOG_SOURCE`, `STOCK_SOURCE`): `ERP_SYNC_URL` (on this test server
     the TEST address, ending in `/test-backend/erp-sync`; https, the public address — never http, even though it is the same
     droplet) and `ERP_SYNC_TOKEN` (the TEST token, from the ERP team by hand). Sellora holds no login to the ERP's database.
   - `MIRROR_SKIP`: the timers that run here (docs/fill-listing.md). Empty = none of them, only the core jobs.
   - One setting per line, no spaces around `=`, a value with a `$` in single quotes. A changed `.env` takes effect with
     `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
9. **Code:** Actions → "Sellora — deploy TEST" → Run workflow on `main`. The checks run first, then
   the images are built and pushed as `test-<commit>` and the droplet switches to them; it waits up to 3 minutes for
   both to be healthy. If they never come up on the first try they are stopped, so they can't eat the droplet's memory.
   After that every merge to `main` whose checks pass is deployed by itself.
10. **Check (server, or `sellora-ops`):** `sudo /opt/sellora/sellora health` (or `ssh -t sellora-ops@143.244.134.189 health`). It
    must show both containers `(healthy)` and **`switches AMAZON_WRITES=0  MAIL_OUT=0  TIMERS=1`**.
11. **Server:** the two rules of the table at the top, in the ERP side's own front-door file for `erp.ridhiblockprint.info`
    (bodies up to 16 MB, `/sellora/backend/events` never buffered, no query values in the access log: every request carries the
    key in its address). `nginx -t` first, reload only if it passes. Then open `https://erp.ridhiblockprint.info/sellora/backend/health`
    and `https://erp.ridhiblockprint.info/sellora/`.
12. **Server, a few times on the first day:** `sudo docker stats --no-stream` (every project) and
    `sudo docker inspect -f '{{.State.OOMKilled}} restarts={{.RestartCount}}' sellora-backend`.

## How the page finds the backend

The page and the backend share one address, so there is no CORS between them. The page's switch
(`frontend/config/backend.js`) holds the backend's **full** address, `https://erp.ridhiblockprint.info/sellora/backend/exec` — full,
because the switch builds it with `new URL(newBackendUrl)` and no base: a relative address would fall back to Apps Script without
a sign. Its `default` says which backend answers a route that is not listed (`new` since 14 Dec 2026). The switch copies the query
string; the front door takes `/sellora/backend` off, so the backend sees `/exec?…` exactly as on a PC.
`/sellora/backend/events` (the live connection, docs/live-updates.md) must never be buffered or compressed there, and the front
door's log must keep paths only, never the query values (every request carries the key in its address).

## What runs by itself
`TIMERS` is `1` (forced in `docker-compose.yml` since 19 Dec 2026): the cache copy from Apps Script every 15 minutes
(`sellora.cache_doc`; reads Apps Script only, and an answer that has not changed is not written again), the orders, catalog and
stock every hour, the daily `job_runs` trim, and the timers whose caches are all in `MIRROR_SKIP` (docs/fill-listing.md). Check:
`sudo /opt/sellora/sellora adsjobs status` and `sudo /opt/sellora/sellora logs backend 400 | grep "job planned"`. To stop the timers
but not the core jobs, empty `MIRROR_SKIP` and redeploy. (`TIMERS_ONLY` counts only where `TIMERS` is `0`.)

## The `sellora` command

| | |
|---|---|
| `sellora health` | the version, **the three switches**, the database, the missing setting names, both containers and their memory, the droplet's memory |
| `sellora logs backend 200` | the last lines of a container's log (`frontend` too; at most 2000) |
| `sellora erp-copy [--full]` | the ERP's orders, catalog and stock, copied once now through the ERP team's endpoint (GET only). Without `ERP_SYNC_URL` + `ERP_SYNC_TOKEN` it lists those names and does nothing |
| `sellora mirror` | copies Apps Script's caches once (no Amazon call) |
| `sellora reimb [paid\|ledger\|inbound] [--full] [--brand SP\|CPC]` | the reimbursement caches (reads at Amazon only) |
| `sellora adsjobs status` (`nightly --until-done`, `state:copy MATCH_STATE`, …) | the ads timers by hand, by the rules in docs/runbook.md |
| `sellora job-runs trim [--dry-run] [--days N]` | deletes `job_runs` rows older than N days (7 or more; not given = `JOB_RUNS_KEEP_DAYS`, else 30). Never a running row, never a job's newest row. `--dry-run` only counts. With `TIMERS=1` the server does it itself every day at 03:00 India time |
| `sellora job-runs mail-test` | does a mail about a failed job arrive? A made-up job fails twice, two mails go to `ALERT_TO`. Needs `JOB_MAILS=1` and the mail settings (docs/runbook.md). No real job, no table, no Amazon call |
| `sellora keywords <SKU|ASIN> [--brand SP|CPC] [--niche <id>] [--refresh] [--raw]` | the search terms from DataDive, by hand: the niche, its top 30 keywords and the search terms Sellora would write. Reads only (DataDive GET, never a dive); writes only `sellora.dd_cache`; nothing to Amazon. Needs `DD_API_KEY` (docs/runbook.md) |
| `sellora copy-once [--dry-run] [--only …] [--id-token]` | the one-time data copy, switch day only (docs/runbook.md): hand exports read from `/opt/sellora/copy-in` (read-only); `--id-token` asks for a signed-in person's token, for Firestore |
| `sellora parity --examples batch-7a` | parity, from inside the live image. `--post`, `--ai`, `--dd` = `PARITY_POST/AI/DD=1` for that run; `--id-token` asks for a signed-in person's token on the keyboard. `--record` is refused here |

Run it as `sudo /opt/sellora/sellora …` or `ssh -t sellora-ops@143.244.134.189 …` (`-t`, so Ctrl-C stops a long run
politely). Every word is checked (letters, digits, `. _ : = , / @ + -`), nothing goes through a shell, and each run is a
one-off container of the live image with the same settings, forced switches and memory cap.

## Going back

- **A bad release:** the deploy goes back by itself. By hand: `sudo /opt/sellora/deploy-sellora.sh <an older tag>`. The
  version before this one is kept on the droplet, also when the same version is sent twice or a test version is made live;
  the last line of `/opt/sellora/deploy.log` names it (`before: …`). A line there that starts with `clean-up failed` names
  an older image that is still on the disk, and why. The next deploy tries again.
- **The front door:** the ERP side takes Sellora's two rules (the table at the top) out of its own file, `nginx -t` first.
- **Stop Sellora only:** `cd /opt/sellora && sudo env IMAGE_TAG="$(cat .last_good)" docker compose down` (every other project
  keeps running; Sellora's two addresses give a 502).
- **Remove `sellora-ops`:** `sudo userdel -r sellora-ops && sudo rm /etc/sudoers.d/sellora-ops`.

## Safety rules

- Never add `ports:` to the compose file. Never edit `/opt/edge/docker-compose.yml`, `rone.conf` or another project's
  folder from here: Sellora's rules at the front door are changed by the ERP side.
- `AMAZON_WRITES` and `MAIL_OUT` stay forced to `0` in `docker-compose.yml`. Turning one on is a reviewed change to that file, on
  go-live day only (docs/ownership.md, "Batch 10 — the go-live rule"). `.env` cannot turn them on.
- `JOB_MAILS` is not one of the three: it sends one kind of mail only (a job failed) to `ALERT_TO`, changes nothing anywhere, and is off
  until `.env` says `JOB_MAILS=1` (docs/runbook.md, "Mails when a job fails").
- `SELLORA_COMMIT`, `SELLORA_BUILT_AT`, `NODE_ENV`, `HOST` and `PORT` are not put in `.env` (an empty line there would hide
  the image's own value).

## How these files are checked

By `tools/infra-server.test.js` on every PC, and in CI also by `bash -n`, `docker compose config`, `nginx -t` on the unused front-door
file, and `wget` inside both built images.
