-- #178 Format 2: private export/witness candidate, NOT exposed to the app.
-- Existing format-1 RPCs, witness rows and canonicalizer remain unchanged.
-- Apply only in an isolated database until format-2 restore and review pass.
BEGIN;
CREATE TABLE private.cwl_portable_backup_v2_witnesses(
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 source_clan_ids uuid[] NOT NULL,
 source_clash_tags jsonb NOT NULL,
 payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$'),
 snapshot_at text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
 UNIQUE(owner_user_id,payload_sha256)
);
ALTER TABLE private.cwl_portable_backup_v2_witnesses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_portable_backup_v2_witnesses FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.cwl_canonical_backup_payload_v2(p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $fn$
DECLARE
 v_clan jsonb; v_key text; v_raw jsonb; v_arr jsonb; v_tables jsonb;
 v_clans jsonb:='[]'::jsonb; v_keys text[];
 v_expected CONSTANT text[]:=ARRAY['cwl_activity_account_links','cwl_activity_campaigns','cwl_activity_member_marks','cwl_change_events','cwl_clan_absence_observations','cwl_clan_cw_missed_decisions','cwl_clan_donation_observations','cwl_clan_management_rules','cwl_clan_member_tenure','cwl_clan_review_decisions','cwl_cloud_profiles','cwl_goldpass_raffles','cwl_grind_donation_checkpoints','cwl_grind_donation_events','cwl_group_archives','cwl_missed_owner_decisions','cwl_normal_war_details','cwl_own_lineup_archives','cwl_plan_review_state','cwl_plan_suggestions','cwl_profile_snapshots','cwl_stat_attacks','cwl_stat_missed','cwl_stat_wars'];
BEGIN
 IF pg_catalog.jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
 OR p_payload->>'kind' IS DISTINCT FROM 'cwl-cloud-app-backup'
 OR p_payload->'format_version' IS DISTINCT FROM '2'::jsonb
 OR p_payload->>'consistency' IS DISTINCT FROM 'server-stable-statement'
 OR pg_catalog.jsonb_typeof(p_payload->'created_at') IS DISTINCT FROM 'string'
 OR pg_catalog.jsonb_typeof(p_payload->'clans') IS DISTINCT FROM 'array'
 OR pg_catalog.jsonb_array_length(p_payload->'clans') NOT BETWEEN 1 AND 30
 OR (SELECT count(*) FROM pg_catalog.jsonb_object_keys(p_payload))<>5 THEN
   RAISE EXCEPTION 'Invalid format-2 backup envelope' USING ERRCODE='22023';
 END IF;
 IF (SELECT count(DISTINCT c->>'source_clan_id') FROM pg_catalog.jsonb_array_elements(p_payload->'clans') c)
   <>pg_catalog.jsonb_array_length(p_payload->'clans') THEN
   RAISE EXCEPTION 'Duplicate or missing source clan' USING ERRCODE='22023';
 END IF;
 FOR v_clan IN SELECT c.value FROM pg_catalog.jsonb_array_elements(p_payload->'clans') c(value)
   ORDER BY c.value->>'source_clan_id'
 LOOP
   IF pg_catalog.jsonb_typeof(v_clan->'tables') IS DISTINCT FROM 'object'
   OR (SELECT count(*) FROM pg_catalog.jsonb_object_keys(v_clan))<>4
   OR COALESCE(v_clan->>'clash_tag','') !~ '^#[0289PYLQGRJCUV]{3,15}$'
   OR COALESCE(v_clan->>'source_clan_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   OR pg_catalog.jsonb_typeof(v_clan->'name') IS DISTINCT FROM 'string' THEN
     RAISE EXCEPTION 'Invalid format-2 clan' USING ERRCODE='22023';
   END IF;
   SELECT pg_catalog.array_agg(k ORDER BY k COLLATE "C") INTO v_keys
     FROM pg_catalog.jsonb_object_keys(v_clan->'tables') k;
   IF v_keys IS DISTINCT FROM v_expected THEN
     RAISE EXCEPTION 'Format 2 requires exactly the 24 named datasets' USING ERRCODE='22023';
   END IF;
   v_tables:='{}'::jsonb;
   FOR v_key,v_raw IN SELECT key,value FROM pg_catalog.jsonb_each(v_clan->'tables') LOOP
     IF pg_catalog.jsonb_typeof(v_raw) IS DISTINCT FROM 'array'
     OR pg_catalog.jsonb_array_length(v_raw)>100000 THEN
       RAISE EXCEPTION 'Invalid or oversized format-2 dataset' USING ERRCODE='22023';
     END IF;
     IF EXISTS (SELECT 1 FROM pg_catalog.jsonb_array_elements(v_raw) r
       WHERE pg_catalog.jsonb_typeof(r) IS DISTINCT FROM 'object'
          OR r->>'clan_id' IS DISTINCT FROM v_clan->>'source_clan_id') THEN
       RAISE EXCEPTION 'Cross-clan backup row' USING ERRCODE='22023';
     END IF;
     SELECT COALESCE(pg_catalog.jsonb_agg(r ORDER BY r::text COLLATE "C"),'[]'::jsonb) INTO v_arr
       FROM pg_catalog.jsonb_array_elements(v_raw) r;
     v_tables:=v_tables||pg_catalog.jsonb_build_object(v_key,v_arr);
   END LOOP;
   IF pg_catalog.jsonb_array_length(v_tables->'cwl_cloud_profiles')<>1 THEN
     RAISE EXCEPTION 'Format 2 requires one profile per clan' USING ERRCODE='22023';
   END IF;
   v_clans:=v_clans||pg_catalog.jsonb_build_array(pg_catalog.jsonb_set(v_clan,'{tables}',v_tables));
 END LOOP;
 RETURN pg_catalog.jsonb_set(p_payload,'{clans}',v_clans);
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_canonical_backup_payload_v2(jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- STABLE: old and new SELECT projections use the same statement snapshot.
-- Existing v1 export independently checks actual owner membership for ALL IDs.
CREATE FUNCTION private.cwl_export_owned_backup_v2(p_clan_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $fn$
DECLARE
 v_base jsonb; v_clan jsonb; v_id uuid; v_extra jsonb; v_tables jsonb;
 v_clans jsonb:='[]'::jsonb; v_row jsonb;
BEGIN
 v_base:=public.cwl_export_owned_backup(p_clan_ids);
 IF v_base->'format_version' IS DISTINCT FROM '1'::jsonb
 OR v_base->>'consistency' IS DISTINCT FROM 'server-stable-statement' THEN
  RAISE EXCEPTION 'Unexpected legacy export contract' USING ERRCODE='22023';
 END IF;
 FOR v_clan IN SELECT value FROM pg_catalog.jsonb_array_elements(v_base->'clans') LOOP
  v_id:=(v_clan->>'source_clan_id')::uuid;
  SELECT pg_catalog.jsonb_build_object(
    'cwl_goldpass_raffles',COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(item)) FROM
      (SELECT clan_id, season, clan_tag, revision, rules, eligibility, organizer_confirmed, official, updated_at, updated_by FROM public.cwl_goldpass_raffles WHERE clan_id=v_id ORDER BY season LIMIT 100001) item),'[]'::jsonb),
    'cwl_activity_campaigns',COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(item)) FROM
      (SELECT id, clan_id, clan_tag, title, start_date, end_date, rules, decisions, revision, official, created_at, updated_at FROM public.cwl_activity_campaigns WHERE clan_id=v_id ORDER BY id LIMIT 100001) item),'[]'::jsonb),
    'cwl_activity_member_marks',COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(item)) FROM
      (SELECT clan_id, clan_tag, player_tag, discord, updated_at FROM public.cwl_activity_member_marks WHERE clan_id=v_id ORDER BY clan_tag, player_tag LIMIT 100001) item),'[]'::jsonb),
    'cwl_activity_account_links',COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(item)) FROM
      (SELECT clan_id, clan_tag, player_tag, primary_tag, updated_at FROM public.cwl_activity_account_links WHERE clan_id=v_id ORDER BY clan_tag, player_tag LIMIT 100001) item),'[]'::jsonb),
    'cwl_grind_donation_checkpoints',COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(item)) FROM
      (SELECT clan_id,source_clash_tag,player_tag,observed_from,observed_to,present,counter FROM public.cwl_grind_donation_checkpoints WHERE clan_id=v_id ORDER BY source_clash_tag,player_tag LIMIT 100001) item),'[]'::jsonb),
    'cwl_grind_donation_events',COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(item)) FROM
      (SELECT clan_id,source_clash_tag,player_tag,interval_from,interval_to,amount,reason FROM public.cwl_grind_donation_events WHERE clan_id=v_id ORDER BY source_clash_tag,player_tag,interval_to LIMIT 100001) item),'[]'::jsonb),
    'cwl_normal_war_details',COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(item)) FROM
      (SELECT clan_id, source_clash_tag, war_key, started_at, ended_at, report, captured_at FROM public.cwl_normal_war_details WHERE clan_id=v_id ORDER BY source_clash_tag, war_key LIMIT 100001) item),'[]'::jsonb)
  ) INTO v_extra;
  FOR v_row IN SELECT value FROM pg_catalog.jsonb_each(v_extra) LOOP
   IF pg_catalog.jsonb_array_length(v_row)>100000 THEN
    RAISE EXCEPTION 'Format-2 dataset exceeds row limit' USING ERRCODE='54000';
   END IF;
  END LOOP;
  v_tables:=(v_clan->'tables')||v_extra;
  IF pg_catalog.octet_length(v_tables::text)>67108864 THEN
   RAISE EXCEPTION 'Format-2 clan exceeds 64 MiB' USING ERRCODE='54000';
  END IF;
  v_clans:=v_clans||pg_catalog.jsonb_build_array(pg_catalog.jsonb_set(v_clan,'{tables}',v_tables));
  IF pg_catalog.octet_length(v_clans::text)>67108864 THEN
   RAISE EXCEPTION 'Format-2 backup exceeds 64 MiB' USING ERRCODE='54000';
  END IF;
 END LOOP;
 v_base:=pg_catalog.jsonb_set(pg_catalog.jsonb_set(v_base,'{format_version}','2'::jsonb),'{clans}',v_clans);
 IF pg_catalog.octet_length(v_base::text)>67108864 THEN
  RAISE EXCEPTION 'Format-2 envelope exceeds 64 MiB' USING ERRCODE='54000';
 END IF;
 RETURN v_base;
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_export_owned_backup_v2(uuid[]) FROM PUBLIC,anon,authenticated,service_role;

-- No caller-supplied payload is ever signed. Owner scope is evaluated by the
-- existing export in the same snapshot. This is not a public RPC.
CREATE FUNCTION private.cwl_issue_owned_backup_witness_v2(p_clan_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $fn$
DECLARE
 v_actor uuid:=auth.uid(); v_snapshot jsonb; v_digest text;
 v_ids uuid[]; v_tags jsonb; v_receipt private.cwl_portable_backup_v2_witnesses%rowtype;
BEGIN
 IF v_actor IS NULL THEN RAISE EXCEPTION 'Authenticated owner required' USING ERRCODE='42501'; END IF;
 v_snapshot:=private.cwl_export_owned_backup_v2(p_clan_ids);
 v_digest:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
   private.cwl_canonical_backup_payload_v2(v_snapshot)::text,'UTF8')),'hex');
 SELECT pg_catalog.array_agg((c->>'source_clan_id')::uuid ORDER BY c->>'source_clan_id'),
        pg_catalog.jsonb_agg(c->'clash_tag' ORDER BY c->>'source_clan_id')
 INTO v_ids,v_tags FROM pg_catalog.jsonb_array_elements(v_snapshot->'clans') c;
 INSERT INTO private.cwl_portable_backup_v2_witnesses(owner_user_id,source_clan_ids,source_clash_tags,payload_sha256,snapshot_at)
 VALUES(v_actor,v_ids,v_tags,v_digest,v_snapshot->>'created_at')
 ON CONFLICT(owner_user_id,payload_sha256) DO NOTHING;
 SELECT * INTO v_receipt FROM private.cwl_portable_backup_v2_witnesses
 WHERE owner_user_id=v_actor AND payload_sha256=v_digest;
 IF NOT FOUND OR v_receipt.source_clan_ids IS DISTINCT FROM v_ids
 OR v_receipt.source_clash_tags IS DISTINCT FROM v_tags
 OR v_receipt.snapshot_at IS DISTINCT FROM v_snapshot->>'created_at' THEN
  RAISE EXCEPTION 'Conflicting format-2 witness' USING ERRCODE='40001';
 END IF;
 RETURN pg_catalog.jsonb_build_object('snapshot',v_snapshot,'server_receipt',
   pg_catalog.jsonb_build_object('id',v_receipt.id,'payload_sha256',v_digest,
     'owner_user_id',v_actor,'snapshot_at',v_receipt.snapshot_at));
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_issue_owned_backup_witness_v2(uuid[]) FROM PUBLIC,anon,authenticated,service_role;

-- Verification is private, read-only and independent of the old receipt table.
-- Future restore callers must additionally enforce ownership/tag/pristine/CAS.
CREATE FUNCTION private.cwl_verify_owned_backup_witness_v2(p_receipt uuid,p_payload jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $fn$
DECLARE
 v_actor uuid:=auth.uid(); v_receipt private.cwl_portable_backup_v2_witnesses%rowtype;
 v_digest text; v_ids uuid[]; v_tags jsonb;
BEGIN
 IF v_actor IS NULL OR p_receipt IS NULL OR p_payload IS NULL
 OR pg_catalog.octet_length(p_payload::text)>67108864 THEN
  RAISE EXCEPTION 'Authenticated format-2 witness required' USING ERRCODE='42501';
 END IF;
 SELECT * INTO v_receipt FROM private.cwl_portable_backup_v2_witnesses
 WHERE id=p_receipt AND owner_user_id=v_actor;
 IF NOT FOUND THEN RAISE EXCEPTION 'Original format-2 witness unavailable' USING ERRCODE='42501'; END IF;
 v_digest:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
   private.cwl_canonical_backup_payload_v2(p_payload)::text,'UTF8')),'hex');
 SELECT pg_catalog.array_agg((c->>'source_clan_id')::uuid ORDER BY c->>'source_clan_id'),
        pg_catalog.jsonb_agg(c->'clash_tag' ORDER BY c->>'source_clan_id')
 INTO v_ids,v_tags FROM pg_catalog.jsonb_array_elements(p_payload->'clans') c;
 IF v_receipt.payload_sha256 IS DISTINCT FROM v_digest OR v_receipt.snapshot_at IS DISTINCT FROM p_payload->>'created_at'
 OR v_receipt.source_clan_ids IS DISTINCT FROM v_ids OR v_receipt.source_clash_tags IS DISTINCT FROM v_tags THEN
  RAISE EXCEPTION 'Format-2 witness does not match payload' USING ERRCODE='22023';
 END IF;
 RETURN true;
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_verify_owned_backup_witness_v2(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
