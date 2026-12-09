-- Disposable Supabase SQL fixture only.
BEGIN;
INSERT INTO auth.users(id,email) VALUES('f3510000-0000-4000-8000-000000000001','raid-fixture@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
 ('f3510000-0000-4000-8000-000000000002','Raid one','#2PYL','f3510000-0000-4000-8000-000000000001'),
 ('f3510000-0000-4000-8000-000000000003','Raid two','#8PYL','f3510000-0000-4000-8000-000000000001');
SET LOCAL ROLE service_role;
DO $test$
DECLARE c uuid:='f3510000-0000-4000-8000-000000000002';other uuid:='f3510000-0000-4000-8000-000000000003';
 s jsonb:='{"clanTag":"#2PYL","start":"2026-03-06T07:00:00.000Z","end":"2026-03-09T07:00:00.000Z","totalAttacks":11,"members":[{"tag":"#G9QL","attacks":6,"limit":6,"baseLimit":5,"bonusLimit":1,"capitalGold":12000},{"tag":"#J9QL","attacks":5,"limit":6,"baseLimit":5,"bonusLimit":1,"capitalGold":8000}]}';
 next_season jsonb;r jsonb;p record;
BEGIN
 r:=public.cwl_record_grind_raid_evidence(c,'#2PYL',jsonb_build_array(s));
 IF r->>'inserted'<>'1' THEN RAISE EXCEPTION 'first raid not stored %',r;END IF;
 r:=public.cwl_record_grind_raid_evidence(c,'#2PYL',jsonb_build_array(jsonb_set(s,'{members}',jsonb_build_array(s#>'{members,1}',s#>'{members,0}'))));
 IF r->>'duplicates'<>'1' OR r->>'inserted'<>'0' THEN RAISE EXCEPTION 'reordered retry not deduplicated %',r;END IF;
 SELECT * INTO p FROM private.cwl_grind_raid_window(c,'#2PYL','2026-03-01','2026-03-31') WHERE player_tag='#G9QL';
 IF p.raid_attacks<>6 OR p.capital_gold<>12000 OR p.completed_weekends<>1 OR p.observed_weekends<>1 THEN RAISE EXCEPTION 'raid evidence mismatch %',p;END IF;
 IF EXISTS(SELECT 1 FROM private.cwl_grind_raid_window(c,'#2PYL','2026-03-07','2026-03-31')) THEN RAISE EXCEPTION 'partial weekend credited';END IF;
 IF EXISTS(SELECT 1 FROM private.cwl_grind_raid_window(other,'#8PYL','2026-03-01','2026-03-31')) THEN RAISE EXCEPTION 'cross-clan credit';END IF;
 BEGIN
  PERFORM public.cwl_record_grind_raid_evidence(other,'#2PYL',jsonb_build_array(s));
  RAISE EXCEPTION 'wrong clan accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 next_season:=s||'{"start":"2026-03-13T07:00:00.000Z","end":"2026-03-16T07:00:00.000Z"}';
 BEGIN
  PERFORM public.cwl_record_grind_raid_evidence(c,'#2PYL',jsonb_build_array(next_season,s||'{"totalAttacks":12}'));
  RAISE EXCEPTION 'unreconciled batch accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 IF (SELECT count(*) FROM private.cwl_grind_raid_observations WHERE clan_id=c)<>1 THEN RAISE EXCEPTION 'partial batch survived';END IF;
 r:=public.cwl_record_grind_raid_evidence(c,'#2PYL',jsonb_build_array(next_season,jsonb_set(s,'{members,0,capitalGold}','13000')));
 IF r->>'conflictingSeasons'<>'1' OR r->>'inserted'<>'2' THEN RAISE EXCEPTION 'conflict not recorded %',r;END IF;
 SELECT * INTO p FROM private.cwl_grind_raid_window(c,'#2PYL','2026-03-01','2026-03-31') WHERE player_tag='#G9QL';
 IF p.raid_attacks<>6 OR p.capital_gold<>12000 OR p.observed_weekends<>1 THEN RAISE EXCEPTION 'conflicting season counted %',p;END IF;
 -- A second start overlapping the otherwise verified weekend is also a conflict.
 IF private.cwl_grind_raid_coverage(c,'#2PYL','2026-03-01','2026-03-31')<>'{"coverage":"lower_bound","verifiedWeekends":1,"conflictingStarts":1,"boundaryStarts":0,"expectedWeekends":null}'::jsonb
 THEN RAISE EXCEPTION 'coverage classification mismatch';END IF;
 IF private.cwl_grind_raid_coverage(c,'#2PYL','2026-03-14','2026-03-31')->>'boundaryStarts'<>'1'
 THEN RAISE EXCEPTION 'partial weekend not reported';END IF;
 r:=public.cwl_record_grind_raid_evidence(c,'#2PYL',jsonb_build_array(next_season||'{"start":"2026-03-13T08:00:00.000Z"}'));
 IF EXISTS(SELECT 1 FROM private.cwl_grind_raid_window(c,'#2PYL','2026-03-01','2026-03-31'))
 THEN RAISE EXCEPTION 'overlapping start double credited';END IF;
 IF private.cwl_grind_raid_coverage(c,'#2PYL','2026-03-01','2026-03-31')->>'conflictingStarts'<>'3'
 THEN RAISE EXCEPTION 'overlap not classified';END IF;
 IF private.cwl_grind_raid_coverage(other,'#8PYL','2026-03-01','2026-03-31')->>'verifiedWeekends'<>'0'
 OR private.cwl_grind_raid_coverage(other,'#8PYL','2026-03-01','2026-03-31')->'expectedWeekends'<>'null'::jsonb
 THEN RAISE EXCEPTION 'missing data misclassified';END IF;
 IF has_function_privilege('authenticated','private.cwl_grind_raid_coverage(uuid,text,date,date)','execute')
  OR has_function_privilege('anon','private.cwl_grind_raid_coverage(uuid,text,date,date)','execute')
  OR has_function_privilege('authenticated','public.cwl_record_grind_raid_evidence(uuid,text,jsonb)','execute')
  OR has_function_privilege('anon','public.cwl_record_grind_raid_evidence(uuid,text,jsonb)','execute')
  OR has_function_privilege('authenticated','private.cwl_grind_raid_window(uuid,text,date,date)','execute')
  OR has_table_privilege('authenticated','private.cwl_grind_raid_observations','SELECT')
  OR has_table_privilege('anon','private.cwl_grind_raid_observations','SELECT')
  OR has_table_privilege('service_role','private.cwl_grind_raid_observations','UPDATE')
 THEN RAISE EXCEPTION 'unexpected raid privileges';END IF;
END
$test$;
RESET ROLE;
ROLLBACK;
