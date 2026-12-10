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
-- The production scope uses statement_timestamp(); a roster committed in the
-- same SQL statement is deliberately too new. Simulate the separate RPCs.
DO $test$
DECLARE c uuid:='f4410000-0000-4000-8000-000000000002'; r jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM private.cwl_grind_battle_capture_scopes() WHERE clan_id=c AND player_tag='#G9QL') THEN RAISE EXCEPTION 'fixture battle scope missing';END IF;
 r:=private.cwl_record_grind_battle_campaign_evidence(c,'#2PYL','#G9QL','[]','clean');
 IF r ? 'skipped' THEN RAISE EXCEPTION 'clean poll skipped %',r;END IF;
 r:=private.cwl_record_grind_battle_campaign_evidence(c,'#2PYL','#G9QL','[]','partial');
 IF r ? 'skipped' THEN RAISE EXCEPTION 'partial poll skipped %',r;END IF;
 IF (SELECT count(*) FROM private.cwl_grind_battle_poll_observations WHERE clan_id=c AND normalized_count=0 AND accepted_count=0 AND oldest_normalized_at IS NULL)<>2 OR
 (SELECT count(*) FROM private.cwl_grind_battle_poll_observations WHERE clan_id=c AND quality='partial')<>1 THEN RAISE EXCEPTION 'empty/partial poll evidence mismatch';END IF;
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF has_table_privilege('anon','private.cwl_grind_donation_samples','select') OR has_table_privilege('authenticated','private.cwl_grind_battle_poll_observations','select') OR
 has_table_privilege('service_role','private.cwl_grind_donation_samples','delete') OR has_table_privilege('service_role','private.cwl_grind_battle_poll_observations','update') THEN RAISE EXCEPTION 'coverage privileges too broad';END IF;
END $test$;
ROLLBACK;
