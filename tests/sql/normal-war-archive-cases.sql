-- Synthetic archive data only.
CREATE FUNCTION public.fixture_report() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $fn$
 SELECT '{"format_version":1,"war_key":"normal:20261120T100000.000Z:#PYQ","source_clash_tag":"#PYP","state":"warEnded","teamSize":5,"attacksPerMember":2,"startTime":"20261120T100000.000Z","endTime":"20261121T100000.000Z","started_at":"2026-11-20T10:00:00Z","ended_at":"2026-11-21T10:00:00Z","source":"api","complete":true,"result":"draw","clan":{"tag":"#PYP","name":"Own","stars":0,"destructionPercentage":0,"attacks":0,"members":[{"tag":"#P2P","name":"P0","mapPosition":1,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2Y","name":"P1","mapPosition":2,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2Q","name":"P2","mapPosition":3,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2G","name":"P3","mapPosition":4,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2R","name":"P4","mapPosition":5,"townHallLevel":18,"attacks":[],"missed":2}]},"opponent":{"tag":"#PYQ","name":"Enemy","stars":0,"destructionPercentage":0,"attacks":0,"members":[{"tag":"#Q2P","name":"Q0","mapPosition":1,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2Y","name":"Q1","mapPosition":2,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2Q","name":"Q2","mapPosition":3,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2G","name":"Q3","mapPosition":4,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2R","name":"Q4","mapPosition":5,"townHallLevel":18,"attacks":[],"missed":2}]}}'::jsonb
$fn$;
SET ROLE service_role;
DO $test$
BEGIN
 IF public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',public.fixture_report())<>'disabled' THEN RAISE EXCEPTION 'Gate not disabled'; END IF;
 BEGIN
  INSERT INTO public.cwl_normal_war_details(clan_id) VALUES('11111111-1111-4111-8111-111111111111');
  RAISE EXCEPTION 'Direct insert allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$test$;
RESET ROLE;
UPDATE private.cwl_normal_war_archive_release SET enabled=true;
SET ROLE service_role;
DO $test$
BEGIN
 IF public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',public.fixture_report())<>'inserted'
 OR public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',public.fixture_report())<>'unchanged'
 OR public.cwl_capture_normal_war('22222222-2222-4222-8222-222222222222',public.fixture_report())<>'inserted'
 OR public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',jsonb_set(public.fixture_report(),'{clan,name}','"changed"'))<>'conflict'
 THEN RAISE EXCEPTION 'Unexpected capture status'; END IF;
 IF public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',
  jsonb_set(jsonb_set(public.fixture_report(),'{startTime}','"20261120T100000Z"'),'{war_key}','"normal:20261120T100000Z:#PYQ"'))<>'conflict'
 THEN RAISE EXCEPTION 'Alternate key duplicated an existing war'; END IF;
 BEGIN PERFORM public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',
  jsonb_set(public.fixture_report(),'{started_at}','"2026-11-20T11:00:00Z"'));
  RAISE EXCEPTION 'Mismatched start time accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

 BEGIN PERFORM public.cwl_capture_normal_war('33333333-3333-4333-8333-333333333333',public.fixture_report());
  RAISE EXCEPTION 'Wrong linked tag accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',jsonb_set(public.fixture_report(),'{state}','"inWar"'));
  RAISE EXCEPTION 'Non-final accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',jsonb_set(public.fixture_report(),'{opponent,members}','[]'));
  RAISE EXCEPTION 'Partial roster accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',
  jsonb_set(public.fixture_report(),'{clan,stars}','3'));
  RAISE EXCEPTION 'Invented stars accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',
  jsonb_set(public.fixture_report(),'{clan,attacks}','1'));
  RAISE EXCEPTION 'Invented attack count accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',
  jsonb_set(public.fixture_report(),'{clan,members,0,missed}','0'));
  RAISE EXCEPTION 'Invented missed slots accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',
  jsonb_set(public.fixture_report(),'{opponent,members,0,tag}','"#P2P"'));
  RAISE EXCEPTION 'Duplicate player across sides accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',
  jsonb_set(public.fixture_report(),'{result}','"win"'));
  RAISE EXCEPTION 'Contradictory result accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN UPDATE public.cwl_normal_war_details SET report='{}';
  RAISE EXCEPTION 'Direct update allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.cwl_normal_war_details;
  RAISE EXCEPTION 'Direct delete allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$test$;
-- Two attacks on the same defender contribute only the best stars.
DO $test$
DECLARE r jsonb:=public.fixture_report();
BEGIN
 r:=jsonb_set(r,'{clan,members,0,attacks}','[{"attackerTag":"#P2P","defenderTag":"#Q2P","stars":2,"destructionPercentage":80,"order":1}]');
 r:=jsonb_set(r,'{clan,members,1,attacks}','[{"attackerTag":"#P2Y","defenderTag":"#Q2P","stars":3,"destructionPercentage":100,"order":2}]');
 r:=jsonb_set(jsonb_set(r,'{clan,members,0,missed}','1'),'{clan,members,1,missed}','1');
 r:=jsonb_set(jsonb_set(jsonb_set(jsonb_set(r,'{clan,attacks}','2'),'{clan,stars}','3'),'{clan,destructionPercentage}','20'),'{result}','"win"');
 -- Existing immutable zero-attack fixture must conflict, not be overwritten.
 IF public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',r)<>'conflict' THEN
  RAISE EXCEPTION 'Valid best-per-base score did not reach conflict check';
 END IF;
 BEGIN PERFORM public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',jsonb_set(r,'{clan,stars}','5'));
  RAISE EXCEPTION 'Repeated hits double-counted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',jsonb_set(r,'{clan,members,1,attacks,0,order}','3'));
  RAISE EXCEPTION 'Missing attack order accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END;
$test$;
RESET ROLE;
DO $test$
BEGIN
 IF (SELECT count(*) FROM public.cwl_normal_war_details)<>2 OR
 (SELECT report FROM public.cwl_normal_war_details WHERE clan_id='11111111-1111-4111-8111-111111111111') IS DISTINCT FROM public.fixture_report()
 THEN RAISE EXCEPTION 'Stored report changed or duplicated'; END IF;
END;
$test$;
SET ROLE authenticated;
DO $test$
DECLARE actor text;
BEGIN
 FOREACH actor IN ARRAY ARRAY['aaaaaaaa-1111-4111-8111-111111111111','aaaaaaaa-2222-4222-8222-222222222222','aaaaaaaa-3333-4333-8333-333333333333'] LOOP
  PERFORM set_config('request.jwt.claim.sub',actor,true);
  IF (SELECT count(*) FROM public.cwl_normal_war_details)<>1 OR EXISTS(SELECT 1 FROM public.cwl_normal_war_details WHERE clan_id<>'11111111-1111-4111-8111-111111111111')
  THEN RAISE EXCEPTION 'Role visibility invalid: %',actor; END IF;
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub','bbbbbbbb-1111-4111-8111-111111111111',true);
 IF (SELECT count(*) FROM public.cwl_normal_war_details)<>1 OR EXISTS(SELECT 1 FROM public.cwl_normal_war_details WHERE clan_id<>'22222222-2222-4222-8222-222222222222')
 THEN RAISE EXCEPTION 'Same-tag tenant leak'; END IF;
 PERFORM set_config('request.jwt.claim.sub','cccccccc-1111-4111-8111-111111111111',true);
 IF EXISTS(SELECT 1 FROM public.cwl_normal_war_details) THEN RAISE EXCEPTION 'Non-member read'; END IF;
 BEGIN PERFORM public.cwl_capture_normal_war('11111111-1111-4111-8111-111111111111',public.fixture_report());
  RAISE EXCEPTION 'Authenticated RPC allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.cwl_normal_war_details;
  RAISE EXCEPTION 'Authenticated delete allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$test$;
RESET ROLE;
UPDATE public.cwl_clans SET clash_tag='#PYG' WHERE id='11111111-1111-4111-8111-111111111111';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-1111-4111-8111-111111111111',false);
DO $test$
BEGIN IF EXISTS(SELECT 1 FROM public.cwl_normal_war_details) THEN RAISE EXCEPTION 'Previous tag exposed'; END IF; END;
$test$;
RESET ROLE;
UPDATE public.cwl_clans SET clash_tag='#PYP' WHERE id='11111111-1111-4111-8111-111111111111';
DELETE FROM public.cwl_clan_memberships WHERE clan_id='11111111-1111-4111-8111-111111111111' AND user_id='aaaaaaaa-1111-4111-8111-111111111111';
SET ROLE authenticated;
DO $test$
BEGIN IF EXISTS(SELECT 1 FROM public.cwl_normal_war_details) THEN RAISE EXCEPTION 'Revoked member read'; END IF; END;
$test$;
RESET ROLE;
DO $test$
BEGIN
 IF has_table_privilege('anon','public.cwl_normal_war_details','SELECT')
 OR has_function_privilege('anon','public.cwl_capture_normal_war(uuid,jsonb)','EXECUTE')
 OR has_table_privilege('service_role','private.cwl_normal_war_archive_release','UPDATE')
 OR has_schema_privilege('service_role','private','USAGE') THEN RAISE EXCEPTION 'Unexpected privilege'; END IF;
END;
$test$;
DELETE FROM public.cwl_clans WHERE id='11111111-1111-4111-8111-111111111111';
DO $test$
BEGIN
 IF (SELECT count(*) FROM public.cwl_normal_war_details)<>1 THEN RAISE EXCEPTION 'Cascade affected unrelated tenant'; END IF;
 RAISE NOTICE 'PASS: gated insert, immutable deduplication, role isolation, relink, revocation and deletion';
END;
$test$;
