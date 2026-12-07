-- 0001 — FOUNDATION: the schema "sellora" and the job_runs log of the new Sellora backend.
--
-- Safe to run more than once, and safe next to Sellora-Backend/sql/sellora_live.sql, which already uses this schema for
-- its own tables (brands, sales_hourly, sales_daily, shop_breakdown, ads_daily, events, job_state, fetch_runs): this file
-- creates the schema only if it is missing and adds ONE new table, job_runs. It changes nothing that exists.
--
-- Run it in the Supabase SQL editor (or `psql -f`). If the schema is new, also add "sellora" under Project Settings →
-- Data API → Exposed schemas, as Sellora-Backend's README says.

create schema if not exists sellora;

-- Only the backend (service_role) uses this schema. Without USAGE the Data API answers "permission denied for schema
-- sellora" even when the schema is listed under Exposed schemas. Tables made later in this schema are the backend's too.
grant usage on schema sellora to service_role;
alter default privileges in schema sellora grant select, insert, update, delete on tables to service_role;
alter default privileges in schema sellora grant usage, select on sequences to service_role;

-- One row per run of a job (backend/src/core/jobs/runner.ts): what ran, when, how it ended.
create table if not exists sellora.job_runs (
  id           bigint generated always as identity primary key,
  job          text        not null,
  status       text        not null default 'running'
                 check (status in ('running', 'ok', 'failed', 'kept_old', 'skipped')),
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  rows         integer,
  error        text,
  details      jsonb
);

comment on table sellora.job_runs is
  'New Sellora backend: one row per job run. kept_old = the source answered with nothing and the last good copy was kept.';

create index if not exists job_runs_job_started_idx on sellora.job_runs (job, started_at desc);
create index if not exists job_runs_failed_idx on sellora.job_runs (started_at desc) where status = 'failed';

-- Only the backend (service role, which bypasses row-level security) reads and writes it. The pages never see it.
alter table sellora.job_runs enable row level security;
revoke all on sellora.job_runs from anon, authenticated;
grant select, insert, update on sellora.job_runs to service_role;
