BEGIN;
INSERT INTO auth.users(id,email) VALUES('f3550000-0000-4000-8000-000000000011','flex-owner@example.invalid'),('f3550000-0000-4000-8000-000000000013','flex-other@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f3550000-0000-4000-8000-000000000011"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f3550000-0000-4000-8000-000000000012','Flex fixture','#2PYL','f3550000-0000-4000-8000-000000000011');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
SELECT 'f3550000-0000-4000-8000-000000000012','#2PYL',t,now()-interval '10 days',now(),now(),now()-interval '10 days',true FROM unnest(array['#8PYL','#Q9QL','#G9QL']) t;
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
VALUES('f3550000-0000-4000-8000-000000000012','#2PYL','#8PYL',now()-interval '3 days',1000,now()-interval '3 days 30 minutes'),
('f3550000-0000-4000-8000-000000000012','#2PYL','#Q9QL',now()-interval '3 days',500,now()-interval '3 days 30 minutes'),
('f3550000-0000-4000-8000-000000000012','#2PYL','#G9QL',now()-interval '3 days',100,now()-interval '3 days 30 minutes');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules)
VALUES('f3550000-0000-4000-8000-000000000014','f3550000-0000-4000-8000-000000000012','#2PYL','Flex fixture',
 (now() at time zone 'Europe/Vienna')::date-7,(now() at time zone 'Europe/Vienna')::date-1,
 '[{"metric":"donations","minimum":500},{"metric":"qualificationPolicy","minimum":{"requiredCategories":[],"minimumOptionalCategories":1,"bonus":{"baseTickets":4,"cap":2,"extraCategories":false,"performance":[{"metric":"donations","minimum":1000}]}}},{"metric":"onePerPerson","minimum":true}]');
DO $test$
DECLARE p jsonb:='[{"tag":"#8PYL","tickets":4},{"tag":"#Q9QL","tickets":6}]';
BEGIN
 IF private.cwl_grind_ticket_owner(p,0)->>'tag'<>'#8PYL' OR private.cwl_grind_ticket_owner(p,3)->>'tag'<>'#8PYL'
 OR private.cwl_grind_ticket_owner(p,4)->>'tag'<>'#Q9QL' OR private.cwl_grind_ticket_owner(p,9)->>'tag'<>'#Q9QL'
 THEN RAISE EXCEPTION 'weighted ticket boundaries';END IF;
 BEGIN PERFORM private.cwl_grind_ticket_owner(p,10);RAISE EXCEPTION 'unexpected ticket';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'invalid_grind_ticket' THEN RAISE;END IF;END;
END $test$;
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules)
VALUES('f3550000-0000-4000-8000-000000000017','f3550000-0000-4000-8000-000000000012','#2PYL','Legacy CWL fixture',
 (now() at time zone 'Europe/Vienna')::date-7,(now() at time zone 'Europe/Vienna')::date-1,
 '[{"metric":"cwlStars","minimum":3}]');
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f3550000-0000-4000-8000-000000000012';id uuid:='f3550000-0000-4000-8000-000000000014';t date:=(now() at time zone 'Europe/Vienna')::date;r jsonb;s jsonb;o jsonb;blocked boolean;
BEGIN
 r:=public.cwl_activity_manage(c,'read',id);
 IF r->>'qualified'<>'2' OR r->>'totalTickets'<>'9' OR r->>'pendingBonus'<>'1' OR r->>'unknown'<>'1' OR r->>'ready'<>'false' THEN RAISE EXCEPTION 'wrong initial weighted pool %',r;END IF;
 -- Primary account #Q9QL owns only its own four tickets, not the secondary's five.
 PERFORM public.cwl_activity_member_manage(c,'link',p_player=>'#8PYL',p_primary=>'#Q9QL');
 r:=public.cwl_activity_manage(c,'read',id);
 IF r->>'qualified'<>'1' OR r->>'totalTickets'<>'4' OR r#>>'{pool,0,tag}'<>'#Q9QL' OR r->>'pendingBonus'<>'1' THEN RAISE EXCEPTION 'merged or lost person weighting %',r;END IF;
 blocked:=false;BEGIN PERFORM public.cwl_activity_manage(c,'draw',id,1,p_witness=>r->>'witness');EXCEPTION WHEN OTHERS THEN blocked:=true;END;
 IF NOT blocked THEN RAISE EXCEPTION 'unresolved pool allowed draw';END IF;
 s:=public.cwl_activity_manage(c,'save',id,1,'Flex fixture',t-7,t-1,r->'rules','{"#G9QL":{"resolution":"exclude","note":"Reviewed missing qualification"},"#Q9QL":{"bonusConfirmedOnly":true,"note":"Only confirmed tickets"}}');
 IF s->>'ready'<>'true' OR s->>'totalTickets'<>'4' OR s->>'pendingBonus'<>'0' THEN RAISE EXCEPTION 'review mismatch %',s;END IF;
 o:=public.cwl_activity_manage(c,'draw',id,2,p_witness=>s->>'witness');
 IF o#>>'{official,winner,tag}'<>'#Q9QL' OR (o#>>'{official,ticket}')::int NOT BETWEEN 0 AND 3 OR o#>>'{official,pool,0,tickets}'<>'4' THEN RAISE EXCEPTION 'weighted official wrong %',o;END IF;
 r:=public.cwl_activity_manage(c,'draw',id,2,p_witness=>s->>'witness');
 IF r->'official' IS DISTINCT FROM o->'official' THEN RAISE EXCEPTION 'retry changed result';END IF;
 -- Previously saved campaigns still accept an unchanged rules array and
 -- preserve their old evaluation; no retroactive cancellation or rewrite.
 r:=public.cwl_activity_manage(c,'read','f3550000-0000-4000-8000-000000000017');
 IF r#>>'{rules,0,metric}'<>'cwlStars' THEN RAISE EXCEPTION 'legacy CWL lost';END IF;
 s:=public.cwl_activity_manage(c,'save','f3550000-0000-4000-8000-000000000017',1,'Legacy CWL fixture',t-7,t-1,r->'rules','{}');
 IF s->'rules' IS DISTINCT FROM r->'rules' THEN RAISE EXCEPTION 'legacy CWL rewritten';END IF;
 -- CWL is a separate raffle. Reject new CWL criteria in either mode.
 FOR s IN SELECT value FROM jsonb_array_elements('[{"metric":"cwlStars","minimum":3},{"metric":"cwlAttacks","minimum":2},{"metric":"cwlTriples","minimum":1}]') LOOP
  BEGIN PERFORM public.cwl_activity_manage(c,'create','f3550000-0000-4000-8000-000000000016',NULL,'Forbidden CWL',t+1,t+14,jsonb_build_array(s),'{}');
   RAISE EXCEPTION 'unexpected create';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'cwl_separate_raffle' THEN RAISE;END IF;END;
  BEGIN PERFORM public.cwl_activity_manage(c,'create','f3550000-0000-4000-8000-000000000016',NULL,'Forbidden flexible CWL',t+1,t+14,
   jsonb_build_array(s,'{"metric":"qualificationPolicy","minimum":{"requiredCategories":[],"minimumOptionalCategories":1}}'::jsonb),'{}');
   RAISE EXCEPTION 'unexpected create';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'cwl_separate_raffle' THEN RAISE;END IF;END;
 END LOOP;
 r:=public.cwl_activity_manage(c,'create','f3550000-0000-4000-8000-000000000016',NULL,'Normal CW allowed',t+1,t+14,'[{"metric":"cwStars","minimum":6}]','{}');
 IF r#>>'{rules,0,metric}'<>'cwStars' THEN RAISE EXCEPTION 'normal CW unavailable';END IF;
 BEGIN PERFORM public.cwl_activity_manage(c,'save','f3550000-0000-4000-8000-000000000016',1,'Normal CW allowed',t+1,t+14,'[{"metric":"cwStars","minimum":6},{"metric":"cwlStars","minimum":3}]','{}');
 RAISE EXCEPTION 'unexpected save';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'cwl_separate_raffle' THEN RAISE;END IF;END;
 -- Unknown sources cannot be activated by policy metadata.
 BEGIN PERFORM public.cwl_activity_manage(c,'create','f3550000-0000-4000-8000-000000000015',NULL,'Forbidden source',t+1,t+14,
 '[{"metric":"homeAttacks","minimum":50},{"metric":"qualificationPolicy","minimum":{"requiredCategories":[],"minimumOptionalCategories":1}}]','{}');
 RAISE EXCEPTION 'unexpected create';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'activity_metric_not_available' THEN RAISE;END IF;END;
END $test$;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f3550000-0000-4000-8000-000000000013"}',true);
DO $test$ BEGIN
 BEGIN PERFORM public.cwl_activity_manage('f3550000-0000-4000-8000-000000000012','read','f3550000-0000-4000-8000-000000000014');
 RAISE EXCEPTION 'outsider allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $test$;
RESET ROLE;
ROLLBACK;
