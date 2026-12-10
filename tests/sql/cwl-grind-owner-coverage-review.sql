BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4450000-0000-4000-8000-000000000001','diag-owner@example.invalid'),('f4450000-0000-4000-8000-000000000009','diag-other@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4450000-0000-4000-8000-000000000001"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4450000-0000-4000-8000-000000000002','Diagnostic fixture','#2PYL','f4450000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('f4450000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '5 days',now(),now(),now()-interval '5 days',true);
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules)
 SELECT 'f4450000-0000-4000-8000-000000000003','f4450000-0000-4000-8000-000000000002','#2PYL','Diagnostic ended',
 ((now()-interval '3 days') AT TIME ZONE 'Europe/Vienna')::date,((now()-interval '1 day') AT TIME ZONE 'Europe/Vienna')::date,
 now()-interval '3 days',now()-interval '1 day','[{"metric":"donations","minimum":100}]';
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4450000-0000-4000-8000-000000000002'; a uuid:='f4450000-0000-4000-8000-000000000003'; r jsonb; d jsonb;
BEGIN
 r:=public.cwl_activity_manage(c,'read',a);
 d:=public.cwl_grind_coverage_review(c,a,r->>'witness');
 IF d->>'diagnosticOnly'<>'true' OR d#>>'{rows,0,donations,reason}'<>'missing_baseline' OR jsonb_array_length(d->'rows')<>1 THEN RAISE EXCEPTION 'diagnostic mismatch %',d;END IF;
 IF public.cwl_activity_manage(c,'read',a) IS DISTINCT FROM r THEN RAISE EXCEPTION 'diagnostic changed campaign';END IF;
 BEGIN PERFORM public.cwl_grind_coverage_review(c,a,'wrong');RAISE EXCEPTION 'stale witness accepted';EXCEPTION WHEN serialization_failure THEN NULL;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4450000-0000-4000-8000-000000000009"}',true);
 BEGIN PERFORM public.cwl_grind_coverage_review(c,a,r->>'witness');RAISE EXCEPTION 'outsider allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF has_function_privilege('anon','public.cwl_grind_coverage_review(uuid,uuid,text)','execute') OR has_function_privilege('service_role','public.cwl_grind_coverage_review(uuid,uuid,text)','execute') THEN RAISE EXCEPTION 'diagnostic ACL';END IF;
END $test$;
ROLLBACK;
