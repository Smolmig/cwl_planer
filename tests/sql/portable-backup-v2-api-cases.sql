-- Isolated test only, after format-2 export/restore and disabled API boundary.
-- Synthetic owner claims are from fixture auth.uid(), not an actual JWT.
SET request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
SET ROLE authenticated;
DO $disabled$
BEGIN
 IF public.cwl_backup_v2_available() THEN RAISE EXCEPTION 'Default release unexpectedly enabled'; END IF;
 BEGIN PERFORM public.cwl_backup_v2_export(ARRAY['88888888-8888-4888-8888-888888888888'::uuid]);
 RAISE EXCEPTION 'Disabled export succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.cwl_backup_v2_restore(NULL,NULL,NULL,NULL);
 RAISE EXCEPTION 'Disabled restore succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$disabled$;
RESET ROLE;
UPDATE private.cwl_portable_backup_v2_release SET enabled=true WHERE singleton;
SET ROLE authenticated;
DO $enabled$
DECLARE w jsonb;
BEGIN
 IF NOT public.cwl_backup_v2_available() THEN RAISE EXCEPTION 'Owner cannot access enabled feature'; END IF;
 w:=public.cwl_backup_v2_export(ARRAY['88888888-8888-4888-8888-888888888888'::uuid]);
 IF w#>>'{snapshot,format_version}' IS DISTINCT FROM '2' OR w#>>'{server_receipt,id}' IS NULL
 THEN RAISE EXCEPTION 'Owner API returned invalid witness'; END IF;
 BEGIN PERFORM public.cwl_backup_v2_export(ARRAY['88888888-8888-4888-8888-888888888888'::uuid,'aaaaaaaa-1111-4111-8111-111111111111'::uuid]);
 RAISE EXCEPTION 'Mixed tenant export succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.cwl_backup_v2_restore((w#>>'{server_receipt,id}')::uuid,w->'snapshot',ARRAY['aaaaaaaa-1111-4111-8111-111111111111'::uuid],ARRAY[1]::bigint[]);
 RAISE EXCEPTION 'Foreign destination accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.cwl_backup_v2_restore((w#>>'{server_receipt,id}')::uuid,w->'snapshot',ARRAY['99999999-9999-4999-8999-999999999999'::uuid],ARRAY[1]::bigint[]);
 RAISE EXCEPTION 'Original still exists but restore accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
END;
$enabled$;
RESET ROLE;
SET request.jwt.claim.sub='';
SET ROLE authenticated;
DO $noactor$
BEGIN
 IF public.cwl_backup_v2_available() THEN RAISE EXCEPTION 'Unauthenticated capability enabled'; END IF;
 BEGIN PERFORM public.cwl_backup_v2_export(ARRAY['88888888-8888-4888-8888-888888888888'::uuid]);
 RAISE EXCEPTION 'Unauthenticated export succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$noactor$;
RESET ROLE;
DO $grants$
BEGIN
 IF has_function_privilege('anon','public.cwl_backup_v2_available()','EXECUTE')
 OR has_function_privilege('anon','public.cwl_backup_v2_export(uuid[])','EXECUTE')
 OR has_function_privilege('anon','public.cwl_backup_v2_restore(uuid,jsonb,uuid[],bigint[],text[],boolean,text)','EXECUTE')
 OR has_table_privilege('authenticated','private.cwl_portable_backup_v2_release','UPDATE')
 OR has_table_privilege('authenticated','private.cwl_portable_backup_v2_witnesses','INSERT')
 OR has_table_privilege('authenticated','private.cwl_portable_v2_restore_checkpoints','INSERT')
 THEN RAISE EXCEPTION 'Privileged backup internals exposed'; END IF;
END;
$grants$;
UPDATE private.cwl_portable_backup_v2_release SET enabled=false WHERE singleton;
DO $notice$ BEGIN RAISE NOTICE 'PASS: format-2 API release gate, owner authorization, mixed-tenant denial and restricted grants'; END $notice$;
