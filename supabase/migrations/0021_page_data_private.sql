-- 0021 — page_data no longer answers anyone without a login (17 Dec 2026, Vishesh).
--
-- !! RUN ONLY ON SWITCH DAY, AFTER OLD SELLORA HAS STOPPED !!
-- Old Sellora (ridhi-apps, Pricing-App/public/live-data.js) and the public live.html still call sellora.page_data()
-- straight from the browser with the publishable key. After this file runs, those two stop showing Live vs Last Year.
-- New Sellora no longer needs it: its page asks the backend (?route=live:page), which calls page_data with the service role.
--
-- WHY: page_data() runs with the owner's rights (security definer) and the anon role may run it, so anyone with the
-- publishable key (it is in a public JS file) can read the whole sales and ad-spend history. This takes that right away
-- from anon, authenticated and public, and keeps it for service_role only. The function itself is not changed
-- (Sellora-Backend, Vansh, owns it: Sellora-Backend/sql/sellora_live.sql).
--
-- Safe to run twice. Every version of sellora.page_data is covered, whatever its argument types.
-- Undo (if old Sellora must be brought back): grant execute on function sellora.page_data(<args>) to anon;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'sellora' and p.proname = 'page_data'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
