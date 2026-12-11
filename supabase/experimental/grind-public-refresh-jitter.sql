-- Keep the five-minute schedule; allow a small tolerance for runtime/cron jitter.
-- Patch only the age predicate, preserving the deployed evaluator and all later guards.
DO $patch$
DECLARE f regprocedure:='private.cwl_grind_refresh_publications(integer)'::regprocedure;
 d text:=pg_get_functiondef(f);
 a text:='p.refreshed_at<=clock_timestamp()-interval ''5 minutes''';
 b text:='p.refreshed_at<=clock_timestamp()-interval ''4 minutes 30 seconds''';
BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN
  RAISE EXCEPTION 'public refresh age anchor changed';
 END IF;
 EXECUTE replace(d,a,b);
END $patch$;
