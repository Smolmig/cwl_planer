INSERT INTO public.cwl_grind_donation_checkpoints VALUES ('00000000-0000-4000-8000-000000000001','#PYP','#PYY','2026-11-15 01:00Z','2026-11-15 01:00Z',true,5300),('00000000-0000-4000-8000-000000000001','#PYG','#PYY','2026-11-14 01:00Z','2026-11-14 01:00Z',false,NULL);
INSERT INTO public.cwl_grind_donation_events VALUES ('00000000-0000-4000-8000-000000000001','#PYP','#PYY','2026-11-15 00:30Z','2026-11-15 01:00Z',800,'increase'),('00000000-0000-4000-8000-000000000001','#PYG','#PYY','2026-11-14 00:30Z','2026-11-14 01:00Z',400,'increase');
INSERT INTO public.cwl_grind_donation_checkpoints VALUES ('00000000-0000-4000-8000-000000000003','#PYC','#PYY','2026-11-15 01:00Z','2026-11-15 01:00Z',true,5300),('00000000-0000-4000-8000-000000000003','#PYG','#PYY','2026-11-14 01:00Z','2026-11-14 01:00Z',false,NULL);
INSERT INTO public.cwl_grind_donation_events VALUES ('00000000-0000-4000-8000-000000000003','#PYC','#PYY','2026-11-15 00:30Z','2026-11-15 01:00Z',800,'increase'),('00000000-0000-4000-8000-000000000003','#PYG','#PYY','2026-11-14 00:30Z','2026-11-14 01:00Z',400,'increase');
-- Run only after synthetic setup and private format-2 candidate.
DO $test$
DECLARE
 actor uuid:='00000000-0000-4000-8000-000000000099';
 a uuid:='00000000-0000-4000-8000-000000000001';
 b uuid:='00000000-0000-4000-8000-000000000002';
 foreign_id uuid:='00000000-0000-4000-8000-000000000003';
 witness jsonb; payload jsonb; legacy jsonb; rid uuid;
 changed jsonb; t text; blocked boolean; second jsonb;
BEGIN
 PERFORM set_config('fixture.actor',actor::text,true);
 legacy:=public.cwl_export_owned_backup(ARRAY[a,b]);
 IF legacy->>'format_version'<>'1' OR
 (SELECT count(*) FROM jsonb_object_keys(legacy#>'{clans,0,tables}'))<>17 THEN
  RAISE EXCEPTION 'Legacy export changed';
 END IF;
 PERFORM private.cwl_canonical_backup_payload(legacy);
 witness:=private.cwl_issue_owned_backup_witness_v2(ARRAY[b,a]);
 payload:=witness->'snapshot'; rid:=(witness#>>'{server_receipt,id}')::uuid;
 IF payload->>'format_version'<>'2' OR
 (SELECT count(*) FROM jsonb_object_keys(payload#>'{clans,0,tables}'))<>24 OR
 (SELECT count(*) FROM jsonb_object_keys(payload#>'{clans,1,tables}'))<>24 OR
 payload#>>'{clans,0,source_clan_id}'<>a::text THEN
  RAISE EXCEPTION 'Format-2 dataset selection failed';
 END IF;
 IF NOT private.cwl_verify_owned_backup_witness_v2(rid,payload) THEN
  RAISE EXCEPTION 'Original witness rejected';
 END IF;
 IF payload#>'{clans,0,tables,cwl_goldpass_raffles,0,official}' IS DISTINCT FROM
    (SELECT official FROM public.cwl_goldpass_raffles WHERE clan_id=a)
 OR payload#>'{clans,0,tables,cwl_activity_campaigns,0,official}' IS DISTINCT FROM
    (SELECT official FROM public.cwl_activity_campaigns WHERE clan_id=a AND title='Grind')
 OR payload#>'{clans,0,tables,cwl_activity_campaigns,1,official}' IS DISTINCT FROM 'null'::jsonb
 OR payload#>'{clans,0,tables,cwl_activity_member_marks,0,discord}' IS DISTINCT FROM 'false'::jsonb
 OR payload#>>'{clans,0,tables,cwl_activity_account_links,0,primary_tag}' IS DISTINCT FROM '#PYY'
 THEN RAISE EXCEPTION 'Loss or alteration of feature data'; END IF;
 IF payload#>'{clans,0,tables,cwl_normal_war_details,0,report}' IS DISTINCT FROM
   (SELECT report FROM public.cwl_normal_war_details WHERE clan_id=a)
 OR payload#>>'{clans,0,tables,cwl_normal_war_details,0,source_clash_tag}' IS DISTINCT FROM '#PYG'
 THEN RAISE EXCEPTION 'Historical archive report not preserved'; END IF;
 FOREACH t IN ARRAY ARRAY['cwl_goldpass_raffles','cwl_activity_campaigns','cwl_activity_member_marks','cwl_activity_account_links','cwl_grind_donation_checkpoints','cwl_grind_donation_events','cwl_normal_war_details'] LOOP
  IF payload#>ARRAY['clans','1','tables',t] IS DISTINCT FROM '[]'::jsonb THEN
    RAISE EXCEPTION 'Foreign dataset leaked: %',t;
  END IF;
  changed:=payload#-ARRAY['clans','0','tables',t];
  blocked:=false;
  BEGIN PERFORM private.cwl_verify_owned_backup_witness_v2(rid,changed);
  EXCEPTION WHEN invalid_parameter_value THEN blocked:=true; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Missing dataset accepted: %',t; END IF;
  changed:=jsonb_set(payload,ARRAY['clans','0','tables',t],'[]'::jsonb);
  blocked:=false;
  BEGIN PERFORM private.cwl_verify_owned_backup_witness_v2(rid,changed);
  EXCEPTION WHEN invalid_parameter_value THEN blocked:=true; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Erased dataset accepted: %',t; END IF;
 END LOOP;
 changed:=jsonb_set(payload,'{clans,0,tables,cwl_goldpass_raffles,0,official,winner,tag}','"#PYQ"'::jsonb);
 blocked:=false;
 BEGIN PERFORM private.cwl_verify_owned_backup_witness_v2(rid,changed);
 EXCEPTION WHEN invalid_parameter_value THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Edited winner accepted'; END IF;
 changed:=jsonb_set(payload,'{clans,0,tables,cwl_activity_campaigns,0,official,winner,tag}','"#PYQ"'::jsonb);
 blocked:=false;
 BEGIN PERFORM private.cwl_verify_owned_backup_witness_v2(rid,changed);
 EXCEPTION WHEN invalid_parameter_value THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Edited Grind winner accepted'; END IF;
 changed:=jsonb_set(payload,'{clans,0,tables,cwl_activity_campaigns}',jsonb_build_array(
 payload#>'{clans,0,tables,cwl_activity_campaigns,1}',payload#>'{clans,0,tables,cwl_activity_campaigns,0}'));
 IF NOT private.cwl_verify_owned_backup_witness_v2(rid,changed) THEN RAISE EXCEPTION 'Row ordering unstable'; END IF;
 second:=private.cwl_issue_owned_backup_witness_v2(ARRAY[a,b]);
 IF second#>>'{server_receipt,id}' IS DISTINCT FROM rid::text THEN RAISE EXCEPTION 'Identical witness duplicated'; END IF;
 blocked:=false;
 BEGIN PERFORM private.cwl_issue_owned_backup_witness_v2(ARRAY[a,foreign_id]);
 EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Foreign clan export accepted'; END IF;
 PERFORM set_config('fixture.actor',foreign_id::text,true);
 blocked:=false;
 BEGIN PERFORM private.cwl_verify_owned_backup_witness_v2(rid,payload);
 EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Foreign receipt accepted'; END IF;
 PERFORM set_config('fixture.actor','',true);
 blocked:=false;
 BEGIN PERFORM private.cwl_issue_owned_backup_witness_v2(ARRAY[a]);
 EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Anonymous export accepted'; END IF;
 IF has_function_privilege('authenticated','private.cwl_issue_owned_backup_witness_v2(uuid[])','EXECUTE')
 OR has_function_privilege('anon','private.cwl_export_owned_backup_v2(uuid[])','EXECUTE')
 OR has_table_privilege('authenticated','private.cwl_portable_backup_v2_witnesses','INSERT')
 OR has_table_privilege('authenticated','private.cwl_portable_backup_v2_witnesses','SELECT')
 OR has_table_privilege('service_role','private.cwl_portable_backup_v2_witnesses','UPDATE')
 THEN RAISE EXCEPTION 'Private candidate is exposed'; END IF;
 RAISE NOTICE 'Format-2 24-area witness, original v1 export, feature values, tamper checks, isolation and grants passed';
END;
$test$;
