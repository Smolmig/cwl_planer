BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('f3520000-0000-4000-8000-000000000011','raid-owner@example.invalid'),
 ('f3520000-0000-4000-8000-000000000013','raid-outsider@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f3520000-0000-4000-8000-000000000011"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
 ('f3520000-0000-4000-8000-000000000012','Raid owner fixture','#2PYL','f3520000-0000-4000-8000-000000000011');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
VALUES ('f3520000-0000-4000-8000-000000000012','#2PYL','#J9QL','2026-03-01 08:00+00','2026-03-31 08:00+00','2026-03-31 08:00+00','2026-03-01 08:00+00',true);
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules)
VALUES ('f3520000-0000-4000-8000-000000000014','f3520000-0000-4000-8000-000000000012','#2PYL','Raid window fixture','2026-03-01','2026-03-31',
 '[{"metric":"raidAttacks","minimum":6},{"metric":"capitalGold","minimum":12000},{"metric":"raidCompletedWeekends","minimum":1}]'),
 ('f3520000-0000-4000-8000-000000000015','f3520000-0000-4000-8000-000000000012','#2PYL','Legacy fixture','2026-03-01','2026-03-31','[{"metric":"donations","minimum":1}]');
SET LOCAL ROLE service_role;
SELECT public.cwl_record_grind_raid_evidence('f3520000-0000-4000-8000-000000000012','#2PYL',
 '[{"clanTag":"#2PYL","start":"2026-03-06T07:00:00.000Z","end":"2026-03-09T07:00:00.000Z","totalAttacks":6,"members":[{"tag":"#G9QL","attacks":6,"limit":6,"baseLimit":5,"bonusLimit":1,"capitalGold":12000}]}]');
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f3520000-0000-4000-8000-000000000012';id uuid:='f3520000-0000-4000-8000-000000000014';r jsonb;p jsonb;s jsonb;official jsonb;blocked boolean:=false;
BEGIN
 r:=public.cwl_activity_manage(c,'read',id);
 IF r->>'qualified'<>'1' OR r->>'unknown'<>'1' OR r->>'ready'<>'false' OR r#>>'{raidCoverage,verifiedWeekends}'<>'1' THEN RAISE EXCEPTION 'raid pool mismatch %',r;END IF;
 SELECT value INTO p FROM jsonb_array_elements(r->'rows') WHERE value->>'tag'='#G9QL';
 IF p#>>'{evidence,raidAttacks,value}'<>'6' OR p#>>'{evidence,capitalGold,value}'<>'12000' OR p#>>'{evidence,raidCompletedWeekends,value}'<>'1' THEN RAISE EXCEPTION 'raid-only member lost %',p;END IF;
 SELECT value INTO p FROM jsonb_array_elements(r->'rows') WHERE value->>'tag'='#J9QL';
 IF p#>'{evidence,raidAttacks,value}' IS DISTINCT FROM 'null'::jsonb OR p#>>'{evidence,raidAttacks,coverage}'<>'unknown' THEN RAISE EXCEPTION 'missing raid treated as zero %',p;END IF;
 BEGIN PERFORM public.cwl_activity_manage(c,'draw',id,1,p_witness=>r->>'witness');EXCEPTION WHEN OTHERS THEN blocked:=true;END;
 IF NOT blocked THEN RAISE EXCEPTION 'draw before review';END IF;
 s:=public.cwl_activity_manage(c,'save',id,1,'Raid window fixture','2026-03-01','2026-03-31',r->'rules','{"#J9QL":{"resolution":"exclude","note":"Reviewed missing evidence"}}');
 IF s->>'ready'<>'true' THEN RAISE EXCEPTION 'review failed %',s;END IF;
 r:=public.cwl_activity_manage(c,'draw',id,2,p_witness=>s->>'witness');
 official:=r->'official';
 IF official#>>'{winner,tag}'<>'#G9QL' OR official#>>'{raidCoverage,verifiedWeekends}'<>'1' THEN RAISE EXCEPTION 'incorrect official snapshot';END IF;
 r:=public.cwl_activity_manage(c,'draw',id,2,p_witness=>s->>'witness');
 IF r->'official' IS DISTINCT FROM official THEN RAISE EXCEPTION 'retry changed draw';END IF;
 r:=public.cwl_activity_manage(c,'read','f3520000-0000-4000-8000-000000000015');
 IF r ? 'raidCoverage' OR jsonb_array_length(r->'rows')<>1 OR r#>'{rows,0,evidence}' ? 'raidAttacks' THEN RAISE EXCEPTION 'nonraid campaign changed';END IF;
 IF r->>'witness' IS DISTINCT FROM encode(extensions.digest(jsonb_build_object('id',r->'id','revision',r->'revision','rules',r->'rules','rows',r->'rows','pool',r->'pool')::text,'sha256'),'hex') THEN RAISE EXCEPTION 'legacy witness changed';END IF;
END
$test$;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f3520000-0000-4000-8000-000000000013"}',true);
DO $test$
BEGIN
 BEGIN PERFORM public.cwl_activity_manage('f3520000-0000-4000-8000-000000000012','read','f3520000-0000-4000-8000-000000000014');
 RAISE EXCEPTION 'outsider allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END
$test$;
RESET ROLE;
ROLLBACK;
