BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4210000-0000-4000-8000-000000000011','eventwide-raid-fixture@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
 ('f4210000-0000-4000-8000-000000000012','Scope one','#2PYL','f4210000-0000-4000-8000-000000000011'),
 ('f4210000-0000-4000-8000-000000000013','Scope two','#8PYL','f4210000-0000-4000-8000-000000000011');
WITH t AS(SELECT (statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date d)
INSERT INTO public.cwl_activity_campaigns(clan_id,clan_tag,title,start_date,end_date,rules,official)
SELECT 'f4210000-0000-4000-8000-000000000012'::uuid,'#2PYL','active',d-1,d+1,'[{"metric":"raidAttacks","minimum":6}]'::jsonb,NULL::jsonb FROM t
UNION ALL SELECT 'f4210000-0000-4000-8000-000000000012','#2PYL','same scope',d-1,d+1,'[{"metric":"capitalGold","minimum":12000}]',NULL FROM t
UNION ALL SELECT 'f4210000-0000-4000-8000-000000000012','#2PYL','recent ended',d-10,d-2,'[{"metric":"raidCompletedWeekends","minimum":1}]',NULL FROM t
UNION ALL SELECT 'f4210000-0000-4000-8000-000000000012','#2PYL','future',d+1,d+7,'[{"metric":"raidAttacks","minimum":6}]',NULL FROM t
UNION ALL SELECT 'f4210000-0000-4000-8000-000000000012','#2PYL','old',d-20,d-8,'[{"metric":"raidAttacks","minimum":6}]',NULL FROM t
UNION ALL SELECT 'f4210000-0000-4000-8000-000000000013','#8PYL','donations only',d-1,d+1,'[{"metric":"donations","minimum":500}]',NULL FROM t
UNION ALL SELECT 'f4210000-0000-4000-8000-000000000013','#8PYL','already drawn',d-10,d-1,'[{"metric":"raidAttacks","minimum":6}]','{}'::jsonb FROM t
UNION ALL SELECT 'f4210000-0000-4000-8000-000000000013','#2PYL','old linked tag',d-1,d+1,'[{"metric":"raidAttacks","minimum":6}]',NULL FROM t;
UPDATE private.cwl_grind_raid_control SET enabled=true,last_seen=NULL;
SET LOCAL ROLE service_role;
DO $test$
DECLARE c uuid:='f4210000-0000-4000-8000-000000000012';other uuid:='f4210000-0000-4000-8000-000000000013';
 d date:=(statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date;s jsonb;old_s jsonb;r jsonb;
BEGIN
 IF public.cwl_grind_raid_collector_status()->>'enabled'<>'true' THEN RAISE EXCEPTION 'collector not enabled';END IF;
 IF (SELECT count(*) FROM public.cwl_grind_raid_capture_scopes())<>3
 OR (SELECT count(*) FROM public.cwl_grind_raid_capture_scopes() WHERE source_clash_tag='#8PYL' AND clan_id=other)<>1
 THEN RAISE EXCEPTION 'capture scope mismatch';END IF;
 s:=jsonb_build_object('clanTag','#2PYL','start',to_char((d-4)::timestamp,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 'end',to_char((d-2)::timestamp,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'totalAttacks',6,'members',
 '[{"tag":"#G9QL","attacks":6,"limit":6,"baseLimit":5,"bonusLimit":1,"capitalGold":12000}]'::jsonb);
 old_s:=s||jsonb_build_object('start',to_char((d-40)::timestamp,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 'end',to_char((d-38)::timestamp,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 r:=public.cwl_record_grind_raid_campaign_evidence(c,'#2PYL',jsonb_build_array(s,old_s));
 IF r->>'inserted'<>'1' OR (SELECT count(*) FROM private.cwl_grind_raid_observations WHERE clan_id=c)<>1
 THEN RAISE EXCEPTION 'out-of-window capture %',r;END IF;
 -- A donation-only event receives relevant raid observations, but not old weekends.
 s:=s||jsonb_build_object('clanTag','#8PYL','start',to_char((d-1)::timestamp,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 'end',to_char(d::timestamp-interval '2 hours','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
 -- End bound is UTC and must always precede the current clock.
 r:=public.cwl_record_grind_raid_campaign_evidence(other,'#8PYL',jsonb_build_array(s,old_s||'{"clanTag":"#8PYL"}'));
 IF r->>'inserted'<>'1' OR (SELECT count(*) FROM private.cwl_grind_raid_observations WHERE clan_id=other)<>1
 THEN RAISE EXCEPTION 'eventwide raid capture mismatch %',r;END IF;
 r:=public.cwl_record_grind_raid_campaign_evidence(other,'#8PYL',jsonb_build_array(s));
 IF r->>'duplicates'<>'1' THEN RAISE EXCEPTION 'eventwide duplicate not recognized %',r;END IF;
 IF has_function_privilege('authenticated','public.cwl_record_grind_raid_campaign_evidence(uuid,text,jsonb)','execute')
 OR has_function_privilege('anon','public.cwl_record_grind_raid_campaign_evidence(uuid,text,jsonb)','execute')
 OR has_function_privilege('authenticated','public.cwl_grind_raid_capture_scopes()','execute')
 OR has_function_privilege('anon','public.cwl_grind_raid_capture_scopes()','execute')
 THEN RAISE EXCEPTION 'scope disclosure';END IF;
END
$test$;
RESET ROLE;
ROLLBACK;
