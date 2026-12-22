-- Isolated regression, never run on production.
BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4221200-0000-4000-8000-000000000001','gaps@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id)
 VALUES('f4221200-0000-4000-8000-000000000002','Games gap','#2PYL','f4221200-0000-4000-8000-000000000001');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules)
 VALUES('f4221200-0000-4000-8000-000000000003','f4221200-0000-4000-8000-000000000002','#2PYL','Games gap',
 (now() AT TIME ZONE 'Europe/Vienna')::date-3,(now() AT TIME ZONE 'Europe/Vienna')::date+1,
 now()-interval '3 days',now()+interval '1 day','[{"metric":"clanGamesPoints","minimum":4000}]');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('f4221200-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '4 days',now(),now(),now()-interval '4 days',true);
INSERT INTO private.cwl_grind_games_baseline VALUES
 ('f4221200-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '48 hours',400000,1);
SET LOCAL ROLE service_role;
DO $test$
DECLARE c uuid:='f4221200-0000-4000-8000-000000000002'; r jsonb;
BEGIN
 r:=private.cwl_record_grind_games_counter(c,'#2PYL','#G9QL',now(),404400);
 IF r->>'delta' IS DISTINCT FROM '4400' THEN RAISE EXCEPTION '48h %',r; END IF;
 r:=private.cwl_record_grind_games_counter(c,'#2PYL','#G9QL',now(),404400);
 IF r->>'status' IS DISTINCT FROM 'duplicate_or_old' THEN RAISE EXCEPTION 'duplicate %',r; END IF;
END $test$;
RESET ROLE;
DO $test$
DECLARE a uuid:='f4221200-0000-4000-8000-000000000003'; r jsonb;
BEGIN
 INSERT INTO private.cwl_grind_player_exceptions VALUES(a,'#Q9QL','#8PYL',now()-interval '49 hours',true);
 INSERT INTO private.cwl_grind_exception_facts
 SELECT a,'profile',h::text,'v',jsonb_build_object('present',p,'games',g,'donations',d),now()-h*interval '1 hour',now()-h*interval '1 hour'
 FROM (VALUES (55,true,300000,0),(48,true,400000,10),(47,true,400150,15),
 (30,true,NULL,20),(0,true,404400,40)) v(h,p,g,d);
 r:=private.cwl_grind_exception_metrics(a,now()+interval '1 second');
 IF r->>'clanGamesPoints' IS DISTINCT FROM '4400' OR r->>'donations' IS DISTINCT FROM '5'
 THEN RAISE EXCEPTION 'exception %',r; END IF;
 INSERT INTO private.cwl_grind_exception_facts VALUES(a,'profile','absence','v','{"present":false}',now()-interval '12 hours',now()-interval '12 hours');
 r:=private.cwl_grind_exception_metrics(a,now()+interval '1 second');
 IF r->>'clanGamesPoints' IS DISTINCT FROM '150' THEN RAISE EXCEPTION 'absence %',r; END IF;
 DELETE FROM private.cwl_grind_exception_facts WHERE campaign_id=a AND identity='absence';
 INSERT INTO private.cwl_grind_games_deltas VALUES
 ('f4221200-0000-4000-8000-000000000002','#2PYL','#Q9QL',now()-interval '48 hours',now()-interval '47 hours',150,1);
 r:=private.cwl_grind_exception_metrics(a,now()+interval '1 second');
 IF r->>'clanGamesPoints' IS DISTINCT FROM '4250' THEN RAISE EXCEPTION 'overlap %',r; END IF;
 UPDATE private.cwl_grind_player_exceptions SET enabled=false WHERE campaign_id=a;
 IF private.cwl_grind_exception_metrics(a,now()+interval '1 second') ? 'clanGamesPoints' THEN RAISE EXCEPTION 'disabled'; END IF;
END $test$;
ROLLBACK;
