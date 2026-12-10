BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4240000-0000-4000-8000-000000000001','new-sources@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4240000-0000-4000-8000-000000000001"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4240000-0000-4000-8000-000000000002','New sources','#2PYL','f4240000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
VALUES('f4240000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '5 days',now(),now(),now()-interval '5 days',true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4240000-0000-4000-8000-000000000002';d date:=(now() AT TIME ZONE 'Europe/Vienna')::date;r jsonb;
BEGIN
 r:=public.cwl_activity_manage(c,'capabilities');
 IF r->>'battleAvailable'<>'false' OR r->>'gamesAvailable'<>'false' THEN RAISE EXCEPTION 'disabled source exposed';END IF;
 BEGIN PERFORM public.cwl_activity_manage(c,'create','f4240000-0000-4000-8000-000000000004',NULL,'Locked',d+1,d+7,'[{"metric":"clanGamesPoints","minimum":100}]','{}');
 RAISE EXCEPTION 'unexpected create'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'activity_metric_not_available' THEN RAISE;END IF; END;
END $test$;
RESET ROLE;
UPDATE private.cwl_grind_battle_control SET enabled=true,battle_goals_enabled=true,games_goals_enabled=true;
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules)
VALUES('f4240000-0000-4000-8000-000000000003','f4240000-0000-4000-8000-000000000002','#2PYL','New sources ended',
 (now() AT TIME ZONE 'Europe/Vienna')::date-4,(now() AT TIME ZONE 'Europe/Vienna')::date-1,
 '[{"metric":"rankedAttacks","minimum":1},{"metric":"homeAttacks","minimum":1},{"metric":"clanGamesPoints","minimum":1000},{"metric":"qualificationPolicy","minimum":{"requiredCategories":[],"minimumOptionalCategories":2,"bonus":{"baseTickets":4,"cap":2,"extraCategories":true,"performance":[]}}}]');
INSERT INTO private.cwl_grind_battle_roster_points
 SELECT 'f4240000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days'+i*interval '1 hour',true,1 FROM generate_series(0,2) i;
INSERT INTO private.cwl_grind_battle_observations(clan_id,source_clash_tag,player_tag,battle_at,mode,stars,destruction,opponent_tag)
 VALUES('f4240000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days'+interval '30 minutes','RANKED',3,100,''),
 ('f4240000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days'+interval '90 minutes','HOME_VILLAGE',2,90,'');
INSERT INTO private.cwl_grind_games_deltas VALUES('f4240000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days',now()-interval '2 days'+interval '1 hour',1000,1);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4240000-0000-4000-8000-000000000002';id uuid:='f4240000-0000-4000-8000-000000000003';r jsonb;o jsonb;d date:=(now() AT TIME ZONE 'Europe/Vienna')::date;
BEGIN
 r:=public.cwl_activity_manage(c,'capabilities');
 IF r->>'battleAvailable'<>'true' OR r->>'gamesAvailable'<>'true' THEN RAISE EXCEPTION 'source opt-in missing';END IF;
 r:=public.cwl_activity_manage(c,'create','f4240000-0000-4000-8000-000000000004',NULL,'New future',d+1,d+7,'[{"metric":"homeAttacks","minimum":100}]','{}');
 IF r#>>'{rules,0,metric}'<>'homeAttacks' THEN RAISE EXCEPTION 'metric create';END IF;
 r:=public.cwl_activity_manage(c,'read',id);
 IF r->>'ready'<>'true' OR r->>'qualified'<>'1' OR r->>'totalTickets'<>'5' OR r#>>'{rows,0,evidence,rankedAttacks,value}'<>'1' OR r#>>'{rows,0,evidence,homeAttacks,value}'<>'1' OR r#>>'{rows,0,evidence,clanGamesPoints,value}'<>'1000' THEN RAISE EXCEPTION 'source pool mismatch %',r;END IF;
 o:=public.cwl_activity_manage(c,'draw',id,1,p_witness=>r->>'witness');
 IF o#>>'{official,winner,tag}'<>'#G9QL' OR o#>>'{official,pool,0,tickets}'<>'5' THEN RAISE EXCEPTION 'source draw mismatch';END IF;
 IF public.cwl_activity_manage(c,'read',id)->'official' IS DISTINCT FROM o->'official' THEN RAISE EXCEPTION 'draw replay mismatch';END IF;
END $test$;
RESET ROLE;
ROLLBACK;
