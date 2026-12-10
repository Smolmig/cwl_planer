BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4300000-0000-4000-8000-000000000001','replacement-owner@example.invalid'),('f4300000-0000-4000-8000-000000000009','replacement-other@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4300000-0000-4000-8000-000000000001"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4300000-0000-4000-8000-000000000002','Review fixture','#2PYL','f4300000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('f4300000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '5 days',now(),now(),now()-interval '5 days',true);
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
 VALUES('f4300000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days',1000,now()-interval '2 days 30 minutes');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules,decisions)
 VALUES('f4300000-0000-4000-8000-000000000003','f4300000-0000-4000-8000-000000000002','#2PYL','Review fixture',
 (now() AT TIME ZONE 'Europe/Vienna')::date-4,(now() AT TIME ZONE 'Europe/Vienna')::date-1,'[{"metric":"donations","minimum":500}]','{}');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 SELECT 'f4300000-0000-4000-8000-000000000002','#2PYL',tag,now()-interval '5 days',now(),now(),now()-interval '5 days',true FROM unnest(ARRAY['#8PYL','#Q9QL']) tag;
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
 SELECT 'f4300000-0000-4000-8000-000000000002','#2PYL',tag,now()-interval '2 days',1000,now()-interval '2 days 30 minutes' FROM unnest(ARRAY['#8PYL','#Q9QL']) tag;
DO $test$
DECLARE p jsonb:='{"winner":{"tag":"A","tickets":4,"groupKey":"P"},"pool":[{"tag":"A","tickets":4,"groupKey":"P"},{"tag":"B","tickets":3,"groupKey":"P"},{"tag":"C","tickets":7}]}'::jsonb; n jsonb; actor uuid:='f4300000-0000-4000-8000-000000000001';
BEGIN
 n:=private.cwl_grind_next_draw(p,actor,'declined');
 IF n->'pool' IS DISTINCT FROM '[{"tag":"C","tickets":7}]'::jsonb OR n#>>'{winner,tag}' IS DISTINCT FROM 'C' OR (n->>'ticket')::int NOT BETWEEN 0 AND 6 THEN RAISE EXCEPTION 'weighted person exclusion failed';END IF;
 BEGIN PERFORM private.cwl_grind_next_draw(n,actor,'unclaimed');RAISE EXCEPTION 'empty pool accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'winner_replacement_pool_empty' THEN RAISE;END IF;END;
 IF has_function_privilege('authenticated','private.cwl_grind_next_draw(jsonb,uuid,text)','execute') OR has_function_privilege('anon','private.cwl_grind_next_draw(jsonb,uuid,text)','execute') THEN RAISE EXCEPTION 'private helper exposed';END IF;
END $test$;
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4300000-0000-4000-8000-000000000002'; a uuid:='f4300000-0000-4000-8000-000000000003'; r jsonb; receipt jsonb; hist jsonb; rev bigint; oldtag text; firsttag text; pub uuid; original_public jsonb; projection jsonb;
BEGIN
 r:=public.cwl_activity_manage(c,'read',a);
 r:=public.cwl_activity_manage(c,'draw',a,1,p_witness=>r->>'witness');
 receipt:=r->'official';rev:=(r->>'revision')::bigint;oldtag:=receipt#>>'{winner,tag}';
 pub:=(public.cwl_grind_publication_manage(c,a,'publish')->>'publicId')::uuid;
 original_public:=public.cwl_grind_public_read(pub);
 IF jsonb_array_length(receipt->'pool')<>3 THEN RAISE EXCEPTION 'fixture pool wrong';END IF;
 BEGIN PERFORM public.cwl_activity_manage(c,'replace_winner',a,rev,p_title=>'unclaimed');RAISE EXCEPTION 'replacement without review';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'winner_replacement_not_pending' THEN RAISE;END IF;END;
 r:=public.cwl_activity_manage(c,'review_winner',a,rev,p_discord=>false);rev:=(r->>'revision')::bigint;
 BEGIN PERFORM public.cwl_activity_manage(c,'close_unawarded',a,rev,p_title=>'unclaimed');RAISE EXCEPTION 'premature closure';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'winner_replacement_pool_not_empty' THEN RAISE;END IF;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4300000-0000-4000-8000-000000000009"}',true);
 BEGIN PERFORM public.cwl_activity_manage(c,'replace_winner',a,rev,p_title=>'unclaimed');RAISE EXCEPTION 'outsider allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4300000-0000-4000-8000-000000000001"}',true);
 r:=public.cwl_activity_manage(c,'replace_winner',a,rev,p_title=>'unclaimed');hist:=r->'replacementDraws';firsttag:=hist#>>'{0,winner,tag}';
 IF r->'official' IS DISTINCT FROM receipt OR jsonb_array_length(hist)<>1 OR firsttag=oldtag OR jsonb_array_length(hist#>'{0,pool}')<>2 OR r#>>'{winnerReview,status}' IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'replacement state wrong';END IF;
 BEGIN PERFORM public.cwl_activity_manage(c,'replace_winner',a,rev,p_title=>'unclaimed');RAISE EXCEPTION 'stale replacement allowed';EXCEPTION WHEN serialization_failure THEN NULL;END;
 r:=public.cwl_activity_manage(c,'review_winner',a,(r->>'revision')::bigint,p_discord=>false);
 r:=public.cwl_activity_manage(c,'replace_winner',a,(r->>'revision')::bigint,p_title=>'declined');
 IF r->'official' IS DISTINCT FROM receipt OR r#>'{replacementDraws,0}' IS DISTINCT FROM hist->0 OR jsonb_array_length(r->'replacementDraws')<>2 OR r#>>'{replacementDraws,1,winner,tag}' IN (oldtag,firsttag) THEN RAISE EXCEPTION 'history mutated or winner repeated';END IF;
 r:=public.cwl_activity_manage(c,'review_winner',a,(r->>'revision')::bigint,p_discord=>false);rev:=(r->>'revision')::bigint;
 BEGIN PERFORM public.cwl_activity_manage(c,'replace_winner',a,rev,p_title=>'unclaimed');RAISE EXCEPTION 'empty replacement pool allowed';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'winner_replacement_pool_empty' THEN RAISE;END IF;END;
 r:=public.cwl_activity_manage(c,'close_unawarded',a,rev,p_title=>'unclaimed');hist:=r->'replacementDraws';
 IF r#>>'{winnerReview,status}' IS DISTINCT FROM 'unawarded' THEN RAISE EXCEPTION 'closure missing';END IF;
 BEGIN PERFORM public.cwl_activity_manage(c,'review_winner',a,(r->>'revision')::bigint,p_discord=>true);RAISE EXCEPTION 'closed prize reopened';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'winner_review_not_pending' THEN RAISE;END IF;END;
 BEGIN PERFORM public.cwl_activity_manage(c,'replace_winner',a,(r->>'revision')::bigint,p_title=>'declined');RAISE EXCEPTION 'closed prize replaced';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'winner_replacement_not_pending' THEN RAISE;END IF;END;
 r:=public.cwl_activity_manage(c,'read',a);
 IF r->'official' IS DISTINCT FROM receipt OR r->'replacementDraws' IS DISTINCT FROM hist OR r#>>'{winnerReview,status}' IS DISTINCT FROM 'unawarded' THEN RAISE EXCEPTION 'read did not preserve history';END IF;
 projection:=public.cwl_grind_public_read(pub);
 IF projection->'official' IS DISTINCT FROM original_public->'official' OR projection->>'prizeStatus' IS DISTINCT FROM 'unawarded' OR jsonb_array_length(projection->'replacementDraws')<>2 OR jsonb_array_length(projection#>'{replacementDraws,1,pool}')<>1 OR projection#>'{replacementDraws,0}' ? 'reason' OR projection#>'{replacementDraws,0}' ? 'drawnBy' THEN RAISE EXCEPTION 'public replacement projection invalid';END IF;
END $test$;
RESET ROLE;
ROLLBACK;
