-- Grind closing review: the owner-only coverage diagnosis checks every open
-- account and needs ~15-20 s with a full event of samples, but the API role
-- `authenticated` is capped at 8 s. PostgREST applies a function's own
-- statement_timeout to the RPC call. Time limit only: no change to function
-- bodies, grants, scoring, tickets or participants.
-- Rollback: ALTER FUNCTION ... RESET statement_timeout for both functions.
BEGIN;
ALTER FUNCTION public.cwl_grind_coverage_review(uuid,uuid,text) SET statement_timeout = '55s';
ALTER FUNCTION public.cwl_grind_confirmed_review(uuid,uuid,bigint,text,boolean) SET statement_timeout = '30s';
NOTIFY pgrst, 'reload schema';
COMMIT;
