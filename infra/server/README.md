# Sellora on the shared Ridhi droplet: the files and the order of work

Written 9 Dec 2026 (batch 0, Vansh). **Nothing here is installed yet.** The team decided (9 Dec, 17:05): **no new
droplet.** Sellora goes on the shared Ridhi droplet (`143.244.134.189`) in `/opt/sellora`, added exactly the way
Flowmerce and Creator Setu were (ridhi-apps: `flowmerce-main/droplet/`, `Creator-Setu/droplet/`).

Sellora runs as two containers, `sellora-backend` and `sellora-frontend`, next to R-one, the ERP pages, Flowmerce,
Creator Setu and RidhiHR360. They are reached only through the shared front door (nginx in `/opt/edge`), on Sellora's
**own subdomain**:

| You open | You get |
|---|---|
| `https://<subdomain>/` | the Sellora page |
| `https://<subdomain>/backend/health` | is the backend up (no key, nothing private) |
| `https://<subdomain>/backend/exec?…` | the backend routes the page calls |

Old Sellora (Firebase + Apps Script) keeps running unchanged. Until a route is switched (one at a time, after parity),
the page still asks Apps Script for everything.

## The files

| File | What it is | On the droplet |
|---|---|---|
| `docker-compose.yml` | the two containers: no published port, memory caps, health checks, read-only, the three switches **forced to 0**, the ERP's database keys **forced empty** | `/opt/sellora/` |
| `deploy-sellora.sh` | switches to `test-<commit>` or `live-<commit>`, waits until both are healthy, goes back to the last good tag by itself (root-owned); keeps the logs of the containers it replaces in `/opt/sellora/logs` (docs/runbook.md, "The server's logs") | `/opt/sellora/` |
| `setup-deploy-sellora-user.sh` | run once with sudo: the `deploy-sellora` login (and, optionally, `sellora-ops`) | `/opt/sellora/` |
| `front-door-sellora.conf` | Sellora's own front-door file (its subdomain) | `/opt/sellora/`, copied to `/opt/edge/conf.d/sellora.conf` by the next one |
| `install-front-door.sh` | puts that file live, runs `nginx -t`, takes it away again if nginx refuses, reloads only if the test passed | `/opt/sellora/` |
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

## Who does what, in order (nothing is public until step 11)

**The senior** picks the subdomain and decides any resize. **Pranesh** only adds the DNS record. **No private key is ever
sent to anyone**: only `.pub` files travel.

0. **The senior:** picks the subdomain (for example `sellora.<the company's domain>`).
   **Pranesh:** adds a DNS **A record** for it → `143.244.134.189`.
   **Vansh:** sets that name in git, in every place of `infra/server/front-door-sellora.conf` (it ships with the
   placeholder `sellora.CHANGE-ME.invalid`, which `install-front-door.sh` refuses), and pushes.
1. **ERP teammate (sudo):** `free -m` and `sudo docker stats --no-stream`. Send the numbers to Vansh. Under about 1.3 GB
   "available": **stop** here (Memory, above).
2. **ERP teammate (sudo):** `sudo install -d -o ridhi -g ridhi /opt/sellora`. Copy the 7 files of `infra/server/`
   (`docker-compose.yml`, `deploy-sellora.sh`, `setup-deploy-sellora-user.sh`, `front-door-sellora.conf`,
   `install-front-door.sh`, `sellora`, `.env.example`) from the sellora repository's `main` into `/opt/sellora/`. They
   must keep Unix line endings (git does that for this folder; if copied by hand from Windows:
   `sed -i 's/\r$//' /opt/sellora/*`).
3. **Ravi, on his own PC:** the deploy key.
   `ssh-keygen -t ed25519 -C sellora-ci -f $HOME\.ssh\sellora_deploy` (empty passphrase; do not overwrite another
   project's key). The **private** file `sellora_deploy` goes **straight into GitHub** (step 7) and nowhere else. Only
   `sellora_deploy.pub` goes to the ERP teammate, who puts it in `/opt/sellora/deploy-key.pub`.
4. **Optional — `sellora-ops` (the ERP team may say no):** Vansh and Vishesh each make a personal key on their own PC,
   `ssh-keygen -t ed25519 -C vansh-sellora-ops -f $HOME\.ssh\sellora_ops` (Vishesh: `-C vishesh-sellora-ops`), and send
   **only the `.pub`** to the ERP teammate, who puts both lines in `/opt/sellora/ops-keys.pub` (one per line). Each key can
   then run **only** `/opt/sellora/sellora` with its checked words: no shell, no port forwarding, no other sudo.
   Without `ops-keys.pub` the next step simply skips it.
5. **ERP teammate (sudo):** `sudo bash /opt/sellora/setup-deploy-sellora-user.sh`. It ends with
   "DONE: deploy-sellora can only run …" (and "DONE: sellora-ops …" if step 4 was done). If it prints an ssh allow-list
   (`allowusers …`), add `deploy-sellora` (and `sellora-ops`) to it, as was done for `deploy-setu`.
6. **ERP teammate:** the droplet already signs in to GitHub's image store (ghcr.io) for R-one, Flowmerce and Setu. That
   sign-in must also read the two new private images `ghcr.io/ravikumar7357/sellora-backend` and `…/sellora-frontend`
   (a classic token with `read:packages` covers them; a fine-grained one needs them added). Step 9 shows it: the pull
   fails if not.
7. **Ravi (GitHub admin):** in the sellora repository, Settings → Environments: `sellora-test` and `sellora-live`
   (branch `main` only; `sellora-live` with a **required reviewer**). In **both**, three secrets:
   `SELLORA_DEPLOY_HOST` = `143.244.134.189`, `SELLORA_DEPLOY_KNOWN_HOSTS` = the same line as in `flowmerce-production`,
   `SELLORA_DEPLOY_SSH_KEY` = the whole private `sellora_deploy` file from step 3 (check the row says "now" afterwards).
   Then he may delete the private file from his PC (a lost key is replaced by making a new one: steps 3 and 5 again).
8. **The settings, typed on the server** (any time; the backend also starts with an empty `.env` and `/health` lists
   what is missing). The ERP teammate opens `sudo nano /opt/sellora/.env` (mode 600, root only); the person who holds
   each value types or pastes it there — never in chat, git, GitHub or a file on a PC. Start from `.env.example`.
   - **Vansh:** `API_KEY`, `WRITE_KEY`, `REQUIRE_SIGNIN` (exactly as in old Sellora's Script Properties: docs/runbook.md),
     the Amazon, Ads and other keys from the same Script Properties, `APPS_SCRIPT_URL`, the `PARITY_*` values,
     `CORS_ORIGINS=https://<subdomain>`, `STORAGE_BUCKET=listing-images-test`.
   - **Vishesh:** `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`.
   - **Vansh, once the ERP team's endpoint is live:** `ERP_SYNC_URL` (on this test server the TEST address, ending in
     `/test-backend/erp-sync`; https, the public address — never http, even though it is the same droplet) and
     `ERP_SYNC_TOKEN` (the TEST token, from Umesh / Ravi by hand). Until then they stay empty: only the ERP copy is left
     out, and `sellora health` names them. Sellora holds no login to the ERP's database.
   - One setting per line, no spaces around `=`, a value with a `$` in single quotes. A changed `.env` takes effect with
     `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
9. **Vansh:** Actions → "Sellora — deploy TEST" → Run workflow on `main`. The checks run first (about 10 minutes), then
   the images are built and pushed as `test-<commit>` and the droplet switches to them; it waits up to 3 minutes for
   both to be healthy. If they never come up on the first try they are stopped, so they can't eat the droplet's memory.
10. **Check (ERP teammate with sudo, or Vansh / Vishesh through `sellora-ops`):** `sudo /opt/sellora/sellora health`
    (or `ssh -t sellora-ops@143.244.134.189 health`). It must show both containers `(healthy)` and
    **`switches AMAZON_WRITES=0  MAIL_OUT=0  TIMERS=0`**.
11. **ERP teammate (sudo):** the certificate for the subdomain, issued the same way as for `erp.ridhiblockprint.info`
    (the `/opt/edge` process; never a Sellora script; the DNS record from step 0 must answer first). Then
    `sudo bash /opt/sellora/install-front-door.sh`, and open `https://<subdomain>/backend/health` and
    `https://<subdomain>/`.
12. **ERP teammate, a few times on the first day:** `sudo docker stats --no-stream` (every project) and
    `sudo docker inspect -f '{{.State.OOMKilled}} restarts={{.RestartCount}}' sellora-backend`. Send them to Vansh.

## How the page finds the backend

The page and the backend share one address, so there is no CORS between them. The page's switch
(`frontend/config/backend.js`) keeps `newBackendUrl: ''` until a route moves (Step 3 of docs/migration-plan.md, after
parity). Then it becomes the **full** address `https://<subdomain>/backend/exec` — full, because the switch builds it
with `new URL(newBackendUrl)` and no base: a relative `/backend/exec` would fall back to Apps Script without a sign. The
switch copies the query string; the front door takes `/backend` off, so the backend sees `/exec?…` exactly as on a PC.
`/backend/events` (the live connection, docs/live-updates.md) is never buffered or compressed, and the front door's log
keeps paths only, never the query values (every request carries the key in its address).

## The cache copy every 15 minutes (17 Dec 2026)
`TIMERS` stays `0` (forced in `docker-compose.yml`). One line in `/opt/sellora/.env`,
`TIMERS_ONLY=cacheMirror,jobRunsTrim`, lets the backend run **only** two jobs on its own: the cache copy from Apps Script
every 15 minutes (`sellora.cache_doc`; reads Apps Script only, no Amazon call, and an answer that has not changed is not
written again) and the daily `job_runs` trim. The backend refuses to start with any other name there. It takes effect at the
next deploy. Check: `sudo /opt/sellora/sellora logs backend 300 | grep -i mirror`. Off again: empty that line and redeploy.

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
- **The front door:** `sudo bash /opt/sellora/install-front-door.sh --remove` (tests nginx, reloads only if it passes;
  the file is kept in `/opt/sellora/`). Nothing of any other project changes.
- **Stop Sellora only:** `cd /opt/sellora && sudo env IMAGE_TAG="$(cat .last_good)" docker compose down` (every other project
  keeps running; the subdomain gives a 502).
- **Remove `sellora-ops`:** `sudo userdel -r sellora-ops && sudo rm /etc/sudoers.d/sellora-ops`.

## Safety rules

- Never add `ports:` to the compose file. Never edit `/opt/edge/docker-compose.yml`, `rone.conf` or another project's
  folder. Sellora's front-door file is its own, `conf.d/sellora.conf`.
- The three switches stay forced to `0` in `docker-compose.yml`. Turning one on is a reviewed change to that file, on
  go-live day only (docs/ownership.md, "Batch 10 — the go-live rule"). `.env` cannot turn them on.
- `JOB_MAILS` is not one of the three: it sends one kind of mail only (a job failed) to `ALERT_TO`, changes nothing anywhere, and is off
  until `.env` says `JOB_MAILS=1` (docs/runbook.md, "Mails when a job fails").
- `SELLORA_COMMIT`, `SELLORA_BUILT_AT`, `NODE_ENV`, `HOST` and `PORT` are not put in `.env` (an empty line there would hide
  the image's own value).

## Not tested yet

Written, checked by `tools/infra-server.test.js` on every PC, and in CI also by `bash -n`, `docker compose config`,
`nginx -t` on the front-door file, and `wget` inside both built images. The first real run happens on the droplet, one
step at a time, as above.
