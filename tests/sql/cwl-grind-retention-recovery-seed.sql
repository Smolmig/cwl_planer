BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4491000-0000-4000-8000-000000000001','retention-recovery-owner@example.invalid'),('f4491000-0000-4000-8000-000000000009','retention-recovery-other@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4491000-0000-4000-8000-000000000001"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4491000-0000-4000-8000-000000000002','Handover fixture','#2PYL','f4491000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('f4491000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '12 days',now(),now(),now()-interval '12 days',true);
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
 VALUES('f4491000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '10 days',1000,now()-interval '10 days 30 minutes');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules,decisions)
 VALUES('f4491000-0000-4000-8000-000000000003','f4491000-0000-4000-8000-000000000002','#2PYL','Handover fixture',
 (now() AT TIME ZONE 'Europe/Vienna')::date-11,(now() AT TIME ZONE 'Europe/Vienna')::date-9,'[{"metric":"donations","minimum":500}]','{}');
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4491000-0000-4000-8000-000000000002'; a uuid:='f4491000-0000-4000-8000-000000000003'; r jsonb; receipt jsonb; rev bigint;
BEGIN
 IF public.cwl_activity_manage(c,'capabilities')->>'handoverAvailable' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'missing handover capability'; END IF;
 r:=public.cwl_activity_manage(c,'read',a);
 r:=public.cwl_activity_manage(c,'draw',a,1,p_witness=>r->>'witness');
 receipt:=r->'official';rev:=(r->>'revision')::bigint;
 BEGIN PERFORM public.cwl_grind_confirm_handover(c,a,rev,true);RAISE EXCEPTION 'pending handover accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'handover_not_ready' THEN RAISE;END IF;END;
 r:=public.cwl_activity_manage(c,'review_winner',a,rev,p_discord=>true);rev:=(r->>'revision')::bigint;
 BEGIN PERFORM public.cwl_grind_confirm_handover(c,a,rev,false);RAISE EXCEPTION 'confirmation bypass';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'handover_not_ready' THEN RAISE;END IF;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4491000-0000-4000-8000-000000000009"}',true);
 BEGIN PERFORM public.cwl_grind_confirm_handover(c,a,rev,true);RAISE EXCEPTION 'outsider allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4491000-0000-4000-8000-000000000001"}',true);
 r:=public.cwl_grind_confirm_handover(c,a,rev,true);
 IF r->'official' IS DISTINCT FROM receipt OR r#>>'{winnerReview,status}'<>'confirmed' OR r#>>'{winnerReview,handedWinner}'<>receipt#>>'{winner,tag}' OR r#>>'{winnerReview,handedAt}' IS NULL OR (r->>'revision')::bigint<>rev+1 THEN RAISE EXCEPTION 'handover mismatch %',r;END IF;
 r:=public.cwl_activity_manage(c,'read',a);
 IF r#>>'{winnerReview,handedWinner}' IS DISTINCT FROM receipt#>>'{winner,tag}' OR r#>>'{winnerReview,handedAt}' IS NULL THEN RAISE EXCEPTION 'handover missing after refresh'; END IF;
 BEGIN PERFORM public.cwl_grind_confirm_handover(c,a,rev,true);RAISE EXCEPTION 'stale revision accepted';EXCEPTION WHEN serialization_failure THEN NULL;END;
 BEGIN PERFORM public.cwl_grind_confirm_handover(c,a,rev+1,true);RAISE EXCEPTION 'repeat handover accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'handover_not_ready' THEN RAISE;END IF;END;
 PERFORM public.cwl_grind_publication_manage(c,a,'publish');
END $test$;
RESET ROLE;
-- Synthetic clock shift only in disposable CI: exercise a completed handover older than 72h.
UPDATE public.cwl_activity_campaigns
 SET official=official||jsonb_build_object('drawnAt',now()-interval '8 days'),
 winner_review=winner_review||jsonb_build_object('reviewedAt',now()-interval '8 days','handedAt',now()-interval '8 days')
 WHERE id='f4491000-0000-4000-8000-000000000003';
INSERT INTO private.cwl_grind_donation_samples VALUES
 ('f4491000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '10 days',now()-interval '10 days',1000,1);
INSERT INTO private.cwl_grind_battle_poll_observations(clan_id,source_clash_tag,player_tag,observed_at,quality,normalized_count,accepted_count)
 VALUES('f4491000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '10 days','clean',0,0);
INSERT INTO private.cwl_grind_battle_response_coverage VALUES
 ('f4491000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '10 days',now()-interval '10 days',now()-interval '10 days',0,0,NULL,NULL,false);

DO $test$ BEGIN
 IF has_function_privilege('anon','public.cwl_grind_confirm_handover(uuid,uuid,bigint,boolean)','execute') OR has_function_privilege('service_role','public.cwl_grind_confirm_handover(uuid,uuid,bigint,boolean)','execute') THEN RAISE EXCEPTION 'handover ACL';END IF;
END $test$;
COMMIT;
