BEGIN;
DO $test$
DECLARE c uuid:='f4280000-0000-4000-8000-000000000002'; owner uuid:='f4280000-0000-4000-8000-000000000001'; a uuid:='f4280000-0000-4000-8000-000000000003'; b uuid:='f4280000-0000-4000-8000-000000000004'; at_time timestamptz:=now(); lo timestamptz:=now()-interval '10 days'; hi timestamptz:=now()-interval '9 days'; before jsonb; r jsonb;
BEGIN
 before:=private.cwl_grind_retention_preview(at_time);
 INSERT INTO auth.users(id,email) VALUES(owner,'retention-fixture@example.invalid');
 INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES(c,'Retention fixture','#2PYL',owner);
 INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules,empty_closure)
 VALUES(a,c,'#2PYL','Finalized fixture',(lo AT TIME ZONE 'Europe/Vienna')::date,(hi AT TIME ZONE 'Europe/Vienna')::date,lo,hi,'[{"metric":"donations","minimum":100}]',
 jsonb_build_object('pool','[]'::jsonb,'closedAt',hi+interval '1 hour','unknown',0,'qualified',0));
 INSERT INTO private.cwl_grind_donation_samples VALUES(c,'#2PYL','#G9QL',lo,lo,100,1),(c,'#2PYL','#G9QL',lo-interval '1 day',lo-interval '1 day',99,1),(c,'#2PYL','#G9QL',at_time-interval '1 hour',at_time-interval '1 hour',120,1);
 INSERT INTO private.cwl_grind_battle_poll_observations(clan_id,source_clash_tag,player_tag,observed_at,quality,normalized_count,accepted_count) VALUES(c,'#2PYL','#G9QL',hi+interval '2 hours','clean',0,0);
 INSERT INTO private.cwl_grind_battle_response_coverage VALUES(c,'#2PYL','#G9QL',hi+interval '2 hours',hi+interval '2 hours',hi+interval '2 hours',0,0,NULL,NULL,false);
 r:=private.cwl_grind_retention_preview(at_time);
 IF (r#>>'{sources,donationSamples,candidates}')::int<>(before#>>'{sources,donationSamples,candidates}')::int+1
 OR (r#>>'{sources,donationSamples,orphanNeedsReview}')::int<>(before#>>'{sources,donationSamples,orphanNeedsReview}')::int+1
 OR (r#>>'{sources,donationSamples,recent}')::int<>(before#>>'{sources,donationSamples,recent}')::int+1
 OR (r#>>'{sources,battlePolls,candidates}')::int<>(before#>>'{sources,battlePolls,candidates}')::int+1
 OR (r#>>'{sources,rawResponseMetadata,candidates}')::int<>(before#>>'{sources,rawResponseMetadata,candidates}')::int+1 THEN RAISE EXCEPTION 'retention preview mismatch %',r;END IF;
 INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules)
 VALUES(b,c,'#2PYL','Open overlapping fixture',(lo AT TIME ZONE 'Europe/Vienna')::date,(hi AT TIME ZONE 'Europe/Vienna')::date,lo,hi,'[{"metric":"donations","minimum":100}]');
 r:=private.cwl_grind_retention_preview(at_time);
 IF (r#>>'{sources,donationSamples,protectedEvent}')::int<>(before#>>'{sources,donationSamples,protectedEvent}')::int+1
 OR (r#>>'{sources,battlePolls,protectedEvent}')::int<>(before#>>'{sources,battlePolls,protectedEvent}')::int+1
 OR (r#>>'{sources,rawResponseMetadata,candidates}')::int<>(before#>>'{sources,rawResponseMetadata,candidates}')::int THEN RAISE EXCEPTION 'overlap not protected %',r;END IF;
 UPDATE public.cwl_activity_campaigns SET official='{"winner":{"tag":"#G9QL"}}',winner_review=jsonb_build_object('status','confirmed','reviewedAt',hi+interval '1 hour') WHERE id=b;
 r:=private.cwl_grind_retention_preview(at_time);
 IF (r#>>'{sources,donationSamples,protectedEvent}')::int<>(before#>>'{sources,donationSamples,protectedEvent}')::int+1 THEN RAISE EXCEPTION 'Discord confirmation mistaken for delivery';END IF;
 UPDATE public.cwl_activity_campaigns SET official=jsonb_build_object('winner',jsonb_build_object('tag','#G9QL'),'drawnAt',hi+interval '30 minutes'),
 winner_review=jsonb_build_object('status','confirmed','reviewedAt',hi+interval '1 hour','handedAt',hi+interval '2 hours','handedBy',owner,'handedWinner','#Q9QL') WHERE id=b;
 r:=private.cwl_grind_retention_preview(at_time);
 IF (r#>>'{sources,donationSamples,protectedEvent}')::int<>(before#>>'{sources,donationSamples,protectedEvent}')::int+1 THEN RAISE EXCEPTION 'wrong winner handover accepted';END IF;
 UPDATE public.cwl_activity_campaigns SET winner_review=winner_review||jsonb_build_object('handedWinner','#G9QL') WHERE id=b;
 r:=private.cwl_grind_retention_preview(at_time);
 IF (r#>>'{sources,donationSamples,candidates}')::int<>(before#>>'{sources,donationSamples,candidates}')::int+1 THEN RAISE EXCEPTION 'valid delivered prize not eligible';END IF;
 UPDATE public.cwl_activity_campaigns SET winner_review=jsonb_build_object('status','unawarded','reviewedAt',at_time-interval '2 days') WHERE id=b;
 r:=private.cwl_grind_retention_preview(at_time);
 IF (r#>>'{sources,donationSamples,protectedEvent}')::int<>(before#>>'{sources,donationSamples,protectedEvent}')::int+1 THEN RAISE EXCEPTION 'grace not protected';END IF;
 UPDATE public.cwl_activity_campaigns SET winner_review=jsonb_build_object('status','unawarded','reviewedAt',hi+interval '1 hour') WHERE id=b;
 r:=private.cwl_grind_retention_preview(at_time);
 IF (r#>>'{sources,donationSamples,candidates}')::int<>(before#>>'{sources,donationSamples,candidates}')::int+1 THEN RAISE EXCEPTION 'finalized overlap not eligible';END IF;
 IF (SELECT count(*) FROM private.cwl_grind_donation_samples WHERE clan_id=c)<>3 OR (SELECT count(*) FROM private.cwl_grind_battle_response_coverage WHERE clan_id=c)<>1 THEN RAISE EXCEPTION 'preview mutated data';END IF;
 IF private.cwl_grind_retention_preview(at_time+interval '1 day')->>'status'<>'invalid_time' THEN RAISE EXCEPTION 'future cutoff accepted';END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) x WHERE has_function_privilege(x,'private.cwl_grind_retention_preview(timestamptz)','execute')) THEN RAISE EXCEPTION 'preview exposed';END IF;
END $test$;
ROLLBACK;
