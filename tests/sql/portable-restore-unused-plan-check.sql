-- #46 (22.12.2026): the app keeps no "cwlLive" key in a plan without a running CWL and no "snapshots" in a plan it
-- has not loaded yet. Both mean "empty": such a backup must restore into such an unused clan; anything present
-- still blocks. Runs on the multi-clan restore fixtures and rolls everything back.
BEGIN;
SET LOCAL session_replication_role=replica;
UPDATE public.cwl_cloud_profiles SET profile_json=profile_json-'cwlLive'
 WHERE clan_id='11111111-1111-4111-8111-111111111111';
UPDATE public.cwl_cloud_profiles SET profile_json=jsonb_set(profile_json-'cwlLive','{locks}',
  (SELECT jsonb_agg('{"locked":false,"lineup":[]}'::jsonb) FROM generate_series(1,7)))
 WHERE clan_id='88888888-8888-4888-8888-888888888888';
SET LOCAL session_replication_role=origin;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
DO $unused$
DECLARE
 v_issued jsonb;v_original jsonb;v_receipt uuid;v_preview jsonb;v_applied jsonb;
 v_target uuid:='88888888-8888-4888-8888-888888888888';
BEGIN
 v_issued:=public.cwl_issue_owned_backup_witness(ARRAY['11111111-1111-4111-8111-111111111111'::uuid]);
 v_original:=v_issued->'snapshot';v_receipt:=(v_issued->'server_receipt'->>'id')::uuid;
 IF v_original#>'{clans,0,tables,cwl_cloud_profiles,0,profile_json}' ? 'cwlLive' THEN
  RAISE EXCEPTION 'Fixture source still carries live CWL data';
 END IF;
 v_preview:=public.cwl_restore_witnessed_pristine_clan(v_receipt,v_original,v_target,1,NULL,false,NULL);
 v_applied:=public.cwl_restore_witnessed_pristine_clan(v_receipt,v_original,v_target,1,
  v_preview->>'target_fingerprint',true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN');
 IF v_applied->>'applied'<>'true' OR (SELECT profile_json FROM public.cwl_cloud_profiles WHERE clan_id=v_target)
   IS DISTINCT FROM v_original#>'{clans,0,tables,cwl_cloud_profiles,0,profile_json}' THEN
  RAISE EXCEPTION 'Plan without live CWL data was not rebuilt exactly: %',v_applied;
 END IF;
END $unused$;
ROLLBACK;

-- Anything actually stored in the target still blocks, and a malformed source value stays unsupported.
DO $blocked$
DECLARE
 change record;v_issued jsonb;v_state text;
 v_target uuid:='88888888-8888-4888-8888-888888888888';
BEGIN
 FOR change IN SELECT * FROM (VALUES
  ('88888888-8888-4888-8888-888888888888','{locks,0,snapshots}','{"day":1}','40001'),
  ('88888888-8888-4888-8888-888888888888','{cwlLive,rounds}','[{"day":1}]','40001'),
  ('88888888-8888-4888-8888-888888888888','{cwlLive,warCount}','1','40001'),
  ('11111111-1111-4111-8111-111111111111','{cwlLive}','"broken"','22023')
 ) AS c(clan,path,value,expected) LOOP
  BEGIN
   SET LOCAL session_replication_role=replica;
   UPDATE public.cwl_cloud_profiles SET profile_json=jsonb_set(profile_json,change.path::text[],change.value::jsonb)
    WHERE clan_id=change.clan::uuid;
   SET LOCAL session_replication_role=origin;
   PERFORM set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
   SET LOCAL ROLE authenticated;
   v_issued:=public.cwl_issue_owned_backup_witness(ARRAY['11111111-1111-4111-8111-111111111111'::uuid]);
   PERFORM public.cwl_restore_witnessed_pristine_clan((v_issued->'server_receipt'->>'id')::uuid,
    v_issued->'snapshot',v_target,1,NULL,false,NULL);
   RAISE EXCEPTION 'Restore accepted % = %',change.path,change.value;
  EXCEPTION WHEN serialization_failure OR invalid_parameter_value THEN
   GET STACKED DIAGNOSTICS v_state=RETURNED_SQLSTATE;
   IF v_state<>change.expected THEN RAISE EXCEPTION '% gave % instead of %',change.path,v_state,change.expected;END IF;
  END;
 END LOOP;
 RAISE NOTICE 'PASS: absent live CWL data and snapshots count as empty; stored content still blocks';
END $blocked$;

DO $limits$
BEGIN
 IF EXISTS(SELECT 1 FROM unnest(ARRAY[
   'public.cwl_restore_witnessed_pristine_clan(uuid,jsonb,uuid,bigint,text,boolean,text)',
   'public.cwl_restore_witnessed_multi_clans(uuid,jsonb,uuid[],bigint[],text[],boolean,text)',
   'public.cwl_issue_owned_backup_witness(uuid[])',
   'public.cwl_verify_owned_backup_witness(uuid,jsonb,uuid[])',
   'public.cwl_export_owned_backup(uuid[])']) f
  JOIN pg_proc p ON p.oid=f::regprocedure
  WHERE NOT coalesce(p.proconfig,'{}') @> ARRAY['statement_timeout=60s']) THEN
  RAISE EXCEPTION 'Backup functions lack the 60s limit';
 END IF;
END $limits$;

-- The app asks before creating a replacement clan whether the file was issued here to this account.
-- Rolled back: later checks count the receipts.
BEGIN;
DO $origin$
DECLARE v_issued jsonb;v_receipt uuid;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
 SET LOCAL ROLE authenticated;
 v_issued:=public.cwl_issue_owned_backup_witness(ARRAY['11111111-1111-4111-8111-111111111111'::uuid]);
 v_receipt:=(v_issued->'server_receipt'->>'id')::uuid;
 IF NOT public.cwl_has_owned_backup_witness(v_receipt,v_issued->'snapshot') THEN
  RAISE EXCEPTION 'Own unchanged backup was not recognised';END IF;
 IF public.cwl_has_owned_backup_witness(v_receipt,jsonb_set(v_issued->'snapshot','{created_at}','"x"'))
    OR public.cwl_has_owned_backup_witness('00000000-0000-4000-8000-000000000001',v_issued->'snapshot') THEN
  RAISE EXCEPTION 'Changed or unknown backup was recognised';END IF;
 PERFORM set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
 IF public.cwl_has_owned_backup_witness(v_receipt,v_issued->'snapshot') THEN
  RAISE EXCEPTION 'Another account learned about a foreign backup';END IF;
 RESET ROLE;
 IF has_function_privilege('anon','public.cwl_has_owned_backup_witness(uuid,jsonb)','execute') THEN
  RAISE EXCEPTION 'anon may ask about backups';END IF;
 RAISE NOTICE 'PASS: origin question answers only the own account';
END $origin$;
ROLLBACK;
