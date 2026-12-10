BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4170000-0000-4000-8000-000000000011','battle-scope@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
 ('f4170000-0000-4000-8000-000000000012','Scope one','#2PYL','f4170000-0000-4000-8000-000000000011'),
 ('f4170000-0000-4000-8000-000000000013','Scope two','#8PYL','f4170000-0000-4000-8000-000000000011');
WITH t AS(SELECT (statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date d)
INSERT INTO public.cwl_activity_campaigns(clan_id,clan_tag,title,start_date,end_date,rules,official)
SELECT 'f4170000-0000-4000-8000-000000000012'::uuid,'#2PYL','active',d-1,d+1,'[{"metric":"rankedAttacks","minimum":5}]'::jsonb,NULL::jsonb FROM t
UNION ALL SELECT 'f4170000-0000-4000-8000-000000000012','#2PYL','future',d+2,d+3,'[{"metric":"homeAttacks","minimum":5}]',NULL FROM t
UNION ALL SELECT 'f4170000-0000-4000-8000-000000000012','#2PYL','ended',d-4,d-2,'[{"metric":"homeAttacks","minimum":5}]',NULL FROM t
UNION ALL SELECT 'f4170000-0000-4000-8000-000000000012','#2PYL','already drawn',d-1,d+1,'[{"metric":"homeAttacks","minimum":5}]','{}' FROM t
UNION ALL SELECT 'f4170000-0000-4000-8000-000000000013','#8PYL','donations only',d-1,d+1,'[{"metric":"donations","minimum":5}]',NULL FROM t;
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
SELECT 'f4170000-0000-4000-8000-000000000012','#2PYL',tag,clock_timestamp()-interval '12 hours',
 clock_timestamp()-age,clock_timestamp()-age,clock_timestamp()-age,present
FROM (VALUES ('#G9QL',interval '1 minute',true),('#J9QL',interval '4 hours',true),('#P9QL',interval '1 minute',false)) v(tag,age,present);
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
SELECT 'f4170000-0000-4000-8000-000000000013','#8PYL','#Q9QL',clock_timestamp()-interval '12 hours',
 clock_timestamp()-interval '1 minute',clock_timestamp()-interval '1 minute',clock_timestamp()-interval '1 minute',true;
SET LOCAL ROLE service_role;
DO $test$
DECLARE c uuid:='f4170000-0000-4000-8000-000000000012';a jsonb;b jsonb;outside jsonb;r jsonb; t timestamptz:=clock_timestamp()-interval '10 minutes';
BEGIN
 IF (SELECT count(*) FROM private.cwl_grind_battle_capture_scopes())<>2 OR NOT EXISTS(
 SELECT 1 FROM private.cwl_grind_battle_capture_scopes() WHERE player_tag='#G9QL' AND modes=ARRAY['HOME_VILLAGE','LEGEND','RANKED'])
 OR NOT EXISTS(SELECT 1 FROM private.cwl_grind_battle_capture_scopes() WHERE player_tag='#Q9QL' AND modes=ARRAY['HOME_VILLAGE','LEGEND','RANKED'])
 THEN RAISE EXCEPTION 'unexpected capture scope';END IF;
 a:=jsonb_build_object('playerTag','#G9QL','timestamp',to_char(t AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 'mode','RANKED','stars',3,'destruction',100,'opponentTag',null);
 b:=a||jsonb_build_object('mode','HOME_VILLAGE','timestamp',to_char((t-interval '1 minute') AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 outside:=a||jsonb_build_object('timestamp',to_char((t-interval '2 days') AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 r:=private.cwl_record_grind_battle_campaign_evidence(c,'#2PYL','#G9QL',jsonb_build_array(a,b,outside));
 IF r IS DISTINCT FROM '{"inserted":2,"duplicates":0,"filtered":1}'::jsonb THEN RAISE EXCEPTION 'scope filter mismatch %',r;END IF;
 r:=private.cwl_record_grind_battle_campaign_evidence(c,'#2PYL','#G9QL',jsonb_build_array(a||'{"mode":"HOME_VILLAGE"}'));
 IF r->>'inserted'<>'1' THEN RAISE EXCEPTION 'later cross-mode correction lost %',r;END IF;
 IF NOT EXISTS(SELECT 1 FROM private.cwl_grind_battle_reconciled(c,'#2PYL','#G9QL',t-interval '1 hour',t+interval '1 hour') WHERE conflicting)
 THEN RAISE EXCEPTION 'correction not quarantined';END IF;
 IF private.cwl_record_grind_battle_campaign_evidence(c,'#2PYL','#J9QL','[]')->>'skipped'<>'no_open_scope'
 OR private.cwl_record_grind_battle_campaign_evidence(c,'#2PYL','#P9QL','[]')->>'skipped'<>'no_open_scope'
 OR private.cwl_record_grind_battle_campaign_evidence(c,'#8PYL','#G9QL','[]')->>'skipped'<>'no_open_scope'
 THEN RAISE EXCEPTION 'stale or foreign scope accepted';END IF;
 PERFORM private.cwl_record_grind_battle_campaign_evidence(c,'#2PYL','#G9QL','[]','clean');
 IF NOT EXISTS(SELECT 1 FROM private.cwl_grind_battle_poll_status WHERE clan_id=c AND player_tag='#G9QL' AND last_quality='clean' AND last_clean_at=last_poll_at) THEN RAISE EXCEPTION 'empty successful poll missing';END IF;
 PERFORM private.cwl_record_grind_battle_campaign_evidence(c,'#2PYL','#G9QL','[]','partial');
 IF NOT EXISTS(SELECT 1 FROM private.cwl_grind_battle_poll_status WHERE clan_id=c AND player_tag='#G9QL' AND last_quality='partial' AND last_clean_at IS NOT NULL AND last_clean_at<=last_poll_at) THEN RAISE EXCEPTION 'partial poll overwrote freshness';END IF;
 IF has_table_privilege('anon','private.cwl_grind_battle_poll_status','SELECT') OR has_table_privilege('authenticated','private.cwl_grind_battle_poll_status','SELECT') OR has_function_privilege('authenticated','private.cwl_grind_battle_capture_scopes()','execute') OR has_function_privilege('anon','private.cwl_record_grind_battle_campaign_evidence(uuid,text,text,jsonb,text)','execute')
 THEN RAISE EXCEPTION 'scope privileges';END IF;
END
$test$;
RESET ROLE;
UPDATE public.cwl_activity_campaigns SET official='{}' WHERE title='active';
SET LOCAL ROLE service_role;
DO $test$ BEGIN
 IF private.cwl_record_grind_battle_campaign_evidence('f4170000-0000-4000-8000-000000000012','#2PYL','#G9QL','[]')->>'skipped'<>'no_open_scope' THEN RAISE EXCEPTION 'closed scope accepted';END IF;
END $test$;
RESET ROLE;
ROLLBACK;
