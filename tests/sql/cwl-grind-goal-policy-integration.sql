BEGIN;
UPDATE private.cwl_grind_battle_control SET enabled=true,home_goals_enabled=true WHERE singleton;
INSERT INTO auth.users(id,email) VALUES('f4370000-0000-4000-8000-000000000001','goal-policy-fixture@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4370000-0000-4000-8000-000000000001"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4370000-0000-4000-8000-000000000002','Goal policy fixture','#2PYL','f4370000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('f4370000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '5 days',now(),now(),now()-interval '5 days',true);
INSERT INTO private.cwl_grind_battle_roster_points
 SELECT 'f4370000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days'+i*interval '1 hour',true,1 FROM generate_series(0,2) i;
INSERT INTO private.cwl_grind_battle_observations(clan_id,source_clash_tag,player_tag,battle_at,mode,stars,destruction,opponent_tag)
 VALUES('f4370000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days'+interval '30 minutes','HOME_VILLAGE',2,90,'');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules)
 SELECT 'f4370000-0000-4000-8000-000000000003','f4370000-0000-4000-8000-000000000002','#2PYL','Goal ended',
 ((now()-interval '3 days') AT TIME ZONE 'Europe/Vienna')::date,((now()-interval '1 day') AT TIME ZONE 'Europe/Vienna')::date,
 now()-interval '3 days',now()-interval '1 day','[{"metric":"homeAttacks","minimum":1},{"metric":"homeStars","minimum":2},{"metric":"homeTriples","minimum":1},{"metric":"qualificationPolicy","minimum":{"unit":"goal","requiredCategories":[],"minimumOptionalCategories":2}}]';
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4370000-0000-4000-8000-000000000002'; a uuid:='f4370000-0000-4000-8000-000000000003'; future uuid:='f4370000-0000-4000-8000-000000000004'; r jsonb; o jsonb; p uuid;
 lo timestamp:=date_trunc('minute',now() AT TIME ZONE 'Europe/Vienna')+interval '2 hours'; hi timestamp:=lo+interval '2 hours';
 rules jsonb:='[{"metric":"homeAttacks","minimum":1},{"metric":"homeStars","minimum":2},{"metric":"homeTriples","minimum":1},{"metric":"qualificationPolicy","minimum":{"unit":"goal","requiredCategories":[],"minimumOptionalCategories":2}}]';
BEGIN
 r:=public.cwl_activity_manage_timed(c,'create',future,NULL,'Future goals',lo::date,hi::date,rules,'{}',lo,hi);
 IF r->'rules' IS DISTINCT FROM rules OR r#>>'{qualificationPolicy,unit}' IS DISTINCT FROM 'goal' THEN RAISE EXCEPTION 'goal policy create mismatch %',r;END IF;
 r:=public.cwl_activity_manage_timed(c,'save',future,1,'Future goals edited',lo::date,hi::date,rules,'{}',lo,hi);
 IF r->>'revision'<>'2' OR r->'rules' IS DISTINCT FROM rules THEN RAISE EXCEPTION 'goal policy save mismatch';END IF;
 r:=public.cwl_activity_manage(c,'read',a);
 IF r->>'qualified'<>'1' OR r->>'totalTickets'<>'1' OR r->>'ready'<>'true' OR r#>>'{rows,0,qualification,optionalMet}'<>'2' THEN RAISE EXCEPTION 'two distinct goals should qualify %',r;END IF;
 p:=(public.cwl_grind_publication_manage(c,a,'publish')->>'publicId')::uuid;
 IF public.cwl_grind_public_read(p)#>>'{qualificationPolicy,unit}' IS DISTINCT FROM 'goal' OR public.cwl_grind_public_read(p)#>>'{participants,0,qualification,optionalMet}'<>'2' THEN RAISE EXCEPTION 'public goal projection';END IF;
 o:=public.cwl_activity_manage(c,'draw',a,1,p_witness=>r->>'witness');
 IF o#>>'{official,winner,tag}' IS DISTINCT FROM '#G9QL' OR o#>>'{official,pool,0,tickets}'<>'1' THEN RAISE EXCEPTION 'goal receipt wrong';END IF;
 IF public.cwl_activity_manage(c,'read',a)->'official' IS DISTINCT FROM o->'official' THEN RAISE EXCEPTION 'goal receipt changed';END IF;
END $test$;
RESET ROLE;
ROLLBACK;
