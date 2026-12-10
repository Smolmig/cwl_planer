-- Synthetic, rollback-only retention executor validation.
BEGIN;
DO $test$
DECLARE c uuid:='f4490000-0000-4000-8000-000000000002';
 owner uuid:='f4490000-0000-4000-8000-000000000001';
 event_id uuid:='f4490000-0000-4000-8000-000000000003';
 lo timestamptz:=now()-interval '10 days';
 hi timestamptz:=now()-interval '9 days';
 r jsonb; before_event jsonb; before_runs bigint;
 overlap_id uuid:='f4490000-0000-4000-8000-000000000004';
BEGIN
 INSERT INTO auth.users(id,email) VALUES(owner,'retention-executor@example.invalid');
 INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id)
 VALUES(c,'Retention executor fixture','#2PYL',owner);
 INSERT INTO public.cwl_activity_campaigns
 (id,clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules,empty_closure)
 VALUES(event_id,c,'#2PYL','Completed fixture',
 (lo AT TIME ZONE 'Europe/Vienna')::date,
 (hi AT TIME ZONE 'Europe/Vienna')::date,lo,hi,
 '[{"metric":"donations","minimum":100}]',
 jsonb_build_object('pool','[]'::jsonb,'closedAt',hi+interval '1 hour','unknown',0,'qualified',0));
 INSERT INTO private.cwl_grind_donation_samples
 VALUES(c,'#2PYL','#G9QL',lo,lo,100,1),
 (c,'#2PYL','#Q9QL',lo,lo,200,1),
 (c,'#2PYL','#G9QL',now()-interval '1 hour',now()-interval '1 hour',120,1),
 (c,'#2PYL','#G9QL',lo-interval '2 days',lo-interval '2 days',95,1);
 INSERT INTO private.cwl_grind_battle_poll_observations
 (clan_id,source_clash_tag,player_tag,observed_at,quality,normalized_count,accepted_count)
 VALUES(c,'#2PYL','#G9QL',hi+interval '2 hours','clean',0,0),
 (c,'#2PYL','#Q9QL',hi+interval '2 hours','clean',0,0);
 INSERT INTO private.cwl_grind_battle_response_coverage
 VALUES(c,'#2PYL','#G9QL',hi+interval '2 hours',hi+interval '2 hours',hi+interval '2 hours',0,0,NULL,NULL,false),
 (c,'#2PYL','#Q9QL',hi+interval '2 hours',hi+interval '2 hours',hi+interval '2 hours',0,0,NULL,NULL,false);

 r:=private.cwl_grind_retention_execute(true,100);
 IF r->>'status'<>'preview' OR r#>>'{candidates,donationSamples}'<>'2'
 OR r#>>'{candidates,battlePolls}'<>'2'
 OR r#>>'{candidates,rawResponseMetadata}'<>'2' THEN
  RAISE EXCEPTION 'dry-run preview mismatch: %',r;
 END IF;
 IF (SELECT count(*) FROM private.cwl_grind_donation_samples WHERE clan_id=c)<>4 THEN
  RAISE EXCEPTION 'dry run mutated samples';
 END IF;
 BEGIN
  PERFORM private.cwl_grind_retention_execute(false,100);
  RAISE EXCEPTION 'disabled executor accepted destructive call';
 EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM<>'retention_disabled' THEN RAISE;END IF;
 END;
 IF (SELECT count(*) FROM private.cwl_grind_retention_runs WHERE dry_run=false)<>0 THEN
  RAISE EXCEPTION 'disabled executor wrote destructive log';
 END IF;
 IF private.cwl_grind_retention_execute(true,1)#>>'{candidates,donationSamples}' IS NULL THEN
  RAISE EXCEPTION 'limit preview empty';
 END IF;
 IF (SELECT count(*) FROM private.cwl_grind_battle_response_coverage WHERE clan_id=c)<>2 THEN
  RAISE EXCEPTION 'child prematurely deleted';
 END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) x
  WHERE has_function_privilege(x,'private.cwl_grind_retention_execute(boolean,integer,timestamptz)','execute')) THEN
  RAISE EXCEPTION 'executor exposed';
 END IF;

 SELECT count(*) INTO before_runs FROM private.cwl_grind_retention_runs;
 IF private.cwl_grind_retention_tick()->>'status'<>'disabled' OR (SELECT count(*) FROM private.cwl_grind_retention_runs)<>before_runs THEN RAISE EXCEPTION 'disabled scheduler changed data'; END IF;
 SELECT to_jsonb(a) INTO before_event FROM public.cwl_activity_campaigns a WHERE id=event_id;
 -- Explicitly enable only inside a transaction which rolls back.
 UPDATE private.cwl_grind_retention_config SET enabled=true WHERE singleton=true;
 INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules)
 VALUES(overlap_id,c,'#2PYL','Overlapping open fixture',(lo AT TIME ZONE 'Europe/Vienna')::date,(hi AT TIME ZONE 'Europe/Vienna')::date,lo,hi,'[{"metric":"donations","minimum":100}]');
 r:=private.cwl_grind_retention_tick();
 IF (r->>'deleted')::int<>0 THEN RAISE EXCEPTION 'overlapping open event lost evidence %',r; END IF;
 DELETE FROM public.cwl_activity_campaigns WHERE id=overlap_id;
 r:=private.cwl_grind_retention_execute(false,1);
 IF (r->>'deleted')::int<>1 OR (SELECT count(*) FROM private.cwl_grind_donation_samples WHERE clan_id=c)<>3 THEN RAISE EXCEPTION 'batch must not delete all players at same timestamp: %',r; END IF;
 r:=private.cwl_grind_retention_execute(false,1);
 IF (r->>'deleted')::int<>1 THEN RAISE EXCEPTION 'second player lost %',r; END IF;
 r:=private.cwl_grind_retention_execute(false,1);
 IF (r->>'deleted')::int<>2 OR (SELECT count(*) FROM private.cwl_grind_battle_response_coverage WHERE clan_id=c)<>1 THEN RAISE EXCEPTION 'battle child key mismatch %',r; END IF;
 r:=private.cwl_grind_retention_execute(false,100);
 IF r->>'status'<>'completed' OR (r->>'deleted')::int<>2 THEN
  RAISE EXCEPTION 'unexpected deletion accounting: %',r;
 END IF;
 IF (SELECT count(*) FROM private.cwl_grind_donation_samples WHERE clan_id=c)<>2
 OR EXISTS(SELECT 1 FROM private.cwl_grind_battle_poll_observations WHERE clan_id=c)
 OR EXISTS(SELECT 1 FROM private.cwl_grind_battle_response_coverage WHERE clan_id=c) THEN
  RAISE EXCEPTION 'wrong rows kept or removed';
 END IF;
 IF (SELECT to_jsonb(a) FROM public.cwl_activity_campaigns a WHERE id=event_id) IS DISTINCT FROM before_event THEN
  RAISE EXCEPTION 'campaign receipt removed';
 END IF;
 SELECT count(*) INTO before_runs FROM private.cwl_grind_retention_runs;
 r:=private.cwl_grind_retention_tick();
 IF (r->>'deleted')::int<>0 OR (r->>'limit')::int<>500 THEN RAISE EXCEPTION 'non-idempotent execute or wrong scheduled limit %',r; END IF;
 IF (SELECT count(*) FROM private.cwl_grind_retention_runs)<>before_runs THEN RAISE EXCEPTION 'no-op scheduled execution added audit rows'; END IF;
END $test$;
ROLLBACK;
