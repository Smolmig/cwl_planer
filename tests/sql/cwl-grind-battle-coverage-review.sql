BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4440000-0000-4000-8000-000000000001','log-review-fixture@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4440000-0000-4000-8000-000000000002','Log review fixture','#2PYL','f4440000-0000-4000-8000-000000000001');
DO $test$
DECLARE c uuid:='f4440000-0000-4000-8000-000000000002'; p text:='#G9QL';
 lo timestamptz:='2026-12-08 10:00:00+00'; hi timestamptz:=lo+interval '20 minutes'; r jsonb;
BEGIN
 IF private.cwl_grind_battle_coverage_review(c,'#2PYL',p,lo,hi)->>'reason'<>'no_polls' THEN RAISE EXCEPTION 'missing poll history';END IF;
 INSERT INTO private.cwl_grind_battle_poll_observations(clan_id,source_clash_tag,player_tag,observed_at,quality,normalized_count,accepted_count)
 VALUES(c,'#2PYL',p,lo+interval '10 minutes 2 seconds','clean',0,0),(c,'#2PYL',p,hi+interval '1 minute 2 seconds','clean',0,0);
 INSERT INTO private.cwl_grind_battle_response_coverage(clan_id,source_clash_tag,player_tag,observed_at,read_started,received_at,raw_count,timed_count,oldest_at,newest_at,paged)
 VALUES(c,'#2PYL',p,lo+interval '10 minutes 2 seconds',lo+interval '10 minutes',lo+interval '10 minutes 1 second',10,10,lo-interval '1 minute',lo+interval '9 minutes',false),
 (c,'#2PYL',p,hi+interval '1 minute 2 seconds',hi+interval '1 minute',hi+interval '1 minute 1 second',10,10,lo+interval '9 minutes',hi,false);
 r:=private.cwl_grind_battle_coverage_review(c,'#2PYL',p,lo,hi);
 IF r->>'reason'<>'observed_log_chain' OR (r->>'uncoveredSeconds')::numeric<>0 THEN RAISE EXCEPTION 'overlapping chain %',r;END IF;
 UPDATE private.cwl_grind_battle_response_coverage SET oldest_at=lo+interval '11 minutes' WHERE clan_id=c AND observed_at>hi;
 r:=private.cwl_grind_battle_coverage_review(c,'#2PYL',p,lo,hi);
 IF r->>'reason'<>'log_window_gap' OR (r->>'uncoveredSeconds')::numeric<60 THEN RAISE EXCEPTION 'log gap %',r;END IF;
 UPDATE private.cwl_grind_battle_response_coverage SET oldest_at=lo+interval '9 minutes',paged=true WHERE clan_id=c AND observed_at>hi;
 IF private.cwl_grind_battle_coverage_review(c,'#2PYL',p,lo,hi)->>'reason'<>'missing_closing_poll' THEN RAISE EXCEPTION 'paged poll used';END IF;
 UPDATE private.cwl_grind_battle_response_coverage SET paged=false WHERE clan_id=c;
 UPDATE private.cwl_grind_battle_poll_observations SET quality='partial' WHERE clan_id=c AND observed_at>hi;
 IF private.cwl_grind_battle_coverage_review(c,'#2PYL',p,lo,hi)->>'reason'<>'missing_closing_poll' THEN RAISE EXCEPTION 'partial poll used';END IF;
 UPDATE private.cwl_grind_battle_poll_observations SET quality='clean' WHERE clan_id=c;
 INSERT INTO private.cwl_grind_battle_observations(clan_id,source_clash_tag,player_tag,battle_at,mode,stars,destruction,opponent_tag)
 VALUES(c,'#2PYL',p,lo+interval '5 minutes','HOME_VILLAGE',3,100,'');
 IF private.cwl_grind_battle_coverage_review(c,'#2PYL',p,lo,hi)->>'reason'<>'membership_unresolved' THEN RAISE EXCEPTION 'unscoped attack ignored';END IF;
 INSERT INTO private.cwl_grind_battle_observations(clan_id,source_clash_tag,player_tag,battle_at,mode,stars,destruction,opponent_tag)
 VALUES(c,'#2PYL',p,lo+interval '5 minutes','HOME_VILLAGE',2,90,'');
 IF private.cwl_grind_battle_coverage_review(c,'#2PYL',p,lo,hi)->>'reason'<>'battle_conflict' THEN RAISE EXCEPTION 'conflict ignored';END IF;
 UPDATE private.cwl_grind_battle_response_coverage SET raw_count=0,timed_count=0,oldest_at=NULL,newest_at=NULL WHERE clan_id=c;
 IF private.cwl_grind_battle_coverage_review(c,'#2PYL',p,lo,hi)->>'reason'<>'no_usable_polls' THEN RAISE EXCEPTION 'empty logs inferred complete';END IF;
 IF private.cwl_grind_battle_coverage_review(c,'#8PYL',p,lo,hi)->>'reason'<>'invalid_or_unfinished' THEN RAISE EXCEPTION 'tenant guard';END IF;
END $test$;
DO $test$ BEGIN
 IF has_function_privilege('authenticated','private.cwl_grind_battle_coverage_review(uuid,text,text,timestamptz,timestamptz)','execute') OR has_function_privilege('anon','private.cwl_grind_battle_coverage_review(uuid,text,text,timestamptz,timestamptz)','execute') THEN RAISE EXCEPTION 'diagnostic exposed';END IF;
END $test$;
ROLLBACK;
