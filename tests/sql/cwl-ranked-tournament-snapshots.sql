BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4030000-0000-4000-8000-000000000001','ranked@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
 ('f4030000-0000-4000-8000-000000000002','Ranked test','#2PYL','f4030000-0000-4000-8000-000000000001'),
 ('f4030000-0000-4000-8000-000000000003','Other','#8PYL','f4030000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present,observed_visits)
SELECT 'f4030000-0000-4000-8000-000000000002','#2PYL',tag,clock_timestamp()-interval '1 day',
 clock_timestamp()-age,clock_timestamp()-age,clock_timestamp()-interval '1 day',present,visit
FROM (VALUES ('#G9QL',interval '1 minute',true,2),('#J9QL',interval '4 hours',true,1),('#P9QL',interval '1 minute',false,1)) v(tag,age,present,visit);
SET LOCAL ROLE service_role;
DO $test$
DECLARE c uuid:='f4030000-0000-4000-8000-000000000002';other uuid:='f4030000-0000-4000-8000-000000000003';s jsonb;newer jsonb;invalid jsonb;
 a jsonb:='{"status":"observed","entries":3,"validEntries":3,"starsSum":7,"triples":2,"destructionSum":245}';
 d jsonb:='{"status":"unknown","entries":null,"validEntries":null,"starsSum":null,"triples":null,"destructionSum":null}';
BEGIN
 s:=jsonb_build_object('status','observed','source','player_leaguegroup_snapshot','coverage','unknown','modifierContext','unknown','clanTag','#2PYL','playerTag','#G9QL','groupTag','#Q9QL','seasonId','2026-12-07','townHallLevel',19,'tierId',42,'observedAt',to_char((clock_timestamp()-interval '2 minutes') AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'attack',a||'{"averageStars":999,"raw":"not retained"}','defense',d);
 IF private.cwl_record_ranked_tournament_snapshot(c,2,s)<>'stored' OR private.cwl_record_ranked_tournament_snapshot(c,2,s)<>'unchanged' THEN RAISE EXCEPTION 'idempotence failed';END IF;
 IF (SELECT count(*) FROM private.cwl_ranked_tournament_snapshots)<>1 OR NOT EXISTS(SELECT 1 FROM private.cwl_ranked_tournament_snapshots WHERE attack=a AND defense=d AND visit_number=2) THEN RAISE EXCEPTION 'unexpected stored aggregate';END IF;
 newer:=s||jsonb_build_object('observedAt',to_char((clock_timestamp()-interval '1 minute') AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'attack','{"status":"partial","entries":4,"validEntries":2,"starsSum":4,"triples":1,"destructionSum":145}'::jsonb);
 -- Read back in a separate SQL statement so it sees the completed write.
 IF private.cwl_record_ranked_tournament_snapshot(c,2,newer)<>'stored' THEN RAISE EXCEPTION 'replacement not stored';END IF;
 IF private.cwl_record_ranked_tournament_snapshot(c,2,s)<>'unchanged' THEN RAISE EXCEPTION 'stale snapshot replaced latest';END IF;
 IF (SELECT attack->>'validEntries' FROM private.cwl_ranked_tournament_snapshots) IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'replacement not visible';END IF;
 IF private.cwl_record_ranked_tournament_snapshot(other,2,s)<>'scope_unavailable'
 OR private.cwl_record_ranked_tournament_snapshot(c,1,s)<>'scope_unavailable'
 OR private.cwl_record_ranked_tournament_snapshot(c,1,s||'{"playerTag":"#J9QL"}')<>'scope_unavailable'
 OR private.cwl_record_ranked_tournament_snapshot(c,1,s||'{"playerTag":"#P9QL"}')<>'scope_unavailable'
 OR private.cwl_record_ranked_tournament_snapshot(c,2,s||'{"observedAt":"2020-01-01T00:00:00.000Z"}')<>'stale_observation'
 THEN RAISE EXCEPTION 'scope guard failed';END IF;
 IF private.cwl_record_ranked_tournament_snapshot(c,2,s||'{"groupTag":"#P9QL"}')<>'stored' THEN RAISE EXCEPTION 'second group not stored';END IF;
 IF (SELECT count(*) FROM private.cwl_ranked_tournament_snapshots)<>2 THEN RAISE EXCEPTION 'group isolation failed';END IF;
 FOREACH invalid IN ARRAY ARRAY[a||'{"triples":4}',a||'{"starsSum":2}',a||'{"destructionSum":301}',a||'{"validEntries":null}',a||'{"entries":201}',d||'{"starsSum":0}'] LOOP
  BEGIN
   PERFORM private.cwl_record_ranked_tournament_snapshot(c,2,s||jsonb_build_object('attack',invalid));
   RAISE EXCEPTION 'invalid aggregate accepted';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;END;
 END LOOP;
 IF has_table_privilege('anon','private.cwl_ranked_tournament_snapshots','SELECT')
 OR has_table_privilege('authenticated','private.cwl_ranked_tournament_snapshots','SELECT')
 OR has_table_privilege('authenticated','private.cwl_ranked_tournament_snapshots','INSERT')
 OR has_function_privilege('authenticated','private.cwl_record_ranked_tournament_snapshot(uuid,integer,jsonb)','EXECUTE')
 OR has_function_privilege('anon','private.cwl_record_ranked_tournament_snapshot(uuid,integer,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'client access granted';END IF;
END $test$;
RESET ROLE;
ROLLBACK;
