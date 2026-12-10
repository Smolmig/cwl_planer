-- Installed 2026-12-10; portable schema statements. Production guards executed around migration.
BEGIN;
-- Presentation only: a verified uninterrupted observed absence >=72 hours.
-- Current/recent observations are required; unknown/stale data never creates
-- a badge. No membership-based qualification or participant filtering.
DO $patch$
DECLARE f regprocedure:='private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)'::regprocedure;
 d text:=pg_get_functiondef(f);
 a text:=$a$'name',p.display_name,'status',p.r->>'status',$a$;
 b text:=$b$'name',p.display_name,'status',p.r->>'status',
   'awayLong',CASE WHEN t.last_observed_at IS NULL OR t.last_observed_at>p_at OR t.last_observed_at<p_at-interval '3 hours' THEN NULL
    WHEN t.is_present THEN false
    ELSE EXISTS(SELECT 1 FROM public.cwl_clan_absence_observations ao
      WHERE ao.clan_id=p_clan AND ao.source_clash_tag=p_tag AND ao.player_tag=p.r->>'tag'
      AND ao.prior_visit_number=t.observed_visits AND ao.return_observed_at IS NULL
      AND ao.current_streak_seconds>=259200 AND ao.leave_observed_at<=p_at-interval '72 hours'
      AND ao.last_absent_observed_at BETWEEN p_at-interval '3 hours' AND p_at) END,$b$;
BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'membership projection anchor changed';END IF;
 EXECUTE replace(d,a,b);
 IF has_function_privilege('anon',f,'execute') OR has_function_privilege('authenticated',f,'execute') OR has_function_privilege('service_role',f,'execute') THEN RAISE EXCEPTION 'projection ACL changed';END IF;
END $patch$;

COMMIT;
