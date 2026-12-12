-- 0020 — THE REPLENISH SNAPSHOT, READ-ONLY (Vishesh, 12 Dec 2026): the "replrows bridge". New Sellora fills its catalog
-- (sellora.catalog) and its stock copy (sellora.erp_stock) from the Replenish app's snapshot, so the children / parents /
-- basket / stock screens can be compared with old Sellora WITHOUT the ERP's endpoint (ERP_SYNC).
-- Used only when CATALOG_SOURCE=repl / STOCK_SOURCE=repl (backend/src/core/erp/repl.ts).
--
-- THIS IS A BRIDGE. Vansh is building Sellora's own Amazon stock and catalog (CATALOG_SOURCE / STOCK_SOURCE = amazon),
-- which will replace it. It stays fresh only while old Sellora's Apps Script keeps writing the snapshot.
--
-- WHO WRITES THESE DOCUMENTS: old Sellora's Apps Script, ReplSnap.gs (ridhi-apps Pricing-API/ReplSnap.gs), step `repl` of
-- InvSync.gs's job, after every inventory refresh. It works the rows out from InvSync.gs's sets (inv / cat / ord / ship),
-- writes them to the Replenish app's Firestore (project price-research-48ff3), and SbMirror.gs copies every write into
-- core.fs_docs (the documents as plain JSON). The rows are written FIRST, the header after.
--   repl/<B>               the header:  { chunks, n, at, recCols, catalogSkus, source, histDiag, rows: null }
--                          chunks = how many replrows documents, n = how many rows in all, at = when it was built
--   replrows/<B>_<i>       chunk i = 0 … chunks-1:  { r: [ { sku, asin, parent, color, size, image, subcat, totalStock,
--                          fulfillable, … }, … ] }   (700 rows a chunk)
-- <B> is SP or CPC. A chunk a smaller snapshot no longer uses is marked gone (gone_at), never deleted.
--
-- WHAT THE FUNCTION GIVES BACK: for one brand, the header (coll = 'repl') and every chunk still there (coll = 'replrows'),
-- as they are: doc_id, coll, value (the document's JSON), update_time. It only READS core.fs_docs; it changes nothing.
-- The backend checks the set is complete itself (header.chunks chunks, header.n rows in all).
--
-- Run it in the Supabase SQL editor, after 0001–0010. Safe to run twice ("create or replace"; the rights repeat safely).
-- RIGHTS: service_role only (the backend). No access for anon / authenticated / public. core.fs_docs itself keeps its own
-- rights (row-level security on, no browser access); "security definer" lets the backend read just these documents.

create or replace function sellora.repl_docs(p_brand text)
returns table (doc_id text, coll text, value jsonb, update_time timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.doc_id, d.coll, d.value, d.update_time
  from core.fs_docs d
  where p_brand in ('SP', 'CPC')
    and d.project = 'price-research-48ff3'
    and d.gone_at is null
    and ((d.coll = 'repl' and d.doc_id = p_brand)
      or (d.coll = 'replrows' and d.doc_id ~ ('^' || p_brand || '_[0-9]+$')))
$$;

comment on function sellora.repl_docs(text) is 'The Replenish snapshot of one brand (repl/<B> header + replrows/<B>_<i> chunks) from core.fs_docs, read-only. Written by old Sellora''s ReplSnap.gs. A bridge for CATALOG_SOURCE / STOCK_SOURCE = repl.';

revoke all on function sellora.repl_docs(text) from public, anon, authenticated;
grant execute on function sellora.repl_docs(text) to service_role;

notify pgrst, 'reload schema';

-- CHECKS (read-only; run them by hand after the function is in):
--   every document of SP's snapshot, and how many rows each chunk holds:
-- select coll, doc_id, update_time, jsonb_array_length(value->'r') from sellora.repl_docs('SP') order by coll, doc_id;
--   CPC's header: how many chunks, how many rows, when it was built:
-- select value->'chunks', value->'n', value->'at' from sellora.repl_docs('CPC') where coll = 'repl';
