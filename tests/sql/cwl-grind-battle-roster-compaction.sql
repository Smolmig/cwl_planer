BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4200000-0000-4000-8000-000000000001','roster-compaction@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
 ('f4200000-0000-4000-8000-000000000002','Compact fixture','#2PYL','f4200000-0000-4000-8000-000000000001'),
 ('f4200000-0000-4000-8000-000000000003','Other fixture','#8PYL','f4200000-0000-4000-8000-000000000001');
SET LOCAL ROLE service_role;
-- Exact 30-minute observations, with observed leave, rejoin, outage and a conflict.
INSERT INTO private.cwl_grind_battle_roster_points
SELECT 'f4200000-0000-4000-8000-000000000002','#2PYL','#G9QL','2026-03-01 00:00+00'::timestamptz+g*interval '30 minutes',
 NOT(g BETWEEN 12 AND 17),CASE WHEN g<18 THEN 1 ELSE 2 END
FROM generate_series(0,72) g WHERE g NOT BETWEEN 35 AND 43;
INSERT INTO private.cwl_grind_battle_roster_points VALUES
 ('f4200000-0000-4000-8000-000000000002','#2PYL','#G9QL','2026-03-02 03:00+00',false,2),
 ('f4200000-0000-4000-8000-000000000003','#8PYL','#G9QL','2026-03-01 00:00+00',true,1),
 ('f4200000-0000-4000-8000-000000000002','#2PYL','#J9QL','2026-03-01 00:00+00',true,1);
DO $test$
DECLARE c uuid:='f4200000-0000-4000-8000-000000000002'; seg jsonb;at_time timestamptz;original text;compact text;points bigint;segments bigint;
BEGIN
 SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.first_at),'[]'),coalesce(sum(s.point_count),0),count(*) INTO seg,points,segments
 FROM private.cwl_grind_battle_roster_segments(c,'#2PYL','#G9QL') s;
 IF points<>65 OR segments<>6 THEN RAISE EXCEPTION 'segment/point count %/%',segments,points;END IF;
 -- Every minute including exact observations, boundaries, conflicts and gaps.
 FOR at_time IN SELECT generate_series('2026-02-28 20:00+00'::timestamptz,'2026-03-02 16:00+00'::timestamptz,interval '1 minute') LOOP
  original:=private.cwl_grind_battle_membership_at(c,'#2PYL','#G9QL',at_time);
  compact:=private.cwl_grind_battle_membership_from_segments(seg,at_time);
  IF original IS DISTINCT FROM compact THEN RAISE EXCEPTION 'classification differs at %: %/%',at_time,original,compact;END IF;
 END LOOP;
 IF private.cwl_grind_battle_membership_from_segments('[]','2026-03-01')<>'unobserved' THEN RAISE EXCEPTION 'empty case';END IF;
 IF (SELECT count(*) FROM private.cwl_grind_battle_roster_segments(c,'#8PYL','#G9QL'))<>0 THEN RAISE EXCEPTION 'foreign scope';END IF;
 IF has_function_privilege('anon','private.cwl_grind_battle_roster_segments(uuid,text,text)','execute') OR has_function_privilege('authenticated','private.cwl_grind_battle_membership_from_segments(jsonb,timestamptz)','execute') THEN RAISE EXCEPTION 'private ACL';END IF;
END
$test$;
-- A full 28-day 50-player scenario, 48 roster polls per day.
INSERT INTO private.cwl_grind_battle_roster_points
SELECT 'f4200000-0000-4000-8000-000000000002','#2PYL','#P'||substr('0289PYLQGRJCUV',1+i/14,1)||substr('0289PYLQGRJCUV',1+i%14,1)||'Q',
 '2026-04-01 00:00+00'::timestamptz+n*interval '30 minutes',true,1
FROM generate_series(0,49) i CROSS JOIN generate_series(0,1343) n;
DO $test$
DECLARE c uuid:='f4200000-0000-4000-8000-000000000002';n bigint;p bigint;
BEGIN
 SELECT count(*),sum(s.point_count) INTO n,p FROM
 (SELECT DISTINCT player_tag FROM private.cwl_grind_battle_roster_points WHERE clan_id=c AND player_tag LIKE '#P%') x
 CROSS JOIN LATERAL private.cwl_grind_battle_roster_segments(c,'#2PYL',x.player_tag) s;
 IF n<>50 OR p<>67200 THEN RAISE EXCEPTION 'scale mismatch %/%',n,p;END IF;
 RAISE NOTICE 'Synthetic scale: % raw points -> % semantic segments; no deletion',p,n;
END
$test$;
RESET ROLE;
ROLLBACK;
