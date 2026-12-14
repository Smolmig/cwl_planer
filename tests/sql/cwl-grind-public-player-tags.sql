BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4250000-0000-4000-8000-000000000001','publication-owner@example.invalid'),('f4250000-0000-4000-8000-000000000009','publication-other@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4250000-0000-4000-8000-000000000001"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4250000-0000-4000-8000-000000000002','Publication fixture','#2PYL','f4250000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('f4250000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '5 days',now(),now(),now()-interval '5 days',true);
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
 VALUES('f4250000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days',1000,now()-interval '2 days 30 minutes');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules,decisions)
 VALUES('f4250000-0000-4000-8000-000000000003','f4250000-0000-4000-8000-000000000002','#2PYL','Public fixture',
 (now() AT TIME ZONE 'Europe/Vienna')::date-4,(now() AT TIME ZONE 'Europe/Vienna')::date-1,
 '[{"metric":"donations","minimum":500}]','{"#G9QL":{"note":"private-note-never-publish"}}');
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4250000-0000-4000-8000-000000000002'; a uuid:='f4250000-0000-4000-8000-000000000003'; r jsonb; first_id uuid; second_id uuid; p jsonb; o jsonb; player_ref text;
BEGIN
 IF public.cwl_grind_publication_manage(c,a,'status')->>'published'<>'false' THEN RAISE EXCEPTION 'implicit publication';END IF;
 r:=public.cwl_grind_publication_manage(c,a,'publish');first_id:=(r->>'publicId')::uuid;
 p:=public.cwl_grind_public_read(first_id);
 IF p#>>'{participants,0,checks,0,value}'<>'1000' OR p#>>'{participants,0,tickets}'<>'1' OR p->>'totalTickets'<>'1' THEN RAISE EXCEPTION 'public progress mismatch %',p;END IF;
 IF p#>>'{participants,0,playerTag}' IS DISTINCT FROM '#G9QL' THEN RAISE EXCEPTION 'public player tag missing';END IF;
 IF (p#-'{participants,0,playerTag}')::text LIKE '%#G9QL%' OR p::text LIKE '%private-note-never-publish%' OR p::text LIKE '%f4250000%' OR p ? 'witness' OR p ? 'decisions' THEN RAISE EXCEPTION 'private data exposed outside explicit playerTag';END IF;
 player_ref:=p#>>'{participants,0,id}';
 IF public.cwl_grind_publication_manage(c,a,'refresh')->>'publicId'<>first_id::text OR public.cwl_grind_public_read(first_id)#>>'{participants,0,id}'<>player_ref THEN RAISE EXCEPTION 'unstable link or player ref';END IF;
 r:=public.cwl_activity_manage(c,'read',a);
 o:=public.cwl_activity_manage(c,'draw',a,1,p_witness=>r->>'witness');
 PERFORM public.cwl_grind_publication_manage(c,a,'refresh');
 p:=public.cwl_grind_public_read(first_id);
 IF p#>>'{participants,0,playerTag}' IS DISTINCT FROM '#G9QL' OR (p#-'{participants,0,playerTag}')::text LIKE '%#G9QL%' THEN RAISE EXCEPTION 'tag projection outside participant'; END IF;
 IF p#>>'{official,winnerId}'<>player_ref OR p#>>'{official,pool,0,tickets}'<>'1' OR p#>>'{official,ticket}'<>'0' OR p::text LIKE '%drawnBy%' THEN RAISE EXCEPTION 'public official result mismatch';END IF;
 PERFORM public.cwl_grind_publication_manage(c,a,'withdraw');
 IF public.cwl_grind_public_read(first_id) IS NOT NULL THEN RAISE EXCEPTION 'withdrawn link readable';END IF;
 second_id:=(public.cwl_grind_publication_manage(c,a,'publish')->>'publicId')::uuid;
 IF second_id=first_id OR public.cwl_grind_public_read(first_id) IS NOT NULL THEN RAISE EXCEPTION 'withdrawn token reused';END IF;
 PERFORM set_config('test.grind_public_id',second_id::text,true);
END $test$;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4250000-0000-4000-8000-000000000009"}',true);
DO $test$ BEGIN
 BEGIN PERFORM public.cwl_grind_publication_manage('f4250000-0000-4000-8000-000000000002','f4250000-0000-4000-8000-000000000003','refresh');
 RAISE EXCEPTION 'outsider allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ BEGIN
 IF public.cwl_grind_public_read(current_setting('test.grind_public_id')::uuid)#>>'{participants,0,playerTag}' IS DISTINCT FROM '#G9QL' THEN RAISE EXCEPTION 'anonymous participant tag unavailable';END IF;
 IF public.cwl_grind_public_read(current_setting('test.grind_public_id')::uuid)#>>'{official,ticket}'<>'0' THEN RAISE EXCEPTION 'anonymous result unavailable';END IF;
 IF public.cwl_grind_public_read(gen_random_uuid()) IS NOT NULL THEN RAISE EXCEPTION 'unknown event returned';END IF;
END $test$;
RESET ROLE;
-- Inspect ACL as test administrator; anon need not have schema lookup permission.
DO $test$ BEGIN
 IF has_function_privilege('anon','private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)','execute') OR has_function_privilege('anon','private.cwl_grind_public_player_ref(uuid,text)','execute') OR has_table_privilege('anon','private.cwl_grind_publications','select') OR has_function_privilege('anon','public.cwl_grind_publication_manage(uuid,uuid,text)','execute') THEN RAISE EXCEPTION 'anonymous private access';END IF;
END $test$;
RESET ROLE;
ROLLBACK;
