INSERT INTO public.cwl_grind_donation_checkpoints VALUES ('11111111-1111-4111-8111-111111111111','#P8Y2','#PYY','2026-11-15 01:00Z','2026-11-15 01:00Z',true,5300),('11111111-1111-4111-8111-111111111111','#PYG','#PYY','2026-11-14 01:00Z','2026-11-14 01:00Z',false,NULL);
INSERT INTO public.cwl_grind_donation_events VALUES ('11111111-1111-4111-8111-111111111111','#P8Y2','#PYY','2026-11-15 00:30Z','2026-11-15 01:00Z',800,'increase'),('11111111-1111-4111-8111-111111111111','#PYG','#PYY','2026-11-14 00:30Z','2026-11-14 01:00Z',400,'increase');
INSERT INTO public.cwl_grind_donation_checkpoints VALUES ('bbbbbbbb-1111-4111-8111-111111111111','#PYQ','#PYY','2026-11-15 01:00Z','2026-11-15 01:00Z',true,5300),('bbbbbbbb-1111-4111-8111-111111111111','#PYG','#PYY','2026-11-14 01:00Z','2026-11-14 01:00Z',false,NULL);
INSERT INTO public.cwl_grind_donation_events VALUES ('bbbbbbbb-1111-4111-8111-111111111111','#PYQ','#PYY','2026-11-15 00:30Z','2026-11-15 01:00Z',800,'increase'),('bbbbbbbb-1111-4111-8111-111111111111','#PYG','#PYY','2026-11-14 00:30Z','2026-11-14 01:00Z',400,'increase');
-- Synthetic 24-area, two-clan restore; never run in a real database.
SET request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
CREATE TEMP TABLE original_v2 AS SELECT private.cwl_issue_owned_backup_witness_v2(
 ARRAY['11111111-1111-4111-8111-111111111111'::uuid,'bbbbbbbb-1111-4111-8111-111111111111'::uuid]) AS witness;
DO $live_source$
DECLARE w jsonb; blocked boolean:=false;
BEGIN
 SELECT witness INTO w FROM original_v2;
 BEGIN
  PERFORM private.cwl_restore_owned_backup_v2((w#>>'{server_receipt,id}')::uuid,w->'snapshot',
    ARRAY['88888888-8888-4888-8888-888888888888'::uuid,'cccccccc-1111-4111-8111-111111111111'::uuid],ARRAY[1,1]::bigint[]);
 EXCEPTION WHEN serialization_failure THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Original still present but restore accepted'; END IF;
END;
$live_source$;
-- Simulate already lost original clans in the disposable fixture only.
DO $lost_sources$
DECLARE t text; ids uuid[]:=ARRAY['11111111-1111-4111-8111-111111111111'::uuid,'bbbbbbbb-1111-4111-8111-111111111111'::uuid];
BEGIN
 FOREACH t IN ARRAY ARRAY['cwl_clan_review_decisions','cwl_clan_donation_observations',
  'cwl_clan_absence_observations','cwl_clan_member_tenure','cwl_clan_cw_missed_decisions','cwl_missed_owner_decisions',
  'cwl_profile_snapshots','cwl_change_events','cwl_plan_suggestions','cwl_own_lineup_archives','cwl_group_archives',
  'cwl_clan_management_rules','cwl_plan_review_state','cwl_stat_attacks','cwl_stat_missed','cwl_stat_wars','cwl_cloud_profiles'] LOOP
  EXECUTE format('DELETE FROM public.%I WHERE clan_id=ANY($1)',t) USING ids;
 END LOOP;
 DELETE FROM public.cwl_clan_memberships WHERE clan_id=ANY(ids);
 DELETE FROM public.cwl_clans WHERE id=ANY(ids);
END;
$lost_sources$;
CREATE FUNCTION public.fixture_fail_last_feature() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN IF NEW.clan_id='cccccccc-1111-4111-8111-111111111111' AND current_setting('fixture.fail_restore',true)='on' THEN
  RAISE EXCEPTION 'fixture late failure';
 END IF; RETURN NEW; END;
$$;
CREATE TRIGGER fixture_fail_last_feature BEFORE INSERT ON public.cwl_normal_war_details
 FOR EACH ROW EXECUTE FUNCTION public.fixture_fail_last_feature();
DO $cases$
DECLARE w jsonb; payload jsonb; rid uuid; pre jsonb; restored jsonb; fingerprints text[];
 a uuid:='88888888-8888-4888-8888-888888888888'; b uuid:='cccccccc-1111-4111-8111-111111111111';
 targets uuid[]:=ARRAY[a,b]; blocked boolean;
BEGIN
 SELECT witness INTO w FROM original_v2; payload:=w->'snapshot';rid:=(w#>>'{server_receipt,id}')::uuid;
 pre:=private.cwl_restore_owned_backup_v2(rid,payload,targets,ARRAY[1,1]::bigint[]);
 IF pre->>'applied'<>'false' OR jsonb_array_length(pre->'previews')<>2
 OR pre#>>'{previews,0,restored_table_count}'<>'24' OR pre#>>'{previews,1,restored_table_count}'<>'24'
 OR EXISTS(SELECT 1 FROM private.cwl_portable_v2_restore_checkpoints) THEN
  RAISE EXCEPTION 'Preview invalid or mutated checkpoints'; END IF;
 fingerprints:=ARRAY[pre#>>'{previews,0,target_fingerprint}',pre#>>'{previews,1,target_fingerprint}'];
 blocked:=false;
 BEGIN PERFORM private.cwl_restore_owned_backup_v2(rid,payload,targets,ARRAY[1,1]::bigint[],
  ARRAY[fingerprints[1],repeat('0',64)],true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN_V2');
 EXCEPTION WHEN serialization_failure THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Forged target fingerprint accepted'; END IF;
 blocked:=false;
 BEGIN PERFORM private.cwl_restore_owned_backup_v2(rid,jsonb_set(payload,'{clans,0,tables,cwl_goldpass_raffles,0,official,winner,tag}','"#PYQ"'),targets,ARRAY[1,1]::bigint[]);
 EXCEPTION WHEN invalid_parameter_value THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Tampered draw accepted'; END IF;
 INSERT INTO public.cwl_activity_member_marks VALUES(b,'#PYQ','#PYY',false,now());
 blocked:=false;
 BEGIN PERFORM private.cwl_restore_owned_backup_v2(rid,payload,targets,ARRAY[1,1]::bigint[]);
 EXCEPTION WHEN serialization_failure THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Occupied second target accepted'; END IF;
 DELETE FROM public.cwl_activity_member_marks WHERE clan_id=b;
 INSERT INTO public.cwl_normal_war_details VALUES ('cccccccc-1111-4111-8111-111111111111','#PYG','normal:20261120T100000.000Z:#PYQ','2026-11-20T10:00:00Z','2026-11-21T10:00:00Z','{"format_version":1,"war_key":"normal:20261120T100000.000Z:#PYQ","source_clash_tag":"#PYG","state":"warEnded","teamSize":5,"attacksPerMember":2,"startTime":"20261120T100000.000Z","endTime":"20261121T100000.000Z","started_at":"2026-11-20T10:00:00Z","ended_at":"2026-11-21T10:00:00Z","source":"api","complete":true,"result":"draw","clan":{"tag":"#PYG","name":"Own","stars":0,"destructionPercentage":0,"attacks":0,"members":[{"tag":"#P2P","name":"P0","mapPosition":1,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2Y","name":"P1","mapPosition":2,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2Q","name":"P2","mapPosition":3,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2G","name":"P3","mapPosition":4,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2R","name":"P4","mapPosition":5,"townHallLevel":18,"attacks":[],"missed":2}]},"opponent":{"tag":"#PYQ","name":"Enemy","stars":0,"destructionPercentage":0,"attacks":0,"members":[{"tag":"#Q2P","name":"Q0","mapPosition":1,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2Y","name":"Q1","mapPosition":2,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2Q","name":"Q2","mapPosition":3,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2G","name":"Q3","mapPosition":4,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2R","name":"Q4","mapPosition":5,"townHallLevel":18,"attacks":[],"missed":2}]}}'::jsonb,'2026-11-21T10:01:00Z');
 blocked:=false;
 BEGIN PERFORM private.cwl_restore_owned_backup_v2(rid,payload,targets,ARRAY[1,1]::bigint[]);
 EXCEPTION WHEN serialization_failure THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Archive-only target accepted'; END IF;
 DELETE FROM public.cwl_normal_war_details WHERE clan_id=b;
 INSERT INTO public.cwl_grind_donation_checkpoints VALUES(b,'#PYQ','#PYY',now(),now(),true,100);
 blocked:=false;
 BEGIN PERFORM private.cwl_restore_owned_backup_v2(rid,payload,targets,ARRAY[1,1]::bigint[]);
 EXCEPTION WHEN serialization_failure THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Checkpoint-only target accepted'; END IF;
 DELETE FROM public.cwl_grind_donation_checkpoints WHERE clan_id=b;
 INSERT INTO public.cwl_grind_donation_events VALUES(b,'#PYQ','#PYY',now(),now(),100,'increase');
 blocked:=false;
 BEGIN PERFORM private.cwl_restore_owned_backup_v2(rid,payload,targets,ARRAY[1,1]::bigint[]);
 EXCEPTION WHEN serialization_failure THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Grind-event-only target accepted'; END IF;
 DELETE FROM public.cwl_grind_donation_events WHERE clan_id=b;
 -- Existing campaign ID anywhere prevents cloning even if the original is gone.
 INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title) VALUES
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','77777777-7777-4777-8777-777777777777','#P8Y2','collision');
 blocked:=false;
 BEGIN PERFORM private.cwl_restore_owned_backup_v2(rid,payload,targets,ARRAY[1,1]::bigint[]);
 EXCEPTION WHEN serialization_failure THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Duplicate campaign ID accepted'; END IF;
 DELETE FROM public.cwl_activity_campaigns WHERE id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
 PERFORM set_config('fixture.fail_restore','on',true);
 blocked:=false;
 BEGIN PERFORM private.cwl_restore_owned_backup_v2(rid,payload,targets,ARRAY[1,1]::bigint[],
 fingerprints,true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN_V2');
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'fixture late failure' THEN RAISE; END IF; blocked:=true;
 END;
 PERFORM set_config('fixture.fail_restore','off',true);
 IF NOT blocked OR EXISTS(SELECT 1 FROM private.cwl_portable_v2_restore_checkpoints)
 OR EXISTS(SELECT 1 FROM public.cwl_goldpass_raffles WHERE clan_id=ANY(targets))
 OR EXISTS(SELECT 1 FROM public.cwl_activity_campaigns WHERE clan_id=ANY(targets))
 OR EXISTS(SELECT 1 FROM public.cwl_normal_war_details WHERE clan_id=ANY(targets))
 OR EXISTS(SELECT 1 FROM public.cwl_grind_donation_checkpoints WHERE clan_id=ANY(targets))
 OR EXISTS(SELECT 1 FROM public.cwl_grind_donation_events WHERE clan_id=ANY(targets))
 OR EXISTS(SELECT 1 FROM public.cwl_stat_attacks WHERE clan_id=ANY(targets))
 OR EXISTS(SELECT 1 FROM public.cwl_cloud_profiles WHERE clan_id=ANY(targets) AND revision<>1)
 THEN RAISE EXCEPTION 'Late failure did not roll back both targets'; END IF;
 RAISE NOTICE 'PASS: format-2 preflight, tamper, stale fingerprint, occupied target, ID collision and two-clan rollback';
END;
$cases$;
DROP TRIGGER fixture_fail_last_feature ON public.cwl_normal_war_details;
DO $apply$
DECLARE w jsonb; payload jsonb; rid uuid; pre jsonb; result jsonb; fingerprints text[]; blocked boolean;
 a uuid:='88888888-8888-4888-8888-888888888888'; b uuid:='cccccccc-1111-4111-8111-111111111111'; targets uuid[]:=ARRAY[a,b];
BEGIN
 SELECT witness INTO w FROM original_v2; payload:=w->'snapshot';rid:=(w#>>'{server_receipt,id}')::uuid;
 pre:=private.cwl_restore_owned_backup_v2(rid,payload,targets,ARRAY[1,1]::bigint[]);
 fingerprints:=ARRAY[pre#>>'{previews,0,target_fingerprint}',pre#>>'{previews,1,target_fingerprint}'];
 result:=private.cwl_restore_owned_backup_v2(rid,payload,targets,ARRAY[1,1]::bigint[],fingerprints,true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN_V2');
 IF result->>'applied'<>'true' OR jsonb_array_length(result->'results')<>2
 OR (SELECT count(*) FROM private.cwl_portable_v2_restore_checkpoints)<>2
 OR (SELECT official FROM public.cwl_goldpass_raffles WHERE clan_id=a) IS DISTINCT FROM payload#>'{clans,0,tables,cwl_goldpass_raffles,0,official}'
 OR (SELECT official FROM public.cwl_activity_campaigns WHERE clan_id=a) IS DISTINCT FROM payload#>'{clans,0,tables,cwl_activity_campaigns,0,official}'
 OR NOT EXISTS(SELECT 1 FROM public.cwl_activity_campaigns WHERE clan_id=a AND id='dddddddd-dddd-4ddd-8ddd-dddddddddddd')
 OR NOT EXISTS(SELECT 1 FROM public.cwl_activity_member_marks WHERE clan_id=a AND discord=false)
 OR NOT EXISTS(SELECT 1 FROM public.cwl_activity_account_links WHERE clan_id=a AND primary_tag='#PYY')
 OR (SELECT to_jsonb(d)-'clan_id' FROM public.cwl_normal_war_details d WHERE clan_id=a)
     IS DISTINCT FROM (payload#>'{clans,0,tables,cwl_normal_war_details,0}')-'clan_id'
 OR (SELECT to_jsonb(d)-'clan_id' FROM public.cwl_normal_war_details d WHERE clan_id=b)
     IS DISTINCT FROM (payload#>'{clans,1,tables,cwl_normal_war_details,0}')-'clan_id'
 OR NOT EXISTS(SELECT 1 FROM public.cwl_plan_review_state WHERE clan_id=a AND locked)
 OR (SELECT count(*) FROM public.cwl_stat_attacks WHERE clan_id=a)<>2
 OR NOT EXISTS(SELECT 1 FROM public.cwl_activity_campaigns WHERE clan_id=b AND official IS NULL)
 THEN RAISE EXCEPTION 'Format-2 restored data differs'; END IF;
 blocked:=false;
 BEGIN PERFORM private.cwl_restore_owned_backup_v2(rid,payload,ARRAY['99999999-9999-4999-8999-999999999999'::uuid,b],ARRAY[1,2]::bigint[]);
 EXCEPTION WHEN serialization_failure THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Original backup replay accepted'; END IF;
 IF has_function_privilege('authenticated','private.cwl_restore_owned_backup_v2(uuid,jsonb,uuid[],bigint[],text[],boolean,text)','EXECUTE')
 OR has_table_privilege('authenticated','private.cwl_portable_v2_restore_checkpoints','INSERT') THEN
  RAISE EXCEPTION 'Private restore exposed'; END IF;
 RAISE NOTICE 'PASS: 24-area two-clan restoration, intact official draws and campaign IDs, replay denied, private grants';
END;
$apply$;

-- Continuation after an actual witnessed restore: old poll is rejected and only the new delta is added.
UPDATE private.cwl_grind_donation_release SET enabled=true WHERE singleton;
SET ROLE service_role;
DO $resume$
DECLARE c uuid:='88888888-8888-4888-8888-888888888888';
BEGIN
 IF public.cwl_capture_grind_donations(c,'#P8Y2','2026-11-15 01:00Z','2026-11-15 01:00Z','[{"tag":"#PYY","donations":5300}]')<>'stale' THEN RAISE EXCEPTION 'Restored checkpoint allowed replay'; END IF;
 IF public.cwl_capture_grind_donations(c,'#P8Y2','2026-11-15 01:30Z','2026-11-15 01:30Z','[{"tag":"#PYY","donations":5500}]')<>'captured' THEN RAISE EXCEPTION 'Resume capture failed'; END IF;
END;
$resume$;
RESET ROLE;
DO $check_resume$
BEGIN
 IF (SELECT amount FROM private.cwl_grind_donation_totals('88888888-8888-4888-8888-888888888888','#P8Y2','2026-11-15','2026-11-15') WHERE player_tag='#PYY') IS DISTINCT FROM 1000::bigint
 OR (SELECT amount FROM private.cwl_grind_donation_totals('88888888-8888-4888-8888-888888888888','#PYG','2026-11-14','2026-11-14') WHERE player_tag='#PYY') IS DISTINCT FROM 400::bigint THEN RAISE EXCEPTION 'Restored history or incremental continuation wrong'; END IF;
 RAISE NOTICE 'PASS: restored checkpoint rejects replay; only 200 new donations credited; historical source tag preserved';
END;
$check_resume$;
UPDATE private.cwl_grind_donation_release SET enabled=false WHERE singleton;
