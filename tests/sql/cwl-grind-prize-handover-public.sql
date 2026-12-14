BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4451000-0000-4000-8000-000000000001','handover-owner@example.invalid'),('f4451000-0000-4000-8000-000000000009','handover-other@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4451000-0000-4000-8000-000000000001"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4451000-0000-4000-8000-000000000002','Handover fixture','#2PYL','f4451000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('f4451000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '5 days',now(),now(),now()-interval '5 days',true);
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
 VALUES('f4451000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days',1000,now()-interval '2 days 30 minutes');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules,decisions)
 VALUES('f4451000-0000-4000-8000-000000000003','f4451000-0000-4000-8000-000000000002','#2PYL','Handover fixture',
 (now() AT TIME ZONE 'Europe/Vienna')::date-4,(now() AT TIME ZONE 'Europe/Vienna')::date-1,'[{"metric":"donations","minimum":500}]','{}');
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4451000-0000-4000-8000-000000000002'; a uuid:='f4451000-0000-4000-8000-000000000003'; r jsonb; receipt jsonb; rev bigint; public_id uuid; published jsonb;
BEGIN
 IF public.cwl_activity_manage(c,'capabilities')->>'handoverAvailable' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'missing handover capability'; END IF;
 public_id:=(public.cwl_grind_publication_manage(c,a,'publish')->>'publicId')::uuid;
 r:=public.cwl_activity_manage(c,'read',a);
 r:=public.cwl_activity_manage(c,'draw',a,1,p_witness=>r->>'witness');
 receipt:=r->'official';rev:=(r->>'revision')::bigint;
 PERFORM public.cwl_grind_publication_manage(c,a,'refresh');
 IF public.cwl_grind_public_read(public_id)->>'prizeHandedAt' IS NOT NULL THEN RAISE EXCEPTION 'premature delivery';END IF;
 BEGIN PERFORM public.cwl_grind_confirm_handover(c,a,rev,true);RAISE EXCEPTION 'pending handover accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'handover_not_ready' THEN RAISE;END IF;END;
 r:=public.cwl_activity_manage(c,'review_winner',a,rev,p_discord=>true);rev:=(r->>'revision')::bigint;
 BEGIN PERFORM public.cwl_grind_confirm_handover(c,a,rev,false);RAISE EXCEPTION 'confirmation bypass';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'handover_not_ready' THEN RAISE;END IF;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4451000-0000-4000-8000-000000000009"}',true);
 BEGIN PERFORM public.cwl_grind_confirm_handover(c,a,rev,true);RAISE EXCEPTION 'outsider allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4451000-0000-4000-8000-000000000001"}',true);
 published:=public.cwl_grind_public_read(public_id);
 IF published->>'prizeStatus'<>'confirmed' OR published->>'prizeHandedAt' IS NOT NULL THEN RAISE EXCEPTION 'discord confirmation misrepresented';END IF;
 r:=public.cwl_grind_confirm_handover(c,a,rev,true);
 published:=public.cwl_grind_public_read(public_id);
 IF published->>'prizeHandedAt' IS NULL OR published ? 'handedBy' OR published ? 'handedWinner' OR published->'official' IS NULL THEN RAISE EXCEPTION 'public delivery projection missing or leaking';END IF;
 IF r->'official' IS DISTINCT FROM receipt OR r#>>'{winnerReview,status}'<>'confirmed' OR r#>>'{winnerReview,handedWinner}'<>receipt#>>'{winner,tag}' OR r#>>'{winnerReview,handedAt}' IS NULL OR (r->>'revision')::bigint<>rev+1 THEN RAISE EXCEPTION 'handover mismatch %',r;END IF;
 r:=public.cwl_activity_manage(c,'read',a);
 IF r#>>'{winnerReview,handedWinner}' IS DISTINCT FROM receipt#>>'{winner,tag}' OR r#>>'{winnerReview,handedAt}' IS NULL THEN RAISE EXCEPTION 'handover missing after refresh'; END IF;
 BEGIN PERFORM public.cwl_grind_confirm_handover(c,a,rev,true);RAISE EXCEPTION 'stale revision accepted';EXCEPTION WHEN serialization_failure THEN NULL;END;
 BEGIN PERFORM public.cwl_grind_confirm_handover(c,a,rev+1,true);RAISE EXCEPTION 'repeat handover accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'handover_not_ready' THEN RAISE;END IF;END;
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF has_function_privilege('anon','public.cwl_grind_confirm_handover(uuid,uuid,bigint,boolean)','execute') OR has_function_privilege('service_role','public.cwl_grind_confirm_handover(uuid,uuid,bigint,boolean)','execute') THEN RAISE EXCEPTION 'handover ACL';END IF;
END $test$;
ROLLBACK;
