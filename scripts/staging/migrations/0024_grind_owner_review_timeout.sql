-- TEST-Migration 0024: Produkt-Migration 20261228213000_grind_owner_review_timeout.sql (#508), aus der Quelle erzeugt. Nur Zeitlimits, idempotent.
do $m$ begin
 if to_regprocedure('cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()') is null then
  raise exception 'Nicht das isolierte Test-Projekt (Staging-Marker fehlt)' using errcode='42501'; end if;
end $m$;
-- Grind closing review: the owner-only coverage diagnosis checks every open
-- account and needs ~15-20 s with a full event of samples, but the API role
-- `authenticated` is capped at 8 s. PostgREST applies a function's own
-- statement_timeout to the RPC call. Time limit only: no change to function
-- bodies, grants, scoring, tickets or participants.
-- Rollback: ALTER FUNCTION ... RESET statement_timeout for both functions.
ALTER FUNCTION public.cwl_grind_coverage_review(uuid,uuid,text) SET statement_timeout = '55s';
ALTER FUNCTION public.cwl_grind_confirmed_review(uuid,uuid,bigint,text,boolean) SET statement_timeout = '30s';
NOTIFY pgrst, 'reload schema';
