-- 22.12.2026 (#46 praxis finding): large ClashPerk imports were cancelled by the API statement timeout (authenticated 8 s)
-- and shown only as "Import nicht bestätigt". Inside the atomic import the planner has no statistics for the rows written
-- moments before and chose nested loops in the link check (19-file export set: commit 18-29 s locally, link check 16 s).
-- Settings only: no function body, data, grant or rule changes. statement_timeout on the RPC is honoured by the REST API
-- (function-level setting); it applies to authorised editors/owners only, because the function rejects everyone else.
begin;
alter function private.cwl_cp_check_links(uuid,text,jsonb) set enable_nestloop = off;
alter function public.cwl_clashperk_batch(uuid,jsonb,text) set statement_timeout = '60s';
commit;
