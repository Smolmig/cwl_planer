BEGIN;
UPDATE private.cwl_grind_battle_control SET enabled=true,battle_goals_enabled=false,home_goals_enabled=true,ranked_goals_enabled=false,legend_goals_enabled=false,games_goals_enabled=false WHERE singleton;
DO $test$
BEGIN
 IF NOT private.cwl_grind_source_ready('homeAttacks') OR NOT private.cwl_grind_source_ready('homeStars') OR NOT private.cwl_grind_source_ready('homeTriples') OR private.cwl_grind_source_ready('rankedAttacks') OR private.cwl_grind_source_ready('legendAttacks') OR private.cwl_grind_source_ready('clanGamesPoints') THEN RAISE EXCEPTION 'independent home gate'; END IF;
END $test$;
INSERT INTO auth.users(id,email) VALUES('f4220000-0000-4000-8000-000000000001','source-gate@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4220000-0000-4000-8000-000000000002','Source gate fixture','#2PYL','f4220000-0000-4000-8000-000000000001');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4220000-0000-4000-8000-000000000001"}',true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4220000-0000-4000-8000-000000000002'; r jsonb; lo timestamp:=date_trunc('minute',now() AT TIME ZONE 'Europe/Vienna')+interval '2 hours'; hi timestamp:=lo+interval '2 hours';
BEGIN
 r:=public.cwl_activity_manage(c,'capabilities');
 IF r->>'homeAvailable'<>'true' OR r->>'rankedAvailable'<>'false' OR r->>'legendAvailable'<>'false' OR r->>'battleAvailable'<>'false' THEN RAISE EXCEPTION 'capabilities %',r; END IF;
 r:=public.cwl_activity_manage_timed(c,'create','f4220000-0000-4000-8000-000000000003',NULL,'Home only',lo::date,hi::date,'[{"metric":"homeAttacks","minimum":1}]','{}',lo,hi);
 IF r->>'id'<>'f4220000-0000-4000-8000-000000000003' THEN RAISE EXCEPTION 'home creation failed %',r; END IF;
 BEGIN
 PERFORM public.cwl_activity_manage_timed(c,'create','f4220000-0000-4000-8000-000000000004',NULL,'Ranked locked',lo::date,hi::date,'[{"metric":"rankedAttacks","minimum":1}]','{}',lo,hi);
 RAISE EXCEPTION 'ranked allowed';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'activity_metric_not_available' THEN RAISE;END IF;END;
END $test$;
RESET ROLE;
UPDATE private.cwl_grind_battle_control SET enabled=false WHERE singleton;
DO $test$ BEGIN IF private.cwl_grind_source_ready('homeAttacks') THEN RAISE EXCEPTION 'emergency stop ignored'; END IF;END $test$;
UPDATE private.cwl_grind_battle_control SET enabled=true,battle_goals_enabled=true,home_goals_enabled=false,ranked_goals_enabled=NULL,legend_goals_enabled=NULL WHERE singleton;
DO $test$ BEGIN IF private.cwl_grind_source_ready('homeAttacks') OR NOT private.cwl_grind_source_ready('rankedAttacks') OR NOT private.cwl_grind_source_ready('legendAttacks') THEN RAISE EXCEPTION 'legacy fallback/override'; END IF;END $test$;
ROLLBACK;
