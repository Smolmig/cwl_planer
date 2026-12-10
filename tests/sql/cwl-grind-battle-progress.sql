BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4170000-0000-4000-8000-000000000031','battle-progress@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
 ('f4170000-0000-4000-8000-000000000032','Progress one','#2PYL','f4170000-0000-4000-8000-000000000031'),
 ('f4170000-0000-4000-8000-000000000033','Progress two','#8PYL','f4170000-0000-4000-8000-000000000031');
SET LOCAL ROLE service_role;
DO $test$
DECLARE c uuid:='f4170000-0000-4000-8000-000000000032';other uuid:='f4170000-0000-4000-8000-000000000033';
 p text:='#G9QL'; t timestamptz:='2026-03-10T00:00:00Z'; result jsonb; e jsonb; rows jsonb;
BEGIN
 -- Visit 1, departure, return visit 2, then a four-hour observation gap.
 INSERT INTO private.cwl_grind_battle_roster_points
 SELECT c,'#2PYL',p,t+v.hours*interval '1 hour',v.present,v.visit
 FROM (VALUES (0,true,1),(1,true,1),(2,false,1),(3,false,1),(4,true,2),(5,true,2),(9,true,2),(10,true,2)) v(hours,present,visit);
 SELECT jsonb_agg(jsonb_build_object('playerTag',p,'timestamp',
 to_char((t+v.minutes*interval '1 minute') AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 'mode',v.mode,'stars',v.stars,'destruction',CASE WHEN v.stars=3 THEN 100 ELSE 40 END,'opponentTag',null))
 INTO rows FROM (VALUES (10,'RANKED',3),(20,'HOME_VILLAGE',0),(30,'HOME_VILLAGE',1),
 (90,'RANKED',3),(150,'RANKED',3),(210,'RANKED',3),(250,'RANKED',0),
 (270,'HOME_VILLAGE',3),(420,'RANKED',3),(550,'LEGEND',2),
 (570,'RANKED',3),(570,'RANKED',2),(650,'RANKED',3)) v(minutes,mode,stars);
 PERFORM private.cwl_record_grind_battle_evidence(c,'#2PYL',p,rows);
 result:=private.cwl_grind_battle_progress(c,'#2PYL',p,'2026-03-10','2026-03-10');e:=result->'evidence';
 IF e IS DISTINCT FROM '{"rankedAttacks":{"value":2,"coverage":"lower_bound"},"rankedStars":{"value":3,"coverage":"lower_bound"},"rankedTriples":{"value":1,"coverage":"lower_bound"},"homeAttacks":{"value":2,"coverage":"lower_bound"},"homeStars":{"value":4,"coverage":"lower_bound"},"homeTriples":{"value":1,"coverage":"lower_bound"},"legendAttacks":{"value":1,"coverage":"lower_bound"},"legendStars":{"value":2,"coverage":"lower_bound"}}'::jsonb
 OR result->>'excludedAbsent'<>'1' OR result->>'pendingScope'<>'4'
 OR result->>'conflicts'<>'1' OR result->>'excludedHomeLosses'<>'1'
 OR result->>'membershipPolicy'<>'observed_brackets_v1'
 THEN RAISE EXCEPTION 'progress mismatch %',result;END IF;
 IF private.cwl_grind_battle_progress(c,'#2PYL',p,'2026-03-11','2026-03-11')->'evidence'<>'{}'::jsonb
 OR private.cwl_grind_battle_progress(other,'#8PYL',p,'2026-03-10','2026-03-10')->'evidence'<>'{}'::jsonb
 THEN RAISE EXCEPTION 'foreign/window credit';END IF;
 -- A later return/observation can resolve the pending last attack.
 INSERT INTO private.cwl_grind_battle_roster_points VALUES(c,'#2PYL',p,t+interval '11 hours',true,2);
 result:=private.cwl_grind_battle_progress(c,'#2PYL',p,'2026-03-10','2026-03-10');
 IF result#>>'{evidence,rankedAttacks,value}'<>'3' OR result->>'pendingScope'<>'3'
 THEN RAISE EXCEPTION 'pending attack did not resolve %',result;END IF;
 IF has_function_privilege('authenticated','private.cwl_grind_battle_progress(uuid,text,text,date,date)','execute')
 OR has_function_privilege('anon','private.cwl_grind_battle_progress(uuid,text,text,date,date)','execute')
 THEN RAISE EXCEPTION 'private progress exposed';END IF;
END
$test$;
RESET ROLE;
ROLLBACK;
