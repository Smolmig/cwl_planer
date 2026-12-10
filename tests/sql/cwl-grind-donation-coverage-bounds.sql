BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4430000-0000-4000-8000-000000000001','bounds-fixture@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4430000-0000-4000-8000-000000000002','Bounds fixture','#2PYL','f4430000-0000-4000-8000-000000000001');
-- Fixed Tuesday avoids the diagnostic's deliberately conservative Monday
-- reset guard. All data below is synthetic, rollback-only, never production.
DO $test$
DECLARE c uuid:='f4430000-0000-4000-8000-000000000002'; lo timestamptz:='2026-12-08 10:00:00+00'; hi timestamptz:=lo+interval '20 minutes'; p text:='#G9QL'; r jsonb;
BEGIN
 INSERT INTO private.cwl_grind_donation_samples(clan_id,source_clash_tag,player_tag,read_started,recorded_at,counter,visit_number)
 SELECT c,'#2PYL',p,lo+i*interval '5 minutes',lo+i*interval '5 minutes'+interval '1 second',100+greatest(i,0)*5,1 FROM generate_series(-1,5) i;
 r:=private.cwl_grind_donation_bounds(c,'#2PYL',p,lo,hi);
 IF r->>'reason'<>'bounded_observations' OR (r->>'candidateUpperBound')::int<>20 OR (r->>'sampleLowerBound')::int<>15 THEN RAISE EXCEPTION 'bounds mismatch %',r;END IF;
 UPDATE private.cwl_grind_donation_samples SET counter=100 WHERE clan_id=c;
 r:=private.cwl_grind_donation_bounds(c,'#2PYL',p,lo,hi);
 IF r->>'candidateUpperBound'<>'0' THEN RAISE EXCEPTION 'unchanged counter %',r;END IF;
 UPDATE private.cwl_grind_donation_samples SET counter=NULL WHERE clan_id=c AND read_started=lo+interval '5 minutes';
 r:=private.cwl_grind_donation_bounds(c,'#2PYL',p,lo,hi);
 IF r->>'reason'<>'missing_counter' OR r->'candidateUpperBound'<>'null'::jsonb THEN RAISE EXCEPTION 'missing value accepted %',r;END IF;
 UPDATE private.cwl_grind_donation_samples SET counter=100 WHERE clan_id=c;
 UPDATE private.cwl_grind_donation_samples SET counter=1 WHERE clan_id=c AND read_started=lo+interval '10 minutes';
 IF private.cwl_grind_donation_bounds(c,'#2PYL',p,lo,hi)->>'reason'<>'counter_reset' THEN RAISE EXCEPTION 'reset not detected';END IF;
 UPDATE private.cwl_grind_donation_samples SET counter=100,visit_number=2 WHERE clan_id=c AND read_started=lo+interval '10 minutes';
 IF private.cwl_grind_donation_bounds(c,'#2PYL',p,lo,hi)->>'reason'<>'membership_change' THEN RAISE EXCEPTION 'visit not detected';END IF;
 UPDATE private.cwl_grind_donation_samples SET visit_number=1 WHERE clan_id=c;
 INSERT INTO private.cwl_grind_battle_roster_points(clan_id,source_clash_tag,player_tag,observed_at,is_present,visit_number) VALUES(c,'#2PYL',p,lo+interval '10 minutes',false,1);
 IF private.cwl_grind_donation_bounds(c,'#2PYL',p,lo,hi)->>'reason'<>'membership_change' THEN RAISE EXCEPTION 'absence not detected';END IF;
 DELETE FROM private.cwl_grind_battle_roster_points WHERE clan_id=c;
 DELETE FROM private.cwl_grind_donation_samples WHERE clan_id=c AND read_started>=lo AND read_started<hi;
 IF private.cwl_grind_donation_bounds(c,'#2PYL',p,lo,hi)->>'reason'<>'observation_gap' THEN RAISE EXCEPTION 'gap not detected';END IF;
 DELETE FROM private.cwl_grind_donation_samples WHERE clan_id=c AND read_started>=hi;
 IF private.cwl_grind_donation_bounds(c,'#2PYL',p,lo,hi)->>'reason'<>'missing_closing_sample' THEN RAISE EXCEPTION 'closing missing';END IF;
 IF private.cwl_grind_donation_bounds(c,'#2PYL','#Q9QL',lo,hi)->>'reason'<>'missing_baseline' THEN RAISE EXCEPTION 'missing baseline';END IF;
 IF private.cwl_grind_donation_bounds(c,'#8PYL',p,lo,hi)->>'reason'<>'invalid_or_unfinished' THEN RAISE EXCEPTION 'tenant guard';END IF;
END $test$;
DO $test$ BEGIN
 IF has_function_privilege('authenticated','private.cwl_grind_donation_bounds(uuid,text,text,timestamptz,timestamptz)','execute') OR has_function_privilege('anon','private.cwl_grind_donation_bounds(uuid,text,text,timestamptz,timestamptz)','execute') THEN RAISE EXCEPTION 'diagnostic exposed';END IF;
END $test$;
ROLLBACK;
