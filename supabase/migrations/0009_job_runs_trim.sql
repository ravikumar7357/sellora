-- 0009 — THE job_runs TRIM (Vansh, 10 Dec 2026): the timers write about 576 rows a day (batch 13), so the table is trimmed
-- once a day by the job jobRunsTrim (backend/src/core/jobs/job-runs-trim.ts), or by hand: `sellora job-runs trim`.
--
-- Run it AFTER 0001–0008, in the Supabase SQL editor. Safe to run twice ("create or replace"; grants are repeated safely).
-- It changes no row: it adds one function and one right.
--
-- sellora.job_runs_trim(p_days, p_dry_run) → { deleted, stale_running, stale: [{ job, started_at }] }
--   A row is deleted only when ALL of:
--     1. it started more than p_days days ago (p_days must be 7 or more: a typo can never empty the table);
--     2. it is finished: its status is not 'running' (the runner finishes a run by updating that very row);
--     3. a NEWER row of the same job exists — so each job's newest row always stays ("last run" still shows for a job
--        that runs rarely).
--   A 'running' row is NEVER deleted. One older than p_days days is a crashed run: stale_running counts them and `stale`
--   lists the oldest 20 (job, started_at) for a person to look at.
--   p_dry_run = true: the same count, nothing deleted.
--   It reads and writes sellora.job_runs ONLY (never job_cursor: no lease is looked at). One statement does the delete,
--   so it cannot stop half-way.
-- NOT named prune_runs: that name is live Sellora's (Sellora-Backend), which may share this schema.
--
-- RIGHTS: 0001 granted service_role select, insert, update on job_runs by name; DELETE is added here (the function runs
-- with the caller's rights: security invoker). RLS stays on; anon and authenticated keep no access and cannot run the function.

grant delete on sellora.job_runs to service_role;

create or replace function sellora.job_runs_trim(p_days integer, p_dry_run boolean default false)
returns jsonb
language plpgsql security invoker set search_path = sellora, pg_temp
as $$
declare
  cut      timestamptz;
  n        integer;
  stale_n  integer;
  stale    jsonb;
begin
  if p_days is null or p_days < 7 then
    raise exception 'job_runs_trim: days must be 7 or more';
  end if;
  cut := now() - make_interval(days => p_days);

  if p_dry_run then
    select count(*) into n
      from sellora.job_runs r
     where r.started_at < cut
       and r.status <> 'running'
       and exists (select 1 from sellora.job_runs x
                    where x.job = r.job and (x.started_at, x.id) > (r.started_at, r.id));
  else
    with gone as (
      delete from sellora.job_runs r
       where r.started_at < cut
         and r.status <> 'running'
         and exists (select 1 from sellora.job_runs x
                      where x.job = r.job and (x.started_at, x.id) > (r.started_at, r.id))
      returning 1
    )
    select count(*) into n from gone;
  end if;

  select count(*) into stale_n from sellora.job_runs r where r.started_at < cut and r.status = 'running';
  select coalesce(jsonb_agg(jsonb_build_object('job', s.job, 'started_at', s.started_at) order by s.started_at, s.id), '[]'::jsonb)
    into stale
    from (select r.id, r.job, r.started_at from sellora.job_runs r
           where r.started_at < cut and r.status = 'running'
           order by r.started_at, r.id limit 20) s;

  return jsonb_build_object('deleted', n, 'stale_running', stale_n, 'stale', stale);
end $$;

comment on function sellora.job_runs_trim(integer, boolean) is
  'Deletes finished job_runs rows older than p_days days, never a running row, never the newest row of a job. Dry run: counts only.';

revoke all on function sellora.job_runs_trim(integer, boolean) from public, anon, authenticated;
grant execute on function sellora.job_runs_trim(integer, boolean) to service_role;
