BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4460000-0000-4000-8000-000000000001','confirmed-owner@example.invalid'),('f4460000-0000-4000-8000-000000000009','confirmed-other@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4460000-0000-4000-8000-000000000001"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4460000-0000-4000-8000-000000000002','Confirmed fixture','#2PYL','f4460000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 SELECT 'f4460000-0000-4000-8000-000000000002','#2PYL',tag,now()-interval '5 days',now(),now(),now()-interval '5 days',true FROM unnest(ARRAY['#G9QL','#Q9QL']) tag;
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
 VALUES('f4460000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days',100,now()-interval '2 days 1 hour');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules)
 SELECT 'f4460000-0000-4000-8000-000000000003','f4460000-0000-4000-8000-000000000002','#2PYL','Confirmed ended',
 ((now()-interval '3 days') AT TIME ZONE 'Europe/Vienna')::date,((now()-interval '1 day') AT TIME ZONE 'Europe/Vienna')::date,
 now()-interval '3 days',now()-interval '1 day','[{"metric":"donations","minimum":100},{"metric":"qualificationPolicy","minimum":{"unit":"goal","requiredCategories":[],"minimumOptionalCategories":1,"bonus":{"baseTickets":2,"cap":1,"extraCategories":false,"performance":[{"metric":"donations","minimum":200}]}}}]';
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4460000-0000-4000-8000-000000000002'; a uuid:='f4460000-0000-4000-8000-000000000003'; r jsonb; o jsonb;
BEGIN
 r:=public.cwl_activity_manage(c,'read',a);
 -- A second fixture has only manually qualified tickets, not verified evidence.
 -- Guard is checked independently in the rollback-only fixture below.
 IF r->>'unknown'<>'1' OR r->>'qualified'<>'1' OR r->>'pendingBonus'<>'1' OR r->>'totalTickets'<>'2' THEN RAISE EXCEPTION 'fixture mismatch %',r;END IF;
 BEGIN PERFORM public.cwl_grind_confirmed_review(c,a,1,r->>'witness',false);RAISE EXCEPTION 'confirmation bypass';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'confirmed_review_not_ready' THEN RAISE;END IF;END;
 BEGIN PERFORM public.cwl_grind_confirmed_review(c,a,1,'wrong',true);RAISE EXCEPTION 'stale witness';EXCEPTION WHEN serialization_failure THEN NULL;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4460000-0000-4000-8000-000000000009"}',true);
 BEGIN PERFORM public.cwl_grind_confirmed_review(c,a,1,r->>'witness',true);RAISE EXCEPTION 'outsider allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4460000-0000-4000-8000-000000000001"}',true);
 o:=public.cwl_grind_confirmed_review(c,a,1,r->>'witness',true);
 IF o->>'unknown'<>'0' OR o->>'qualified'<>'1' OR o->>'pendingBonus'<>'0' OR o->>'totalTickets'<>'2' OR o->'official'<>'null'::jsonb OR o->>'ready'<>'true' OR o#>>'{confirmedReview,excludedUnproven}'<>'1' OR o#>>'{confirmedReview,confirmedBonusOnly}'<>'1' THEN RAISE EXCEPTION 'review mismatch %',o;END IF;
 BEGIN PERFORM public.cwl_grind_confirmed_review(c,a,1,r->>'witness',true);RAISE EXCEPTION 'stale revision accepted';EXCEPTION WHEN serialization_failure THEN NULL;END;
END $test$;
RESET ROLE;
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules,decisions)
 SELECT 'f4460000-0000-4000-8000-000000000004',clan_id,clan_tag,'Manual only',start_date,end_date,start_at,end_at,
 '[{"metric":"donations","minimum":999999}]','{"#G9QL":{"resolution":"qualify","note":"Fixture manual review"}}' FROM public.cwl_activity_campaigns WHERE id='f4460000-0000-4000-8000-000000000003';
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4460000-0000-4000-8000-000000000002'; a uuid:='f4460000-0000-4000-8000-000000000004'; r jsonb;
BEGIN
 r:=public.cwl_activity_manage(c,'read',a);
 IF r->>'qualified'<>'1' OR r->>'unknown'<>'1' THEN RAISE EXCEPTION 'manual pool fixture %',r;END IF;
 BEGIN PERFORM public.cwl_grind_confirmed_review(c,a,1,r->>'witness',true);RAISE EXCEPTION 'manual-only pool accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'confirmed_review_not_ready' THEN RAISE;END IF;END;
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF (SELECT count(*) FROM private.cwl_grind_confirmed_reviews WHERE campaign_id='f4460000-0000-4000-8000-000000000003' AND jsonb_array_length(affected)=2)<>1 THEN RAISE EXCEPTION 'audit missing';END IF;
 IF has_table_privilege('authenticated','private.cwl_grind_confirmed_reviews','select') OR has_function_privilege('anon','public.cwl_grind_confirmed_review(uuid,uuid,bigint,text,boolean)','execute') THEN RAISE EXCEPTION 'review ACL';END IF;
END $test$;
ROLLBACK;
