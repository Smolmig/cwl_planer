BEGIN;
SET LOCAL ROLE service_role;
DO $test$
BEGIN
 IF private.cwl_claim_grind_battle_rotation() IS DISTINCT FROM '{"claimed":false}'::jsonb
 THEN RAISE EXCEPTION 'disabled control acquired';END IF;
 IF has_column_privilege('service_role','private.cwl_grind_battle_control','enabled','UPDATE')
 OR has_table_privilege('service_role','private.cwl_grind_battle_control','INSERT')
 OR has_table_privilege('service_role','private.cwl_grind_battle_control','DELETE')
 OR has_table_privilege('anon','private.cwl_grind_battle_control','SELECT')
 OR has_table_privilege('authenticated','private.cwl_grind_battle_control','SELECT')
 OR has_function_privilege('anon','private.cwl_claim_grind_battle_rotation()','execute')
 OR has_function_privilege('authenticated','private.cwl_finish_grind_battle_rotation(uuid,text)','execute')
 THEN RAISE EXCEPTION 'unexpected control privileges';END IF;
END
$test$;
RESET ROLE;
UPDATE private.cwl_grind_battle_control SET enabled=true;
SET LOCAL ROLE service_role;
DO $test$
DECLARE r jsonb; token uuid;
BEGIN
 r:=private.cwl_claim_grind_battle_rotation();token:=(r->>'token')::uuid;
 IF r->>'claimed'<>'true' OR token IS NULL OR r->'cursor' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'initial claim';END IF;
 IF private.cwl_claim_grind_battle_rotation()->>'claimed'<>'false' THEN RAISE EXCEPTION 'parallel claim';END IF;
 IF private.cwl_finish_grind_battle_rotation(gen_random_uuid(),'#G9QL') THEN RAISE EXCEPTION 'wrong lease accepted';END IF;
 IF NOT private.cwl_finish_grind_battle_rotation(token,'#G9QL') THEN RAISE EXCEPTION 'finish failed';END IF;
 IF private.cwl_finish_grind_battle_rotation(token,'#J9QL') THEN RAISE EXCEPTION 'duplicate finish';END IF;
 r:=private.cwl_claim_grind_battle_rotation();
 IF r->>'cursor'<>'#G9QL' OR r->>'claimed'<>'true' THEN RAISE EXCEPTION 'cursor not durable';END IF;
END
$test$;
RESET ROLE;
UPDATE private.cwl_grind_battle_control SET lease_until=clock_timestamp()-interval '1 second';
SET LOCAL ROLE service_role;
DO $test$
DECLARE old_token uuid; new_token uuid;r jsonb;
BEGIN
 SELECT lease_token INTO old_token FROM private.cwl_grind_battle_control;
 IF private.cwl_finish_grind_battle_rotation(old_token,'#J9QL') THEN RAISE EXCEPTION 'expired worker accepted';END IF;
 r:=private.cwl_claim_grind_battle_rotation();new_token:=(r->>'token')::uuid;
 IF r->>'claimed'<>'true' OR new_token IS NULL OR new_token=old_token OR r->>'cursor'<>'#G9QL' THEN RAISE EXCEPTION 'reclaim failed';END IF;
 IF private.cwl_finish_grind_battle_rotation(old_token,'#J9QL') THEN RAISE EXCEPTION 'stale worker overwrote cursor';END IF;
 IF NOT private.cwl_finish_grind_battle_rotation(new_token,NULL) THEN RAISE EXCEPTION 'empty finish failed';END IF;
 IF (SELECT cursor_tag FROM private.cwl_grind_battle_control) IS DISTINCT FROM '#G9QL' THEN RAISE EXCEPTION 'cursor reset';END IF;
END
$test$;
RESET ROLE;
UPDATE private.cwl_grind_battle_control SET enabled=false;
SET LOCAL ROLE service_role;
DO $test$ BEGIN
 IF private.cwl_claim_grind_battle_rotation()->>'claimed'<>'false' THEN RAISE EXCEPTION 'disabled again';END IF;
END $test$;
RESET ROLE;
ROLLBACK;
