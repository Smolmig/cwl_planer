BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4280000-0000-4000-8000-000000000001','winner-owner@example.invalid'),('f4280000-0000-4000-8000-000000000009','winner-other@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4280000-0000-4000-8000-000000000001"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4280000-0000-4000-8000-000000000002','Review fixture','#2PYL','f4280000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('f4280000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '5 days',now(),now(),now()-interval '5 days',true);
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
 VALUES('f4280000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days',1000,now()-interval '2 days 30 minutes');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules,decisions)
 VALUES('f4280000-0000-4000-8000-000000000003','f4280000-0000-4000-8000-000000000002','#2PYL','Review fixture',
 (now() AT TIME ZONE 'Europe/Vienna')::date-4,(now() AT TIME ZONE 'Europe/Vienna')::date-1,'[{"metric":"donations","minimum":500}]','{}');
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4280000-0000-4000-8000-000000000002'; a uuid:='f4280000-0000-4000-8000-000000000003'; p uuid; r jsonb; receipt jsonb; rev bigint; projection jsonb;
BEGIN
 BEGIN PERFORM public.cwl_activity_manage(c,'review_winner',a,1,p_discord=>true);RAISE EXCEPTION 'review before draw';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'winner_review_not_pending' THEN RAISE;END IF;END;
 r:=public.cwl_activity_manage(c,'read',a);
 r:=public.cwl_activity_manage(c,'draw',a,1,p_witness=>r->>'witness');
 receipt:=r->'official';rev:=(r->>'revision')::bigint;
 IF r#>>'{winnerReview,status}' IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'draw not pending';END IF;
 p:=(public.cwl_grind_publication_manage(c,a,'publish')->>'publicId')::uuid;
 projection:=public.cwl_grind_public_read(p);
 IF projection->>'prizeStatus' IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'public status missing';END IF;
 BEGIN PERFORM public.cwl_activity_manage(c,'review_winner',a,rev-1,p_discord=>true);RAISE EXCEPTION 'stale review';EXCEPTION WHEN serialization_failure THEN NULL;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4280000-0000-4000-8000-000000000009"}',true);
 BEGIN PERFORM public.cwl_activity_manage(c,'review_winner',a,rev,p_discord=>true);RAISE EXCEPTION 'outsider allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4280000-0000-4000-8000-000000000001"}',true);
 r:=public.cwl_activity_manage(c,'review_winner',a,rev,p_discord=>false);
 IF r#>>'{winnerReview,status}' IS DISTINCT FROM 'not_confirmed' OR r->'official' IS DISTINCT FROM receipt THEN RAISE EXCEPTION 'rejection mutated draw';END IF;
 IF public.cwl_grind_public_read(p) IS DISTINCT FROM projection THEN RAISE EXCEPTION 'private verdict exposed';END IF;
 r:=public.cwl_activity_manage(c,'review_winner',a,(r->>'revision')::bigint,p_discord=>true);
 IF r#>>'{winnerReview,status}' IS DISTINCT FROM 'confirmed' OR r->'official' IS DISTINCT FROM receipt THEN RAISE EXCEPTION 'confirmation mutated draw';END IF;
 IF public.cwl_grind_public_read(p) IS DISTINCT FROM projection||'{"prizeStatus":"confirmed"}'::jsonb THEN RAISE EXCEPTION 'public status mismatch';END IF;
 BEGIN PERFORM public.cwl_activity_manage(c,'review_winner',a,(r->>'revision')::bigint,p_discord=>false);RAISE EXCEPTION 'confirmed review overwritten';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'winner_review_not_pending' THEN RAISE;END IF;END;
 r:=public.cwl_activity_manage(c,'draw',a,1);
 IF r->'official' IS DISTINCT FROM receipt OR r#>>'{winnerReview,status}' IS DISTINCT FROM 'confirmed' THEN RAISE EXCEPTION 'repeat draw changed receipt or review';END IF;
 PERFORM set_config('test.winner_review_public_id',p::text,true);
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$ BEGIN
 IF public.cwl_grind_public_read(current_setting('test.winner_review_public_id')::uuid)->>'prizeStatus' IS DISTINCT FROM 'confirmed' THEN RAISE EXCEPTION 'anonymous handover missing';END IF;
 IF has_function_privilege('anon','public.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean)','execute') THEN RAISE EXCEPTION 'anon review capability';END IF;
END $test$;
RESET ROLE;
ROLLBACK;
