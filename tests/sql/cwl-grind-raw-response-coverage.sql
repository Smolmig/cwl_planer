BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4410000-0000-4000-8000-000000000001','coverage-fixture@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4410000-0000-4000-8000-000000000002','Coverage fixture','#2PYL','f4410000-0000-4000-8000-000000000001'),('f4410000-0000-4000-8000-000000000003','Inactive fixture','#8PYL','f4410000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules,decisions)
 SELECT 'f4410000-0000-4000-8000-000000000004','f4410000-0000-4000-8000-000000000002','#2PYL','Coverage active',
 ((now()-interval '1 hour') AT TIME ZONE 'Europe/Vienna')::date,((now()+interval '1 hour') AT TIME ZONE 'Europe/Vienna')::date,now()-interval '1 hour',now()+interval '1 hour',
 '[{"metric":"donations","minimum":100},{"metric":"homeAttacks","minimum":1}]','{}';
UPDATE private.cwl_grind_battle_control SET enabled=true,fast_roster_enabled=true WHERE singleton;
SET LOCAL ROLE service_role;
DO $test$
DECLARE c uuid:='f4410000-0000-4000-8000-000000000002'; other uuid:='f4410000-0000-4000-8000-000000000003'; sample_at timestamptz:=clock_timestamp(); m jsonb:='[{"tag":"#G9QL","role":"member","donations":10},{"tag":"#Q9QL","role":"member","donations":null}]';
BEGIN
 IF public.cwl_observe_clan_roster_evidence_at(c,'#2PYL',m,sample_at,true)<>2 THEN RAISE EXCEPTION 'first sample';END IF;
 IF public.cwl_observe_clan_roster_evidence_at(c,'#2PYL',m,sample_at,false)<>0 THEN RAISE EXCEPTION 'stale accepted';END IF;
 IF public.cwl_observe_clan_roster_evidence_at(c,'#2PYL',m,clock_timestamp(),false)<>2 THEN RAISE EXCEPTION 'unchanged counter sample';END IF;
 IF public.cwl_observe_clan_roster_evidence_at(other,'#8PYL',m,clock_timestamp(),false)<>2 THEN RAISE EXCEPTION 'ordinary roster must remain functional';END IF;
 IF (SELECT count(*) FROM private.cwl_grind_donation_samples WHERE clan_id=c AND counter=10)<>2 OR
 (SELECT count(*) FROM private.cwl_grind_donation_samples WHERE clan_id=c AND counter IS NULL)<>2 OR
 EXISTS(SELECT 1 FROM private.cwl_grind_donation_samples WHERE clan_id=other) THEN RAISE EXCEPTION 'sample capture mismatch';END IF;
END $test$;

DO $test$
DECLARE c uuid:='f4410000-0000-4000-8000-000000000002'; lease jsonb; token uuid; result jsonb; meta jsonb;
BEGIN
 lease:=public.cwl_grind_battle_claim();token:=(lease->>'token')::uuid;
 IF token IS NULL THEN RAISE EXCEPTION 'lease unavailable';END IF;
 meta:=jsonb_build_object('rawCount',2,'timedCount',2,'oldestAt',clock_timestamp()-interval '2 days','newestAt',clock_timestamp()-interval '2 hours','readStarted',clock_timestamp()-interval '2 seconds','receivedAt',clock_timestamp(),'paged',false);
 result:=public.cwl_grind_activity_record_with_coverage(token,c,'#2PYL','#G9QL','[]','clean',meta);
 IF result->>'coverageRecorded'<>'true' OR NOT EXISTS(SELECT 1 FROM private.cwl_grind_battle_response_coverage WHERE clan_id=c AND raw_count=2 AND oldest_at<now()-interval '1 day') THEN RAISE EXCEPTION 'raw response metadata missing %',result;END IF;
 result:=public.cwl_grind_activity_record_with_coverage(token,c,'#2PYL','#G9QL','[]','clean',meta||'{"timedCount":3}');
 IF result->>'coverageRecorded'<>'false' OR (SELECT count(*) FROM private.cwl_grind_battle_response_coverage WHERE clan_id=c)<>1 THEN RAISE EXCEPTION 'bad coverage accepted %',result;END IF;
 IF (SELECT count(*) FROM private.cwl_grind_battle_poll_observations WHERE clan_id=c)<>2 THEN RAISE EXCEPTION 'invalid metadata discarded real poll';END IF;
 result:=public.cwl_grind_activity_record_with_coverage(gen_random_uuid(),c,'#2PYL','#G9QL','[]','clean',meta);
 IF result->>'skipped'<>'lease_unavailable' THEN RAISE EXCEPTION 'invalid lease accepted';END IF;
 PERFORM public.cwl_grind_battle_finish(token,'#G9QL');
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF has_table_privilege('authenticated','private.cwl_grind_battle_response_coverage','select') OR has_function_privilege('anon','public.cwl_grind_activity_record_with_coverage(uuid,uuid,text,text,jsonb,text,jsonb,timestamptz,bigint)','execute') THEN RAISE EXCEPTION 'coverage exposed';END IF;
END $test$;
ROLLBACK;
