BEGIN;
INSERT INTO auth.users(id,email) VALUES('f3540000-0000-4000-8000-000000000011','ready-owner@example.invalid'),('f3540000-0000-4000-8000-000000000013','ready-outsider@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f3540000-0000-4000-8000-000000000012','Readiness fixture','#2PYL','f3540000-0000-4000-8000-000000000011');
DO $test$
BEGIN
 IF private.cwl_grind_raid_ready() OR has_column_privilege('service_role','private.cwl_grind_raid_control','enabled','UPDATE')
 OR has_function_privilege('authenticated','public.cwl_grind_raid_collector_status()','execute')
 OR has_function_privilege('anon','public.cwl_grind_raid_collector_status()','execute') THEN RAISE EXCEPTION 'unsafe default/control ACL';END IF;
END
$test$;
SET LOCAL ROLE service_role;
DO $test$ BEGIN
 IF public.cwl_grind_raid_collector_status()->>'enabled'<>'false' THEN RAISE EXCEPTION 'unexpected enabled default';END IF;
END $test$;
RESET ROLE;
UPDATE private.cwl_grind_raid_control SET enabled=true,last_seen=NULL;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f3540000-0000-4000-8000-000000000011"}',true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f3540000-0000-4000-8000-000000000012';t date:=(now() at time zone 'Europe/Vienna')::date;
BEGIN
 IF public.cwl_activity_manage(c,'capabilities')->>'raidAvailable'<>'false' THEN RAISE EXCEPTION 'advertised without heartbeat';END IF;
 BEGIN
 PERFORM public.cwl_activity_manage(c,'create','f3540000-0000-4000-8000-000000000014',NULL,'Blocked raid',t+1,t+14,'[{"metric":"raidAttacks","minimum":6}]','{}');
 RAISE EXCEPTION 'unexpected_create';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'raid_capture_not_ready' THEN RAISE;END IF;END;
END $test$;
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT public.cwl_grind_raid_collector_status();
RESET ROLE;
-- Clock timestamp is after statement start in previous statements; readiness
-- evaluated on a new SQL statement rather than the heartbeat statement itself.
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f3540000-0000-4000-8000-000000000012';t date:=(now() at time zone 'Europe/Vienna')::date;r jsonb;
BEGIN
 IF public.cwl_activity_manage(c,'capabilities')->>'raidAvailable'<>'true' THEN RAISE EXCEPTION 'fresh heartbeat not visible';END IF;
 r:=public.cwl_activity_manage(c,'create','f3540000-0000-4000-8000-000000000014',NULL,'Ready raid',t+1,t+14,'[{"metric":"raidAttacks","minimum":6}]','{}');
 IF r->>'title'<>'Ready raid' THEN RAISE EXCEPTION 'create failed';END IF;
END $test$;
RESET ROLE;
UPDATE private.cwl_grind_raid_control SET last_seen=clock_timestamp()-interval '3 hours';
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f3540000-0000-4000-8000-000000000012';r jsonb;
BEGIN
 IF public.cwl_activity_manage(c,'capabilities')->>'raidAvailable'<>'false' THEN RAISE EXCEPTION 'stale heartbeat accepted';END IF;
 r:=public.cwl_activity_manage(c,'read','f3540000-0000-4000-8000-000000000014');
 IF r->>'title'<>'Ready raid' THEN RAISE EXCEPTION 'existing event lost';END IF;
END $test$;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f3540000-0000-4000-8000-000000000013"}',true);
DO $test$ BEGIN
 BEGIN PERFORM public.cwl_activity_manage('f3540000-0000-4000-8000-000000000012','capabilities');
 RAISE EXCEPTION 'outsider allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $test$;
RESET ROLE;
ROLLBACK;
