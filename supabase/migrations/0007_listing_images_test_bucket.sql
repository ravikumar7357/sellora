-- 0007 — THE TEST PICTURE BUCKET (batch 10, Vansh): `listing-images-test`, for the TEST server only.
--
-- Run it AFTER 0001–0006, in the Supabase SQL editor. Safe to run twice ("on conflict do nothing").
--
-- WHY: POST limg:upload (the Image Manager's "upload a picture") saves the picture in Supabase Storage, in the bucket named
-- by the setting STORAGE_BUCKET (empty = `listing-images`, made by 0002 — the live bucket). The test server sets
-- STORAGE_BUCKET=listing-images-test, so a picture uploaded while testing never sits next to the live ones, and this bucket
-- can be emptied at any time. Nothing here reaches Amazon (on the test server AMAZON_WRITES stays 0).
--
-- RIGHTS: public READ, exactly like `listing-images` — Amazon fetches a picture by its address, as it fetched the Drive
-- link. Only the backend writes, with the service_role key: no policy is added for anon or authenticated users, so
-- Storage's row-level security (on for storage.objects) refuses them any upload, change or delete.
insert into storage.buckets (id, name, public)
values ('listing-images-test', 'listing-images-test', true)
on conflict (id) do nothing;
