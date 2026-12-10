-- Disposable fixture. No campaign or real data.
BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4170000-0000-4000-8000-000000000001','battle-fixture@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
 ('f4170000-0000-4000-8000-000000000002','Battle one','#2PYL','f4170000-0000-4000-8000-000000000001'),
 ('f4170000-0000-4000-8000-000000000003','Battle two','#8PYL','f4170000-0000-4000-8000-000000000001');
SET LOCAL ROLE service_role;
DO $test$
DECLARE c uuid:='f4170000-0000-4000-8000-000000000002';other uuid:='f4170000-0000-4000-8000-000000000003';
 a jsonb:='{"playerTag":"#G9QL","timestamp":"2026-03-01T10:00:00.000Z","mode":"RANKED","stars":3,"destruction":100,"opponentTag":null}';
 b jsonb; r jsonb; n int; p record;
BEGIN
 b:=a||'{"timestamp":"2026-03-01T11:00:00.000Z","mode":"HOME_VILLAGE","stars":0,"destruction":45}';
 r:=private.cwl_record_grind_battle_evidence(c,'#2PYL','#G9QL',jsonb_build_array(a,b,a));
 IF r IS DISTINCT FROM '{"inserted":2,"duplicates":1}'::jsonb THEN RAISE EXCEPTION 'first batch %',r;END IF;
 r:=private.cwl_record_grind_battle_evidence(c,'#2PYL','#G9QL',jsonb_build_array(b,a||'{"opponentTag":"#J9QL"}'));
 IF r IS DISTINCT FROM '{"inserted":1,"duplicates":1}'::jsonb THEN RAISE EXCEPTION 'overlapping batch %',r;END IF;
 SELECT * INTO p FROM private.cwl_grind_battle_reconciled(c,'#2PYL','#G9QL','2026-03-01','2026-03-02') WHERE battle_at='2026-03-01T10:00:00Z';
 IF NOT FOUND OR p.conflicting IS DISTINCT FROM false OR p.opponent_tag IS DISTINCT FROM '#J9QL' OR p.stars IS DISTINCT FROM 3::smallint THEN RAISE EXCEPTION 'enrichment duplicated or lost';END IF;
 IF (SELECT count(*) FROM private.cwl_grind_battle_reconciled(c,'#2PYL','#G9QL','2026-03-01T10:00:00Z','2026-03-01T11:00:00Z'))<>1 THEN RAISE EXCEPTION 'half-open window';END IF;
 IF EXISTS(SELECT 1 FROM private.cwl_grind_battle_reconciled(other,'#8PYL','#G9QL','2026-03-01','2026-03-02')) OR EXISTS(SELECT 1 FROM private.cwl_grind_battle_reconciled(c,'#2PYL','#J9QL','2026-03-01','2026-03-02')) THEN RAISE EXCEPTION 'scope leak';END IF;
 BEGIN
  PERFORM private.cwl_record_grind_battle_evidence(other,'#2PYL','#G9QL',jsonb_build_array(a));
  RAISE EXCEPTION 'wrong clan accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN
  PERFORM private.cwl_record_grind_battle_evidence(c,'#2PYL','#G9QL',jsonb_build_array(a||'{"timestamp":"2026-03-01T12:00:00.000Z"}',a||'{"playerTag":"#J9QL"}'));
  RAISE EXCEPTION 'wrong player accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 IF (SELECT count(*) FROM private.cwl_grind_battle_observations WHERE clan_id=c)<>3 THEN RAISE EXCEPTION 'partial batch persisted';END IF;
 PERFORM private.cwl_record_grind_battle_evidence(c,'#2PYL','#G9QL',jsonb_build_array(a||'{"mode":"HOME_VILLAGE"}',b||'{"stars":1}'));
 PERFORM private.cwl_record_grind_battle_evidence(c,'#2PYL','#G9QL',jsonb_build_array(a,b));
 SELECT count(*) INTO n FROM private.cwl_grind_battle_reconciled(c,'#2PYL','#G9QL','2026-03-01','2026-03-02') WHERE conflicting AND mode IS NULL AND stars IS NULL;
 IF n<>2 THEN RAISE EXCEPTION 'conflicts forgotten or values leaked';END IF;
 IF has_table_privilege('authenticated','private.cwl_grind_battle_observations','SELECT')
 OR has_table_privilege('anon','private.cwl_grind_battle_observations','SELECT')
 OR has_table_privilege('service_role','private.cwl_grind_battle_observations','UPDATE')
 OR has_table_privilege('service_role','private.cwl_grind_battle_observations','DELETE')
 OR has_function_privilege('anon','private.cwl_record_grind_battle_evidence(uuid,text,text,jsonb)','execute')
 OR has_function_privilege('authenticated','private.cwl_grind_battle_reconciled(uuid,text,text,timestamptz,timestamptz)','execute')
 THEN RAISE EXCEPTION 'unexpected battle privileges';END IF;
END
$test$;
RESET ROLE;
ROLLBACK;
