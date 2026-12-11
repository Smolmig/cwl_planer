BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4260000-0000-4000-8000-000000000001','refresh-owner@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4260000-0000-4000-8000-000000000001"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4260000-0000-4000-8000-000000000002','Refresh fixture','#2PYL','f4260000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('f4260000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '5 days',now(),now(),now()-interval '5 days',true);
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
 VALUES('f4260000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days',1000,now()-interval '2 days 30 minutes');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules)
 VALUES('f4260000-0000-4000-8000-000000000003','f4260000-0000-4000-8000-000000000002','#2PYL','Refresh fixture',
 (now() AT TIME ZONE 'Europe/Vienna')::date-4,(now() AT TIME ZONE 'Europe/Vienna')::date-1,'[{"metric":"donations","minimum":500}]');
SET LOCAL ROLE authenticated;
SELECT set_config('test.refresh_public',public.cwl_grind_publication_manage('f4260000-0000-4000-8000-000000000002','f4260000-0000-4000-8000-000000000003','publish')->>'publicId',true);
RESET ROLE;
SELECT set_config('request.jwt.claims','{}',true);
UPDATE private.cwl_grind_publications SET refreshed_at=clock_timestamp()-interval '4 minutes 45 seconds' WHERE campaign_id='f4260000-0000-4000-8000-000000000003';
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
 VALUES('f4260000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days 1 hour',500,now()-interval '2 days 90 minutes');
DO $test$
DECLARE r jsonb; id uuid:=current_setting('test.refresh_public')::uuid;
BEGIN
 IF auth.uid() IS NOT NULL THEN RAISE EXCEPTION 'fixture should have no auth';END IF;
 r:=private.cwl_grind_refresh_publications();
 IF r->>'refreshed'<>'1' OR r->>'failed'<>'0' OR public.cwl_grind_public_read(id)#>>'{participants,0,checks,0,value}'<>'1500' THEN RAISE EXCEPTION 'automatic refresh mismatch %',r;END IF;
 IF private.cwl_grind_refresh_publications()->>'refreshed'<>'0' THEN RAISE EXCEPTION 'unbounded refresh';END IF;
 UPDATE private.cwl_grind_publications SET refreshed_at=clock_timestamp()-interval '4 minutes' WHERE public_id=id;
 IF private.cwl_grind_refresh_publications()->>'refreshed'<>'0' THEN RAISE EXCEPTION 'refresh before tolerance window';END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) x(role) WHERE
 has_function_privilege(x.role,'private.cwl_grind_refresh_publications(integer)','execute')
 OR has_function_privilege(x.role,'private.cwl_activity_manage_internal(uuid,uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean)','execute')) THEN RAISE EXCEPTION 'internal evaluator exposed';END IF;
END $test$;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4260000-0000-4000-8000-000000000001"}',true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE r jsonb;c uuid:='f4260000-0000-4000-8000-000000000002'; a uuid:='f4260000-0000-4000-8000-000000000003';
BEGIN
 r:=public.cwl_activity_manage(c,'read',a);
 PERFORM public.cwl_activity_manage(c,'draw',a,1,p_witness=>r->>'witness');
END $test$;
RESET ROLE;
SELECT set_config('request.jwt.claims','{}',true);
DO $test$
DECLARE id uuid:=current_setting('test.refresh_public')::uuid; p jsonb;
BEGIN
 IF private.cwl_grind_refresh_publications()->>'refreshed'<>'1' THEN RAISE EXCEPTION 'official refresh not prioritized';END IF;
 p:=public.cwl_grind_public_read(id);
 IF p#>>'{official,ticket}'<>'0' THEN RAISE EXCEPTION 'official unavailable';END IF;
 UPDATE private.cwl_grind_publications SET refreshed_at=now()-interval '10 minutes' WHERE public_id=id;
 IF private.cwl_grind_refresh_publications()->>'refreshed'<>'0' OR public.cwl_grind_public_read(id) IS DISTINCT FROM p THEN RAISE EXCEPTION 'archived draw changed';END IF;
END $test$;
ROLLBACK;
