# Runbook

## Run locally

| | With Docker Desktop | Without Docker (Node 24) |
|---|---|---|
| Install | — | `cd sellora` · `npm ci` · `npm ci --prefix backend` |
| Start | `cd sellora` · `docker compose -f infra/docker-compose.yml up --build` | `npm run dev:backend` (terminal 1) · `npm run dev:frontend` (terminal 2) |
| Page | <http://localhost:8081> | <http://localhost:8081> |
| Backend | <http://localhost:3000/health> | <http://localhost:3000/health> |
| Stop | Ctrl+C, then `docker compose -f infra/docker-compose.yml down` | Ctrl+C in each terminal |

Settings: copy `.env.example` to `.env`. Both ways read it. Leave a value empty when you don't need it.

## Health

- `GET /health` → `{ ok, service, version, uptimeSec, routesPorted, modules, database }`. No settings and no values.
- Frontend container: `GET /healthz` → `ok`.
- Jobs (once there are any): `select * from sellora.job_runs order by started_at desc limit 50;`
  `failed` = the job threw. `kept_old` = the source answered with nothing, so the last good copy was kept.

## Something is wrong with a switched route

1. Switch it back: delete its line in `frontend/config/backend.js`, then build and deploy the page. Apps Script answers
   again at once.
2. Then look: the backend log (JSON lines; request lines carry query names, never values) and
   `node tools/parity.ts <route> …`.

## Secrets — names only (values never in git, chat or logs)

**On the server**, in `/opt/sellora/.env`, readable by the deploy user only. The names are in `.env.example`:
`API_KEY`, `WRITE_KEY`, `FIREBASE_WEB_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, and later `SP_CLIENT_ID`,
`SP_CLIENT_SECRET`, `SP_REFRESH_TOKEN`, `CPC_CLIENT_ID`, `CPC_CLIENT_SECRET`, `CPC_REFRESH_TOKEN`, `SP_ADS_CLIENT_ID`,
`SP_ADS_CLIENT_SECRET`, `SP_ADS_REFRESH_TOKEN`, `CPC_ADS_CLIENT_ID`, `CPC_ADS_CLIENT_SECRET`, `CPC_ADS_REFRESH_TOKEN`.
Copy the values from Apps Script's Script Properties, where the names are the same.

**In GitHub**, Settings → Environments:

| Environment | Secrets | Also |
|---|---|---|
| `sellora-test` | `SELLORA_DEPLOY_HOST`, `SELLORA_DEPLOY_SSH_KEY`, `SELLORA_DEPLOY_KNOWN_HOSTS` | — |
| `sellora-live` | `SELLORA_DEPLOY_HOST`, `SELLORA_DEPLOY_SSH_KEY`, `SELLORA_DEPLOY_KNOWN_HOSTS` | **Required reviewers** (the manual approval) |

Until they exist, the deploy workflows build the images and say "nothing was deployed".

## Setting up the droplet (once, not done yet)

Docker + compose plugin. A user `deploy-sellora` whose `authorized_keys` line for the deploy key runs **only** the
deploy script (`command="/opt/sellora/deploy.sh",no-pty,no-port-forwarding …`). Given a tag (`test-<sha>` or
`live-<sha>`), the script pulls `ghcr.io/<owner>/sellora-backend:<tag>` and `…/sellora-frontend:<tag>`, starts them,
checks `/health`, and goes back to the previous tag if the check fails. HTTPS goes in front of both: Caddy or nginx with
Let's Encrypt. This is Vishesh's to set up. It follows the same pattern as `rone-backend-test.yml`.

## Database

Run `supabase/migrations/0001_foundation.sql` in the Supabase SQL editor. It can be run again safely, and it does not
touch Sellora-Backend's tables. Backups use Supabase's own, plus the nightly Drive backup that runs today.
