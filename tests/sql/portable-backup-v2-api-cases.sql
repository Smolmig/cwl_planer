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
-- A new, independently witnessed snapshot of a recovered clan is eligible
-- after another genuine loss. Original receipt replay remains blocked.
SET request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
SET ROLE authenticated;
CREATE TEMP TABLE second_disaster AS SELECT public.cwl_backup_v2_export(
 ARRAY['88888888-8888-4888-8888-888888888888'::uuid]) AS witness;
RESET ROLE;
-- Synthetic data loss, not a production operation.
DO $lost_again$
DECLARE t text; source_id uuid:='88888888-8888-4888-8888-888888888888';
BEGIN
 FOREACH t IN ARRAY ARRAY['cwl_clan_review_decisions','cwl_clan_donation_observations',
  'cwl_clan_absence_observations','cwl_clan_member_tenure','cwl_clan_cw_missed_decisions','cwl_missed_owner_decisions',
  'cwl_profile_snapshots','cwl_change_events','cwl_plan_suggestions','cwl_own_lineup_archives','cwl_group_archives',
  'cwl_clan_management_rules','cwl_plan_review_state','cwl_stat_attacks','cwl_stat_missed','cwl_stat_wars','cwl_cloud_profiles'] LOOP
  EXECUTE format('DELETE FROM public.%I WHERE clan_id=$1',t) USING source_id;
 END LOOP;
 DELETE FROM public.cwl_clan_memberships WHERE clan_id=source_id;
 DELETE FROM public.cwl_clans WHERE id=source_id;
END;
$lost_again$;
SET ROLE authenticated;
CREATE TEMP TABLE second_preview AS SELECT public.cwl_backup_v2_restore(
 (witness#>>'{server_receipt,id}')::uuid,witness->'snapshot',
 ARRAY['99999999-9999-4999-8999-999999999999'::uuid],ARRAY[1]::bigint[]) AS preview
 FROM second_disaster;
RESET ROLE;
-- The user loses ownership between preview and apply.
UPDATE public.cwl_clan_memberships SET role='viewer' WHERE clan_id='99999999-9999-4999-8999-999999999999';
SET ROLE authenticated;
DO $revoked$
DECLARE w jsonb; p jsonb;
BEGIN
 SELECT witness INTO w FROM second_disaster; SELECT preview INTO p FROM second_preview;
 BEGIN
  PERFORM public.cwl_backup_v2_restore((w#>>'{server_receipt,id}')::uuid,w->'snapshot',
   ARRAY['99999999-9999-4999-8999-999999999999'::uuid],ARRAY[1]::bigint[],
   ARRAY[p#>>'{previews,0,target_fingerprint}'],true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN_V2');
  RAISE EXCEPTION 'Revoked owner restore succeeded';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$revoked$;
RESET ROLE;
UPDATE public.cwl_clan_memberships SET role='owner' WHERE clan_id='99999999-9999-4999-8999-999999999999';
SET ROLE authenticated;
DO $apply$
DECLARE w jsonb; p jsonb; result jsonb;
BEGIN
 SELECT witness INTO w FROM second_disaster; SELECT preview INTO p FROM second_preview;
 result:=public.cwl_backup_v2_restore((w#>>'{server_receipt,id}')::uuid,w->'snapshot',
  ARRAY['99999999-9999-4999-8999-999999999999'::uuid],ARRAY[1]::bigint[],
  ARRAY[p#>>'{previews,0,target_fingerprint}'],true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN_V2');
 IF result->>'applied' IS DISTINCT FROM 'true' OR result#>>'{results,0,restored_table_count}' IS DISTINCT FROM '22'
 THEN RAISE EXCEPTION 'Authenticated API did not restore all 22 areas'; END IF;
END;
$apply$;
RESET ROLE;
DO $postconditions$
DECLARE w jsonb; target_id uuid:='99999999-9999-4999-8999-999999999999';
BEGIN
 SELECT witness INTO w FROM second_disaster;
 IF (SELECT count(*) FROM private.cwl_portable_v2_restore_checkpoints)<>3
 OR (SELECT official FROM public.cwl_goldpass_raffles WHERE clan_id=target_id) IS DISTINCT FROM w#>'{snapshot,clans,0,tables,cwl_goldpass_raffles,0,official}'
 OR NOT EXISTS(SELECT 1 FROM public.cwl_activity_campaigns WHERE clan_id=target_id AND id='dddddddd-dddd-4ddd-8ddd-dddddddddddd')
 OR NOT EXISTS(SELECT 1 FROM public.cwl_activity_member_marks WHERE clan_id=target_id AND discord=false)
 OR (SELECT count(*) FROM public.cwl_stat_attacks WHERE clan_id=target_id)<>2
 THEN RAISE EXCEPTION 'Authenticated API restore lost data'; END IF;
 RAISE NOTICE 'PASS: authenticated API apply, ownership revocation, and independently witnessed second disaster recovery';
END;
$postconditions$;
UPDATE private.cwl_portable_backup_v2_release SET enabled=false WHERE singleton;
DO $notice$ BEGIN RAISE NOTICE 'PASS: format-2 API release gate, owner authorization, mixed-tenant denial and restricted grants'; END $notice$;
