-- EXPERIMENTAL: retain verified raid observations for any open Grind
-- campaign, independent of selected goals. Does not add city-gold goals,
-- alter scoring, publish evidence or enable the disabled collector.
DO $patch$
DECLARE f regprocedure; d text; a text:=$old$AND EXISTS(SELECT 1 FROM jsonb_array_elements(a.rules) r
    WHERE r->>'metric' IN ('raidAttacks','raidCompletedWeekends','capitalGold'))$old$;
 b text:=$old$AND EXISTS(SELECT 1 FROM jsonb_array_elements(c.rules) r
      WHERE r->>'metric' IN ('raidAttacks','raidCompletedWeekends','capitalGold'))$old$;
BEGIN
 f:='public.cwl_grind_raid_capture_scopes()'::regprocedure;
 d:=pg_get_functiondef(f);
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'raid scope anchor changed';END IF;
 EXECUTE replace(d,a,'');
 f:='public.cwl_record_grind_raid_campaign_evidence(uuid,text,jsonb)'::regprocedure;
 d:=pg_get_functiondef(f);
 IF (length(d)-length(replace(d,b,'')))/length(b)<>1 THEN RAISE EXCEPTION 'raid write scope anchor changed';END IF;
 EXECUTE replace(d,b,'');
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN ('cwl_grind_raid_capture_scopes','cwl_record_grind_raid_campaign_evidence')
 AND (has_function_privilege('anon',p.oid,'execute') OR has_function_privilege('authenticated',p.oid,'execute')))
 THEN RAISE EXCEPTION 'raid scope exposed';END IF;
END
$patch$;
