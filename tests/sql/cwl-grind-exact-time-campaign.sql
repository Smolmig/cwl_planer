BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4210000-0000-4000-8000-000000000011','timed-owner@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4210000-0000-4000-8000-000000000011"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4210000-0000-4000-8000-000000000012','Timed owner fixture','#2PYL','f4210000-0000-4000-8000-000000000011');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('f4210000-0000-4000-8000-000000000012','#2PYL','#G9QL',now()-interval '3 days',now(),now(),now()-interval '3 days',true);
-- Seed a historical exact window for deterministic real evaluator tests. Never production.
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules)
 SELECT 'f4210000-0000-4000-8000-000000000014','f4210000-0000-4000-8000-000000000012','#2PYL','Ended',
 ((now()-interval '2 days') AT TIME ZONE 'Europe/Vienna')::date,((now()-interval '1 day') AT TIME ZONE 'Europe/Vienna')::date,
 now()-interval '2 days',now()-interval '1 day','[{"metric":"donations","minimum":100}]';
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
 VALUES('f4210000-0000-4000-8000-000000000012','#2PYL','#G9QL',now()-interval '2 days 1 hour',500,now()-interval '2 days 2 hours'),
 ('f4210000-0000-4000-8000-000000000012','#2PYL','#G9QL',now()-interval '2 days'+interval '10 minutes',900,now()-interval '2 days 10 minutes'),
 ('f4210000-0000-4000-8000-000000000012','#2PYL','#G9QL',now()-interval '1 day 2 hours',200,now()-interval '1 day 3 hours'),
 ('f4210000-0000-4000-8000-000000000012','#2PYL','#G9QL',now()-interval '1 day'+interval '10 minutes',900,now()-interval '1 day 10 minutes');
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4210000-0000-4000-8000-000000000012';a uuid:='f4210000-0000-4000-8000-000000000013';b uuid:='f4210000-0000-4000-8000-000000000014';
 lo timestamp:=date_trunc('minute',(now() AT TIME ZONE 'Europe/Vienna')+interval '2 hours');
 hi timestamp:=lo+interval '2 hours';r jsonb;p uuid; rules jsonb:='[{"metric":"donations","minimum":100}]';
BEGIN
 IF public.cwl_activity_manage(c,'capabilities')->>'timedAvailable'<>'true' THEN RAISE EXCEPTION 'missing capability';END IF;
 r:=public.cwl_activity_manage_timed(c,'create',a,NULL,'Future',lo::date,hi::date,rules,'{}',lo,hi);
 IF r->>'started'<>'false' OR r->>'ready'<>'false' OR (r->>'startAt')::timestamptz<>(lo AT TIME ZONE 'Europe/Vienna') THEN RAISE EXCEPTION 'future creation %',r;END IF;
 r:=public.cwl_activity_manage_timed(c,'save',a,1,'Future edited',lo::date,hi::date,rules,'{}',lo+interval '1 minute',hi);
 IF r->>'revision'<>'2' THEN RAISE EXCEPTION 'future edit';END IF;
 BEGIN PERFORM public.cwl_activity_manage(c,'draw',a,2,p_witness=>r->>'witness');RAISE EXCEPTION 'early draw';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'activity_draw_not_ready' THEN RAISE;END IF;END;
 r:=public.cwl_activity_manage(c,'read',b);
 IF r#>>'{rows,0,checks,0,value}'<>'200' OR r->>'ended'<>'true' OR r->>'ready'<>'true' THEN RAISE EXCEPTION 'ended evidence %',r;END IF;
 p:=(public.cwl_grind_publication_manage(c,b,'publish')->>'publicId')::uuid;
 IF public.cwl_grind_public_read(p)->>'startAt' IS NULL OR public.cwl_grind_public_read(p)#>>'{participants,0,checks,0,value}'<>'200' THEN RAISE EXCEPTION 'public bounds';END IF;
 r:=public.cwl_activity_manage(c,'draw',b,1,p_witness=>r->>'witness');
 IF r#>>'{official,startAt}' IS NULL THEN RAISE EXCEPTION 'missing exact receipt';END IF;
END $test$;
RESET ROLE;
DO $test$
BEGIN
 IF has_function_privilege('anon','public.cwl_activity_manage_timed(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,timestamp,timestamp)','execute')
 OR has_function_privilege('authenticated','private.cwl_activity_manage_internal_timed(uuid,uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean,timestamptz,timestamptz)','execute')
 THEN RAISE EXCEPTION 'timed evaluator exposed';END IF;
END $test$;
ROLLBACK;
