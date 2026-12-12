BEGIN;
DO $test$
BEGIN
 IF private.cwl_grind_vienna_minute('2026-12-11 08:00')<>'2026-12-11 07:00Z'::timestamptz OR private.cwl_grind_vienna_minute('2026-12-24 20:00')<>'2026-12-24 19:00Z'::timestamptz THEN RAISE EXCEPTION 'Vienna conversion'; END IF;
 BEGIN PERFORM private.cwl_grind_vienna_minute('2027-03-28 02:30'); RAISE EXCEPTION 'accepted gap'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'ambiguous_activity_time' THEN RAISE;END IF; END;
 BEGIN PERFORM private.cwl_grind_vienna_minute('2027-10-31 02:30'); RAISE EXCEPTION 'accepted fold'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'ambiguous_activity_time' THEN RAISE;END IF; END;
 IF has_function_privilege('anon','private.cwl_grind_donation_window_timed(uuid,text,timestamptz,timestamptz)','execute') OR has_function_privilege('authenticated','private.cwl_grind_donation_window_timed(uuid,text,timestamptz,timestamptz)','execute') THEN RAISE EXCEPTION 'private evidence exposed'; END IF;
END $test$;
INSERT INTO auth.users(id,email) VALUES('f4210000-0000-4000-8000-000000000001','timed-fixture@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4210000-0000-4000-8000-000000000002','Timed fixture','#2PYL','f4210000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('f4210000-0000-4000-8000-000000000002','#2PYL','#G9QL','2026-12-10 00:00Z','2026-12-25 00:00Z','2026-12-25 00:00Z','2026-12-10 00:00Z',true);
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
 SELECT 'f4210000-0000-4000-8000-000000000002','#2PYL','#G9QL',v.at::timestamptz,v.delta,v.lo::timestamptz FROM (VALUES
 ('2026-12-11 06:30Z',1000,'2026-12-11 06:00Z'),
 ('2026-12-11 07:15Z',500,'2026-12-11 06:45Z'),
 ('2026-12-11 07:45Z',200,'2026-12-11 07:15Z'),
 ('2026-12-24 18:45Z',300,'2026-12-24 18:15Z'),
 ('2026-12-24 19:15Z',900,'2026-12-24 18:45Z'),
 ('2026-12-24 19:45Z',800,'2026-12-24 19:15Z')) v(at,delta,lo);
DO $test$
DECLARE r record; p jsonb;c uuid:='f4210000-0000-4000-8000-000000000002';lo timestamptz:='2026-12-11 07:00Z';hi timestamptz:='2026-12-24 19:00Z';
BEGIN
 SELECT * INTO r FROM private.cwl_grind_donation_window_timed(c,'#2PYL',lo,hi);
 IF r.amount<>500 OR r.ambiguous<>2 THEN RAISE EXCEPTION 'timed donation mismatch %',r; END IF;
 SELECT * INTO r FROM private.cwl_grind_donation_window(c,'#2PYL','2026-12-11','2026-12-24');
 IF r.amount<>3700 THEN RAISE EXCEPTION 'legacy period changed %',r; END IF;
 p:=private.cwl_activity_evidence_timed(c,'#2PYL',lo,hi);
 IF p#>>'{0,evidence,donations,value}'<>'500' THEN RAISE EXCEPTION 'timed evidence mismatch %',p; END IF;
 IF EXISTS(SELECT 1 FROM private.cwl_grind_donation_window_timed(c,'#2PYL',hi,lo)) THEN RAISE EXCEPTION 'reverse range';END IF;
 IF private.cwl_grind_battle_progress_timed(c,'#2PYL','#G9QL',lo,hi)->'evidence'<>'{}'::jsonb THEN RAISE EXCEPTION 'fabricated battle';END IF;
 IF private.cwl_grind_games_progress_timed(c,'#2PYL','#G9QL',lo,hi)->'evidence'<>'{}'::jsonb THEN RAISE EXCEPTION 'fabricated games';END IF;
 INSERT INTO private.cwl_grind_games_deltas VALUES
  (c,'#2PYL','#G9QL',lo-interval '5 minutes',lo,700,1),
  (c,'#2PYL','#G9QL',lo,lo+interval '10 minutes',4000,1),
  (c,'#2PYL','#G9QL',hi-interval '10 minutes',hi,800,1);
 IF private.cwl_grind_games_progress_timed(c,'#2PYL','#G9QL',lo,hi)#>>'{evidence,clanGamesPoints,value}' IS DISTINCT FROM '4000' THEN RAISE EXCEPTION 'games boundaries';END IF;
 PERFORM private.cwl_activity_raid_context_timed(c,'#2PYL',lo,hi,p);
 PERFORM private.cwl_activity_new_sources_context_timed(c,'#2PYL',lo,hi,p,true,true);
END $test$;
ROLLBACK;
