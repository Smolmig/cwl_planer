BEGIN;
INSERT INTO auth.users(id,email) VALUES('f3510000-0000-4000-8000-000000000011','scope-fixture@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
 ('f3510000-0000-4000-8000-000000000012','Scope one','#2PYL','f3510000-0000-4000-8000-000000000011'),
 ('f3510000-0000-4000-8000-000000000013','Scope two','#8PYL','f3510000-0000-4000-8000-000000000011');
WITH t AS(SELECT (statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date d)
INSERT INTO public.cwl_activity_campaigns(clan_id,clan_tag,title,start_date,end_date,rules,official)
SELECT 'f3510000-0000-4000-8000-000000000012'::uuid,'#2PYL','active',d-1,d+1,'[{"metric":"raidAttacks","minimum":6}]'::jsonb,NULL FROM t
UNION ALL SELECT 'f3510000-0000-4000-8000-000000000012','#2PYL','same scope',d-1,d+1,'[{"metric":"capitalGold","minimum":12000}]',NULL FROM t
UNION ALL SELECT 'f3510000-0000-4000-8000-000000000012','#2PYL','recent ended',d-10,d-2,'[{"metric":"raidCompletedWeekends","minimum":1}]',NULL FROM t
UNION ALL SELECT 'f3510000-0000-4000-8000-000000000012','#2PYL','future',d+1,d+7,'[{"metric":"raidAttacks","minimum":6}]',NULL FROM t
UNION ALL SELECT 'f3510000-0000-4000-8000-000000000012','#2PYL','old',d-20,d-8,'[{"metric":"raidAttacks","minimum":6}]',NULL FROM t
UNION ALL SELECT 'f3510000-0000-4000-8000-000000000013','#8PYL','donations only',d-1,d+1,'[{"metric":"donations","minimum":500}]',NULL FROM t
UNION ALL SELECT 'f3510000-0000-4000-8000-000000000013','#8PYL','already drawn',d-10,d-1,'[{"metric":"raidAttacks","minimum":6}]','{}'::jsonb FROM t
UNION ALL SELECT 'f3510000-0000-4000-8000-000000000013','#2PYL','old linked tag',d-1,d+1,'[{"metric":"raidAttacks","minimum":6}]',NULL FROM t;
SET LOCAL ROLE service_role;
DO $test$
BEGIN
 IF (SELECT count(*) FROM public.cwl_grind_raid_capture_scopes())<>2
 OR EXISTS(SELECT 1 FROM public.cwl_grind_raid_capture_scopes() WHERE source_clash_tag<>'#2PYL'
   OR clan_id<>'f3510000-0000-4000-8000-000000000012')
 THEN RAISE EXCEPTION 'capture scope mismatch';END IF;
 IF has_function_privilege('authenticated','public.cwl_grind_raid_capture_scopes()','execute')
 OR has_function_privilege('anon','public.cwl_grind_raid_capture_scopes()','execute')
 THEN RAISE EXCEPTION 'scope disclosure';END IF;
END
$test$;
RESET ROLE;
ROLLBACK;
