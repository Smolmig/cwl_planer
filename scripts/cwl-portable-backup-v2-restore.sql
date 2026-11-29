-- #178 Format 2 private restoration candidate. Do not deploy before full review.
-- Requires cwl-portable-backup-v2-export.sql. No client grants, no public RPC.
BEGIN;
CREATE TABLE private.cwl_portable_v2_restore_checkpoints(
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 actor_user_id uuid NOT NULL,
 source_clan_id uuid NOT NULL UNIQUE,
 target_clan_id uuid NOT NULL UNIQUE,
 source_receipt_id uuid NOT NULL REFERENCES private.cwl_portable_backup_v2_witnesses(id),
 source_digest text NOT NULL,
 before_fingerprint text NOT NULL,
 before_snapshot jsonb NOT NULL,
 source_rows bigint NOT NULL,
 before_revision bigint NOT NULL,
 after_revision bigint NOT NULL,
 created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
ALTER TABLE private.cwl_portable_v2_restore_checkpoints ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_portable_v2_restore_checkpoints FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.cwl_restore_v2_member(p_receipt_id uuid, p_payload jsonb, p_source_index integer, p_target_clan_ids uuid[], p_target_clan_id uuid, p_expected_revision bigint, p_expected_target_fingerprint text, p_apply boolean, p_confirmation text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
DECLARE
 v_actor uuid:=auth.uid();
 v_proof jsonb;
 v_src jsonb;
 v_src_id uuid;
 v_src_tag text;
 v_target_tag text;
 v_before jsonb;
 v_after jsonb;
 v_src_tables jsonb;
 v_target_tables jsonb;
 v_after_tables jsonb;
 v_original_target_profile jsonb;
 v_original_target_revision bigint;
 v_src_profile jsonb;
 v_src_profile_row jsonb;
 v_review_rows jsonb;
 v_row jsonb;
 v_set record;
 v_insert_sql text;
 v_table_count integer:=0;
 v_restored_rows integer:=0;
 v_locked_count integer:=0;
 v_new_revision bigint;
 v_new_profile jsonb;
 v_checkpoint uuid;
 v_target_digest text;
 v_source_identities jsonb;
 v_missing_auth integer;
 v_expected jsonb;
 v_actual jsonb;
 v_expected_group jsonb;
 v_actual_group jsonb;
 v_key text;
 v_expected_n bigint;
 v_actual_n bigint;
BEGIN
 IF v_actor IS NULL OR p_receipt_id IS NULL OR
    p_target_clan_id IS NULL OR p_expected_revision IS NULL OR
    p_expected_revision<1 OR p_apply IS NULL OR
    pg_catalog.jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR
    pg_catalog.octet_length(p_payload::text)>67108864 THEN
   RAISE EXCEPTION 'Original owner, payload, target and revision required'
     USING ERRCODE='42501';
 END IF;
 IF p_apply AND (p_confirmation IS DISTINCT FROM 'RESTORE_ORIGINAL_TO_EMPTY_CLAN'
      OR COALESCE(p_expected_target_fingerprint,'') !~ '^[0-9a-f]{64}) THEN
   RAISE EXCEPTION 'Reconfirm the current pristine-clan target fingerprint and restore scope'
     USING ERRCODE='42501';
 END IF;
 IF pg_catalog.jsonb_typeof(p_payload->'clans') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_array_length(p_payload->'clans')<>pg_catalog.cardinality(p_target_clan_ids)
    OR pg_catalog.cardinality(p_target_clan_ids) NOT BETWEEN 1 AND 10
    OR p_source_index IS NULL OR p_source_index<0
    OR p_source_index>=pg_catalog.cardinality(p_target_clan_ids)
    OR p_target_clan_ids[p_source_index+1] IS DISTINCT FROM p_target_clan_id THEN
   RAISE EXCEPTION 'Each signed source must map once to its exact authorized replacement target'
     USING ERRCODE='22023';
 END IF;
 v_src:=p_payload->'clans'->p_source_index;
 v_src_tag:=v_src->>'clash_tag';
 IF (v_src->>'source_clan_id') !~
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
   RAISE EXCEPTION 'Invalid original source clan ID' USING ERRCODE='22023';
 END IF;
 v_src_id:=(v_src->>'source_clan_id')::uuid;
 IF v_src_id=p_target_clan_id THEN
   RAISE EXCEPTION 'This is not a fresh replacement target; same-clan history restore is separate'
     USING ERRCODE='22023';
 END IF;
 IF p_apply THEN
   PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(p_target_clan_id::text,424242));
 END IF;
 SELECT c.clash_tag INTO v_target_tag
 FROM public.cwl_clans c
 JOIN public.cwl_clan_memberships m
   ON m.clan_id=c.id AND m.user_id=v_actor AND m.role='owner'
 WHERE c.id=p_target_clan_id AND c.owner_user_id=v_actor;
 IF NOT FOUND OR v_target_tag IS DISTINCT FROM v_src_tag THEN
   RAISE EXCEPTION 'Fresh target is not owned, linked and the identical Clash clan tag'
     USING ERRCODE='42501';
 END IF;
 -- A digest from a browser JSON file is not historic collector evidence.
 -- Re-evaluate a protected private SQL receipt on every preview and apply.
 IF NOT private.cwl_verify_owned_backup_witness_v2(p_receipt_id,p_payload) THEN
   RAISE EXCEPTION 'Original format-2 witness required' USING ERRCODE='42501';
 END IF;
 SELECT pg_catalog.jsonb_build_object('payload_sha256',payload_sha256)
 INTO v_proof FROM private.cwl_portable_backup_v2_witnesses WHERE id=p_receipt_id AND owner_user_id=v_actor;
 IF EXISTS (SELECT 1 FROM public.cwl_clans WHERE id=v_src_id) THEN
   RAISE EXCEPTION 'Original clan still exists; replacement restore not permitted' USING ERRCODE='40001';
 END IF;
 IF EXISTS (SELECT 1 FROM private.cwl_portable_v2_restore_checkpoints WHERE source_clan_id=v_src_id OR target_clan_id=p_target_clan_id) THEN
   RAISE EXCEPTION 'Original clan or replacement has already been restored' USING ERRCODE='40001';
 END IF;
 IF p_apply THEN
   PERFORM 1 FROM public.cwl_clans WHERE id=p_target_clan_id FOR UPDATE;
   SELECT revision,profile_json
     INTO v_original_target_revision,v_original_target_profile
   FROM public.cwl_cloud_profiles
   WHERE clan_id=p_target_clan_id FOR UPDATE;
 ELSE
   SELECT revision,profile_json
     INTO v_original_target_revision,v_original_target_profile
   FROM public.cwl_cloud_profiles WHERE clan_id=p_target_clan_id;
 END IF;
 IF NOT FOUND OR v_original_target_revision IS DISTINCT FROM p_expected_revision THEN
   RAISE EXCEPTION 'Target plan changed since preview'
     USING ERRCODE='40001';
 END IF;
 IF p_apply THEN
   PERFORM 1 FROM public.cwl_plan_review_state
    WHERE clan_id=p_target_clan_id FOR UPDATE;
 END IF;
 -- BEGIN FEATURE-EMPTY GUARD #178
 -- Apply holds FOR UPDATE on the clan parent before this check. The six
 -- child tables have immediate foreign keys to that parent. At READ
 -- COMMITTED a child insert that committed before the lock is visible;
 -- subsequent inserts cannot acquire their FK key-share lock until commit.
 IF p_apply AND pg_catalog.current_setting('transaction_isolation') <> 'read committed' THEN
   RAISE EXCEPTION 'Backup restore requires READ COMMITTED; retry in a fresh transaction'
     USING ERRCODE='40001';
 END IF;
 IF EXISTS (SELECT 1 FROM public.cwl_goldpass_raffles WHERE clan_id=p_target_clan_id)
    OR EXISTS (SELECT 1 FROM public.cwl_activity_campaigns WHERE clan_id=p_target_clan_id)
    OR EXISTS (SELECT 1 FROM public.cwl_activity_member_marks WHERE clan_id=p_target_clan_id)
    OR EXISTS (SELECT 1 FROM public.cwl_activity_account_links WHERE clan_id=p_target_clan_id)
    OR EXISTS (SELECT 1 FROM public.cwl_strategic_assignments WHERE clan_id=p_target_clan_id)
    OR EXISTS (SELECT 1 FROM public.cwl_strategic_recompute_claims WHERE clan_id=p_target_clan_id) THEN
   RAISE EXCEPTION 'Replacement clan already contains raffle, member metadata or strategic planning data'
     USING ERRCODE='40001';
 END IF;
 -- END FEATURE-EMPTY GUARD #178
 v_before:=private.cwl_export_owned_backup_v2(ARRAY[p_target_clan_id]);
 v_target_digest:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
   private.cwl_canonical_backup_payload_v2(
     pg_catalog.jsonb_set(v_before,'{created_at}','"1970-01-01T00:00:00Z"'::jsonb))::text,'UTF8')),'hex');
 IF p_apply AND v_target_digest IS DISTINCT FROM p_expected_target_fingerprint THEN
   RAISE EXCEPTION 'Target data changed after comparison; refusing to overwrite any work'
     USING ERRCODE='40001';
 END IF;
 v_src_tables:=v_src->'tables';
 v_target_tables:=v_before->'clans'->0->'tables';
 IF pg_catalog.jsonb_typeof(v_src_tables) IS DISTINCT FROM 'object'
  OR pg_catalog.jsonb_typeof(v_target_tables) IS DISTINCT FROM 'object'
  OR (SELECT count(*) FROM pg_catalog.jsonb_object_keys(v_src_tables))<>21
  OR (SELECT count(*) FROM pg_catalog.jsonb_object_keys(v_target_tables))<>21 THEN
   RAISE EXCEPTION 'Signed snapshot and empty target must each provide all 21 datasets'
     USING ERRCODE='22023';
 END IF;
 IF pg_catalog.jsonb_array_length(v_src_tables->'cwl_cloud_profiles') IS DISTINCT FROM 1
 OR pg_catalog.jsonb_array_length(v_target_tables->'cwl_cloud_profiles') IS DISTINCT FROM 1 THEN
   RAISE EXCEPTION 'Both original and replacement require exactly one Cloud profile'
     USING ERRCODE='22023';
 END IF;
 v_src_profile_row:=v_src_tables->'cwl_cloud_profiles'->0;
 v_src_profile:=v_src_profile_row->'profile_json';
 IF v_src_profile_row->>'data_version' IS DISTINCT FROM '9'
    OR pg_catalog.jsonb_typeof(v_src_profile) IS DISTINCT FROM 'object'
    OR pg_catalog.jsonb_typeof(v_src_profile->'members') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_typeof(v_src_profile->'archives') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_typeof(v_src_profile->'archivedMembers') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_typeof(v_src_profile->'dayGoals') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_typeof(v_src_profile->'config') IS DISTINCT FROM 'object'
    OR pg_catalog.jsonb_typeof(v_src_profile->'cwlLive') IS DISTINCT FROM 'object'
    OR pg_catalog.jsonb_typeof(v_src_profile->'locks') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_array_length(v_src_profile->'locks')<>7
    OR pg_catalog.octet_length(v_src_profile::text)>5242880 THEN
   RAISE EXCEPTION 'Original v9 Cloud profile cannot safely be reconstructed'
     USING ERRCODE='22023';
 END IF;
 -- Strong empty-target gate: archive, completed war, collector evidence,
 -- decisions, configured clan rules and historical plans always block.
 IF pg_catalog.jsonb_typeof(v_original_target_profile) IS DISTINCT FROM 'object'
    OR v_original_target_profile->'members' IS DISTINCT FROM '[]'::jsonb
    OR v_original_target_profile->'archivedMembers' IS DISTINCT FROM '[]'::jsonb
    OR v_original_target_profile->'archives' IS DISTINCT FROM '[]'::jsonb
    OR pg_catalog.jsonb_typeof(v_original_target_profile->'locks') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_array_length(v_original_target_profile->'locks')<>7
    OR v_original_target_profile#>'{cwlLive,rounds}' IS DISTINCT FROM '[]'::jsonb
    OR COALESCE((v_original_target_profile#>>'{cwlLive,warCount}')::integer,0)<>0
    OR EXISTS (
      SELECT 1 FROM pg_catalog.jsonb_array_elements(v_original_target_profile->'locks') d(day)
      WHERE d.day->>'locked' IS DISTINCT FROM 'false'
         OR COALESCE(d.day->>'warTag','')<>''
         OR COALESCE(d.day->>'endTime','')<>''
         OR d.day->'lineup' IS DISTINCT FROM '[]'::jsonb
         OR d.day->'snapshots' IS DISTINCT FROM '{}'::jsonb
    ) THEN
   RAISE EXCEPTION 'Only an unused replacement with seven empty, unlocked CWL days is eligible'
     USING ERRCODE='40001';
 END IF;
 IF pg_catalog.jsonb_array_length(v_target_tables->'cwl_change_events')>1
   OR EXISTS(
    SELECT 1 FROM pg_catalog.jsonb_array_elements(v_target_tables->'cwl_change_events') e(row_data)
    WHERE e.row_data->>'event_type' IS DISTINCT FROM 'profile_created'
   ) THEN
   RAISE EXCEPTION 'Target already contains non-creation audit activity'
     USING ERRCODE='40001';
 END IF;
 v_review_rows:=v_target_tables->'cwl_plan_review_state';
 IF pg_catalog.jsonb_array_length(v_review_rows)>1 OR EXISTS(
    SELECT 1 FROM pg_catalog.jsonb_array_elements(v_review_rows) r(row_data)
    WHERE r.row_data->>'locked' IS DISTINCT FROM 'false'
       OR r.row_data->>'locked_by' IS NOT NULL
       OR r.row_data->>'locked_at' IS NOT NULL
   ) THEN
   RAISE EXCEPTION 'Existing target plan approval state cannot be replaced'
     USING ERRCODE='40001';
 END IF;
 -- No other table may contain even one row. In particular, not even a
 -- partially-verified API war or a custom clan rule may be overwritten.
 FOR v_set IN SELECT * FROM (VALUES
  ('cwl_stat_wars','war_key,war_type,started_at,team_size,opponent_tag,opponent_name,source,roster_tags,finalized,updated_at,missed_log_complete,source_clash_tag','r."war_key",r."war_type",r."started_at",r."team_size",r."opponent_tag",r."opponent_name",r."source",r."roster_tags",r."finalized",r."updated_at",r."missed_log_complete",r."source_clash_tag"'),
  ('cwl_stat_attacks','war_key,attacker_tag,attack_order,attacker_name,attacker_th,defender_tag,defender_name,defender_th,stars,destruction,created_at','r."war_key",r."attacker_tag",r."attack_order",r."attacker_name",r."attacker_th",r."defender_tag",r."defender_name",r."defender_th",r."stars",r."destruction",r."created_at"'),
  ('cwl_stat_missed','war_key,player_tag,player_name,missed_count,created_at','r."war_key",r."player_tag",r."player_name",r."missed_count",r."created_at"'),
  ('cwl_group_archives','season,clan_tag,group_json,created_at,updated_at','r."season",r."clan_tag",r."group_json",r."created_at",r."updated_at"'),
  ('cwl_own_lineup_archives','season,day,war_tag,state,team_size,lineup_json,created_at,updated_at','r."season",r."day",r."war_tag",r."state",r."team_size",r."lineup_json",r."created_at",r."updated_at"'),
  ('cwl_profile_snapshots','revision,profile_json,created_at','r."revision",r."profile_json",r."created_at"'),
  ('cwl_change_events','actor_id,revision,event_type,details,created_at','r."actor_id",r."revision",r."event_type",r."details",r."created_at"'),
  ('cwl_plan_suggestions','cycle_id,author_id,base_revision,suggested_profile,status,submitted_at,decided_at,decided_by','r."cycle_id",r."author_id",r."base_revision",r."suggested_profile",r."status",r."submitted_at",r."decided_at",r."decided_by"'),
  ('cwl_missed_owner_decisions','season,war_key,day,target_day,player_tag,decision,note,actor_id,created_at','r."season",r."war_key",r."day",r."target_day",r."player_tag",r."decision",r."note",r."actor_id",r."created_at"'),
  ('cwl_clan_member_tenure','source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present,confirmed_seconds,observed_visits,last_clash_rank,last_clash_rank_at,rank_before_leave,rank_before_leave_at,last_donations,last_donations_at,last_donation_increase_at,last_donation_increase_by','r."source_clash_tag",r."player_tag",r."first_observed_at",r."last_present_at",r."last_observed_at",r."state_changed_at",r."is_present",r."confirmed_seconds",r."observed_visits",r."last_clash_rank",r."last_clash_rank_at",r."rank_before_leave",r."rank_before_leave_at",r."last_donations",r."last_donations_at",r."last_donation_increase_at",r."last_donation_increase_by"'),
  ('cwl_clan_management_rules','performance_enabled,performance_min_days,performance_min_attacks,performance_three_star_percent,performance_lookback_days,loyalty_min_days,absence_reset_days,revision,updated_at,loyalty_enabled,loyalty_min_donations,loyalty_min_active_days,loyalty_lookback_days','r."performance_enabled",r."performance_min_days",r."performance_min_attacks",r."performance_three_star_percent",r."performance_lookback_days",r."loyalty_min_days",r."absence_reset_days",r."revision",r."updated_at",r."loyalty_enabled",r."loyalty_min_donations",r."loyalty_min_active_days",r."loyalty_lookback_days"'),
  ('cwl_clan_donation_observations','source_clash_tag,player_tag,observed_at,positive_delta','r."source_clash_tag",r."player_tag",r."observed_at",r."positive_delta"'),
  ('cwl_clan_absence_observations','source_clash_tag,player_tag,prior_visit_number,leave_observed_at,last_absent_observed_at,return_observed_at,observed_absent_snapshots,current_streak_seconds,max_streak_seconds','r."source_clash_tag",r."player_tag",r."prior_visit_number",r."leave_observed_at",r."last_absent_observed_at",r."return_observed_at",r."observed_absent_snapshots",r."current_streak_seconds",r."max_streak_seconds"'),
  ('cwl_clan_review_decisions','source_clash_tag,player_tag,review_kind,disposition,evidence_fingerprint,revision,updated_at','r."source_clash_tag",r."player_tag",r."review_kind",r."disposition",r."evidence_fingerprint",r."revision",r."updated_at"'),
  ('cwl_clan_cw_missed_decisions','source_clash_tag,war_key,player_tag,decision,note,actor_id,created_at','r."source_clash_tag",r."war_key",r."player_tag",r."decision",r."note",r."actor_id",r."created_at"')
,
  ('cwl_goldpass_raffles','season,clan_tag,revision,rules,eligibility,organizer_confirmed,official,updated_at,updated_by','r."season",r."clan_tag",r."revision",r."rules",r."eligibility",r."organizer_confirmed",r."official",r."updated_at",r."updated_by"'),
  ('cwl_activity_campaigns','id,clan_tag,title,start_date,end_date,rules,decisions,revision,official,created_at,updated_at','r."id",r."clan_tag",r."title",r."start_date",r."end_date",r."rules",r."decisions",r."revision",r."official",r."created_at",r."updated_at"'),
  ('cwl_activity_member_marks','clan_tag,player_tag,discord,updated_at','r."clan_tag",r."player_tag",r."discord",r."updated_at"'),
  ('cwl_activity_account_links','clan_tag,player_tag,primary_tag,updated_at','r."clan_tag",r."player_tag",r."primary_tag",r."updated_at"')
 ) AS contract(table_name,insert_columns,select_columns)
 LOOP
   v_row:=v_src_tables->v_set.table_name;
   IF pg_catalog.jsonb_typeof(v_row) IS DISTINCT FROM 'array'
     OR pg_catalog.jsonb_array_length(v_row)>100000
     OR pg_catalog.jsonb_typeof(v_target_tables->v_set.table_name) IS DISTINCT FROM 'array' THEN
     RAISE EXCEPTION 'Corrupt or oversized signed 21-table dataset'
       USING ERRCODE='22023';
   END IF;
   IF v_set.table_name NOT IN ('cwl_change_events')
      AND pg_catalog.jsonb_array_length(v_target_tables->v_set.table_name)<>0 THEN
     RAISE EXCEPTION 'Replacement clan is no longer empty; restore is forbidden'
       USING ERRCODE='40001';
   END IF;
   v_restored_rows:=v_restored_rows+pg_catalog.jsonb_array_length(v_row);
   v_table_count:=v_table_count+1;
 END LOOP;
 IF pg_catalog.jsonb_typeof(v_src_tables->'cwl_plan_review_state') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_array_length(v_src_tables->'cwl_plan_review_state')>1 THEN
   RAISE EXCEPTION 'Original plan review state is not valid'
     USING ERRCODE='22023';
 END IF;
 -- The campaign ID is globally stable: never generate a new ID for an
 -- existing official draw. A remaining copy anywhere blocks this restore.
 IF EXISTS (SELECT 1 FROM pg_catalog.jsonb_array_elements(v_src_tables->'cwl_activity_campaigns') r
    JOIN public.cwl_activity_campaigns c ON c.id=(r->>'id')::uuid)
 OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_array_elements(v_src_tables->'cwl_goldpass_raffles') r
    JOIN public.cwl_goldpass_raffles g ON g.clan_tag=r->>'clan_tag' AND g.season=r->>'season') THEN
   RAISE EXCEPTION 'Raffle or campaign identity already exists' USING ERRCODE='40001';
 END IF;
 -- A backup from a previous clan tag must retain history, but avoid copying
 -- another tag's active raffle into the replacement without explicit review.
 IF EXISTS (SELECT 1 FROM pg_catalog.jsonb_array_elements(v_src_tables->'cwl_goldpass_raffles') r
    WHERE r->>'clan_tag' IS DISTINCT FROM v_src_tag)
 OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_array_elements(v_src_tables->'cwl_activity_campaigns') r
    WHERE r->>'clan_tag' IS DISTINCT FROM v_src_tag) THEN
   RAISE EXCEPTION 'Historical raffle tag requires separate recovery review' USING ERRCODE='22023';
 END IF;
 -- Verify that every non-null historical actor (rather than silently
 -- substituting the current actor) still exists in this Auth database.
 SELECT count(*) INTO v_missing_auth
 FROM (SELECT DISTINCT u.actor_id FROM (
   SELECT x.value->>'actor_id' AS actor_id FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_change_events') x
   UNION ALL SELECT x.value->>'actor_id' FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_missed_owner_decisions') x
   UNION ALL SELECT x.value->>'actor_id' FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_clan_cw_missed_decisions') x
   UNION ALL SELECT x.value->>'author_id' FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_plan_suggestions') x
   UNION ALL SELECT x.value->>'decided_by' FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_plan_suggestions') x
   UNION ALL SELECT x.value->>'locked_by' FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_plan_review_state') x
   UNION ALL SELECT x.value->>'updated_by' FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_goldpass_raffles') x
 ) u WHERE u.actor_id IS NOT NULL) names
 WHERE NOT EXISTS (SELECT 1 FROM auth.users a WHERE a.id::text=names.actor_id);
 IF v_missing_auth>0 THEN
   RAISE EXCEPTION 'Historical author account missing: cannot recreate user, provenance or membership'
     USING ERRCODE='23503';
 END IF;
 SELECT count(*) INTO v_locked_count
 FROM pg_catalog.jsonb_array_elements(v_src_profile->'locks') d(day)
 WHERE d.day->>'locked'='true';
 IF NOT p_apply THEN
   RETURN pg_catalog.jsonb_build_object(
    'scope','verified-pristine-new-clan-21-datasets',
    'source_clan_id',v_src_id,'target_clan_id',p_target_clan_id,
    'original_receipt_id',p_receipt_id,'original_digest',v_proof->>'payload_sha256',
    'target_fingerprint',v_target_digest,
    'expected_revision',v_original_target_revision,
    'source_rows',v_restored_rows,'restored_table_count',21,
    'source_locked_days',v_locked_count,
    'source_archive_rows',pg_catalog.jsonb_array_length(v_src_tables->'cwl_group_archives')
      +pg_catalog.jsonb_array_length(v_src_tables->'cwl_own_lineup_archives'),
    'applied',false,'mutation_permitted',false,'public_full_restore_available',false,
    'warning','Only unused owner-linked replacement clan; original authors preserved, synthetic target audit remains, source receipt must survive'
   );
 END IF;
 INSERT INTO private.cwl_portable_v2_restore_checkpoints(
  actor_user_id,source_clan_id,target_clan_id,source_receipt_id,
  source_digest,before_fingerprint,before_snapshot,source_rows,
  before_revision,after_revision
 ) VALUES (
  v_actor,v_src_id,p_target_clan_id,p_receipt_id,
  v_proof->>'payload_sha256',v_target_digest,v_before,
  v_restored_rows+1,v_original_target_revision,v_original_target_revision+1
 ) RETURNING id INTO v_checkpoint;
 -- Restores the ENTIRE signed profile JSON, including 7 historical day locks,
 -- all members, archives and live observations. Normal profile guards,
 -- bump-revision and a current-actor audit event intentionally remain active.
 UPDATE public.cwl_cloud_profiles
   SET profile_json=v_src_profile
   WHERE clan_id=p_target_clan_id AND revision=v_original_target_revision
   RETURNING revision,profile_json INTO v_new_revision,v_new_profile;
 IF NOT FOUND OR v_new_revision IS DISTINCT FROM v_original_target_revision+1
     OR v_new_profile IS DISTINCT FROM v_src_profile THEN
   RAISE EXCEPTION 'Source plan content, trigger revision or CAS mismatch; whole restore rolled back'
     USING ERRCODE='40001';
 END IF;
 -- Auto-snapshot creates a synthetic empty-target profile on plan UPDATE.
 -- A genuinely fresh target had NO snapshots before this transaction; remove
 -- only that just-generated blank predecessor, then insert real source history.
 DELETE FROM public.cwl_profile_snapshots
  WHERE clan_id=p_target_clan_id AND revision=v_original_target_revision
   AND profile_json=v_original_target_profile;
 IF pg_catalog.jsonb_array_length(v_src_tables->'cwl_plan_review_state')=1 THEN
   v_row:=v_src_tables->'cwl_plan_review_state'->0;
   IF pg_catalog.jsonb_array_length(v_review_rows)=1 THEN
     UPDATE public.cwl_plan_review_state s
     SET cycle_id=(v_row->>'cycle_id')::uuid,
         season=v_row->>'season',
         locked=(v_row->>'locked')::boolean,
         locked_by=(v_row->>'locked_by')::uuid,
         locked_at=(v_row->>'locked_at')::timestamptz,
         updated_at=(v_row->>'updated_at')::timestamptz
     WHERE s.clan_id=p_target_clan_id;
   ELSE
     INSERT INTO public.cwl_plan_review_state (
      clan_id,cycle_id,season,locked,locked_by,locked_at,updated_at)
     SELECT p_target_clan_id,r.cycle_id,r.season,r.locked,r.locked_by,
       r.locked_at,r.updated_at
     FROM pg_catalog.jsonb_populate_record(
       NULL::public.cwl_plan_review_state,v_row) r;
   END IF;
 ELSIF pg_catalog.jsonb_array_length(v_review_rows)=1 THEN
   -- Pristine, unlocked target approval stub, never an active review.
   DELETE FROM public.cwl_plan_review_state WHERE clan_id=p_target_clan_id;
 END IF;
 -- Fixed dependency order: wars before attacks/misses; member-tenure before
 -- donation/absence/review evidence. Historical identity PKs are regenerated
 -- from target sequences/default gen_random_uuid(). No attack key rewrites.
 FOR v_set IN SELECT * FROM (VALUES
  ('cwl_stat_wars','war_key,war_type,started_at,team_size,opponent_tag,opponent_name,source,roster_tags,finalized,updated_at,missed_log_complete,source_clash_tag','r."war_key",r."war_type",r."started_at",r."team_size",r."opponent_tag",r."opponent_name",r."source",r."roster_tags",r."finalized",r."updated_at",r."missed_log_complete",r."source_clash_tag"'),
  ('cwl_stat_attacks','war_key,attacker_tag,attack_order,attacker_name,attacker_th,defender_tag,defender_name,defender_th,stars,destruction,created_at','r."war_key",r."attacker_tag",r."attack_order",r."attacker_name",r."attacker_th",r."defender_tag",r."defender_name",r."defender_th",r."stars",r."destruction",r."created_at"'),
  ('cwl_stat_missed','war_key,player_tag,player_name,missed_count,created_at','r."war_key",r."player_tag",r."player_name",r."missed_count",r."created_at"'),
  ('cwl_group_archives','season,clan_tag,group_json,created_at,updated_at','r."season",r."clan_tag",r."group_json",r."created_at",r."updated_at"'),
  ('cwl_own_lineup_archives','season,day,war_tag,state,team_size,lineup_json,created_at,updated_at','r."season",r."day",r."war_tag",r."state",r."team_size",r."lineup_json",r."created_at",r."updated_at"'),
  ('cwl_profile_snapshots','revision,profile_json,created_at','r."revision",r."profile_json",r."created_at"'),
  ('cwl_change_events','actor_id,revision,event_type,details,created_at','r."actor_id",r."revision",r."event_type",r."details",r."created_at"'),
  ('cwl_plan_suggestions','cycle_id,author_id,base_revision,suggested_profile,status,submitted_at,decided_at,decided_by','r."cycle_id",r."author_id",r."base_revision",r."suggested_profile",r."status",r."submitted_at",r."decided_at",r."decided_by"'),
  ('cwl_missed_owner_decisions','season,war_key,day,target_day,player_tag,decision,note,actor_id,created_at','r."season",r."war_key",r."day",r."target_day",r."player_tag",r."decision",r."note",r."actor_id",r."created_at"'),
  ('cwl_clan_member_tenure','source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present,confirmed_seconds,observed_visits,last_clash_rank,last_clash_rank_at,rank_before_leave,rank_before_leave_at,last_donations,last_donations_at,last_donation_increase_at,last_donation_increase_by','r."source_clash_tag",r."player_tag",r."first_observed_at",r."last_present_at",r."last_observed_at",r."state_changed_at",r."is_present",r."confirmed_seconds",r."observed_visits",r."last_clash_rank",r."last_clash_rank_at",r."rank_before_leave",r."rank_before_leave_at",r."last_donations",r."last_donations_at",r."last_donation_increase_at",r."last_donation_increase_by"'),
  ('cwl_clan_management_rules','performance_enabled,performance_min_days,performance_min_attacks,performance_three_star_percent,performance_lookback_days,loyalty_min_days,absence_reset_days,revision,updated_at,loyalty_enabled,loyalty_min_donations,loyalty_min_active_days,loyalty_lookback_days','r."performance_enabled",r."performance_min_days",r."performance_min_attacks",r."performance_three_star_percent",r."performance_lookback_days",r."loyalty_min_days",r."absence_reset_days",r."revision",r."updated_at",r."loyalty_enabled",r."loyalty_min_donations",r."loyalty_min_active_days",r."loyalty_lookback_days"'),
  ('cwl_clan_donation_observations','source_clash_tag,player_tag,observed_at,positive_delta','r."source_clash_tag",r."player_tag",r."observed_at",r."positive_delta"'),
  ('cwl_clan_absence_observations','source_clash_tag,player_tag,prior_visit_number,leave_observed_at,last_absent_observed_at,return_observed_at,observed_absent_snapshots,current_streak_seconds,max_streak_seconds','r."source_clash_tag",r."player_tag",r."prior_visit_number",r."leave_observed_at",r."last_absent_observed_at",r."return_observed_at",r."observed_absent_snapshots",r."current_streak_seconds",r."max_streak_seconds"'),
  ('cwl_clan_review_decisions','source_clash_tag,player_tag,review_kind,disposition,evidence_fingerprint,revision,updated_at','r."source_clash_tag",r."player_tag",r."review_kind",r."disposition",r."evidence_fingerprint",r."revision",r."updated_at"'),
  ('cwl_clan_cw_missed_decisions','source_clash_tag,war_key,player_tag,decision,note,actor_id,created_at','r."source_clash_tag",r."war_key",r."player_tag",r."decision",r."note",r."actor_id",r."created_at"')
,
  ('cwl_goldpass_raffles','season,clan_tag,revision,rules,eligibility,organizer_confirmed,official,updated_at,updated_by','r."season",r."clan_tag",r."revision",r."rules",r."eligibility",r."organizer_confirmed",r."official",r."updated_at",r."updated_by"'),
  ('cwl_activity_campaigns','id,clan_tag,title,start_date,end_date,rules,decisions,revision,official,created_at,updated_at','r."id",r."clan_tag",r."title",r."start_date",r."end_date",r."rules",r."decisions",r."revision",r."official",r."created_at",r."updated_at"'),
  ('cwl_activity_member_marks','clan_tag,player_tag,discord,updated_at','r."clan_tag",r."player_tag",r."discord",r."updated_at"'),
  ('cwl_activity_account_links','clan_tag,player_tag,primary_tag,updated_at','r."clan_tag",r."player_tag",r."primary_tag",r."updated_at"')
 ) AS contract(table_name,insert_columns,select_columns)
 LOOP
   v_insert_sql:=pg_catalog.format(
     'INSERT INTO public.%I (clan_id,%s) SELECT $1::uuid,%s FROM pg_catalog.jsonb_populate_recordset(NULL::public.%I,$2) AS r',
     v_set.table_name,v_set.insert_columns,v_set.select_columns,v_set.table_name);
   EXECUTE v_insert_sql USING p_target_clan_id,v_src_tables->v_set.table_name;
 END LOOP;
 -- Canonical 21-table postcondition: for every source business data row,
 -- target preserves every original field except its tenant UUID and surrogate
 -- generated PK. Source audit/decision creators are NEVER rewritten.
 v_after:=private.cwl_export_owned_backup_v2(ARRAY[p_target_clan_id]);
 v_after_tables:=v_after->'clans'->0->'tables';
 IF v_after_tables->'cwl_cloud_profiles'->0->'profile_json' IS DISTINCT FROM v_src_profile
   OR (v_after_tables->'cwl_cloud_profiles'->0->>'revision')::bigint
       IS DISTINCT FROM v_new_revision THEN
   RAISE EXCEPTION 'Restored profile or revision is not the verified content'
     USING ERRCODE='40001';
 END IF;
 -- Approval state has a stable business identity (the target clan).
 v_expected:=v_src_tables->'cwl_plan_review_state';
 v_actual:=v_after_tables->'cwl_plan_review_state';
 IF (SELECT COALESCE(pg_catalog.jsonb_agg(x.value-'clan_id'),'[]'::jsonb)
       FROM pg_catalog.jsonb_array_elements(v_expected) x)
    IS DISTINCT FROM
    (SELECT COALESCE(pg_catalog.jsonb_agg(x.value-'clan_id'),'[]'::jsonb)
       FROM pg_catalog.jsonb_array_elements(v_actual) x) THEN
   RAISE EXCEPTION 'Restored locked plan approval state differs from original'
     USING ERRCODE='40001';
 END IF;
 FOR v_set IN SELECT * FROM (VALUES
  ('cwl_stat_wars','war_key,war_type,started_at,team_size,opponent_tag,opponent_name,source,roster_tags,finalized,updated_at,missed_log_complete,source_clash_tag','r."war_key",r."war_type",r."started_at",r."team_size",r."opponent_tag",r."opponent_name",r."source",r."roster_tags",r."finalized",r."updated_at",r."missed_log_complete",r."source_clash_tag"'),
  ('cwl_stat_attacks','war_key,attacker_tag,attack_order,attacker_name,attacker_th,defender_tag,defender_name,defender_th,stars,destruction,created_at','r."war_key",r."attacker_tag",r."attack_order",r."attacker_name",r."attacker_th",r."defender_tag",r."defender_name",r."defender_th",r."stars",r."destruction",r."created_at"'),
  ('cwl_stat_missed','war_key,player_tag,player_name,missed_count,created_at','r."war_key",r."player_tag",r."player_name",r."missed_count",r."created_at"'),
  ('cwl_group_archives','season,clan_tag,group_json,created_at,updated_at','r."season",r."clan_tag",r."group_json",r."created_at",r."updated_at"'),
  ('cwl_own_lineup_archives','season,day,war_tag,state,team_size,lineup_json,created_at,updated_at','r."season",r."day",r."war_tag",r."state",r."team_size",r."lineup_json",r."created_at",r."updated_at"'),
  ('cwl_profile_snapshots','revision,profile_json,created_at','r."revision",r."profile_json",r."created_at"'),
  ('cwl_change_events','actor_id,revision,event_type,details,created_at','r."actor_id",r."revision",r."event_type",r."details",r."created_at"'),
  ('cwl_plan_suggestions','cycle_id,author_id,base_revision,suggested_profile,status,submitted_at,decided_at,decided_by','r."cycle_id",r."author_id",r."base_revision",r."suggested_profile",r."status",r."submitted_at",r."decided_at",r."decided_by"'),
  ('cwl_missed_owner_decisions','season,war_key,day,target_day,player_tag,decision,note,actor_id,created_at','r."season",r."war_key",r."day",r."target_day",r."player_tag",r."decision",r."note",r."actor_id",r."created_at"'),
  ('cwl_clan_member_tenure','source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present,confirmed_seconds,observed_visits,last_clash_rank,last_clash_rank_at,rank_before_leave,rank_before_leave_at,last_donations,last_donations_at,last_donation_increase_at,last_donation_increase_by','r."source_clash_tag",r."player_tag",r."first_observed_at",r."last_present_at",r."last_observed_at",r."state_changed_at",r."is_present",r."confirmed_seconds",r."observed_visits",r."last_clash_rank",r."last_clash_rank_at",r."rank_before_leave",r."rank_before_leave_at",r."last_donations",r."last_donations_at",r."last_donation_increase_at",r."last_donation_increase_by"'),
  ('cwl_clan_management_rules','performance_enabled,performance_min_days,performance_min_attacks,performance_three_star_percent,performance_lookback_days,loyalty_min_days,absence_reset_days,revision,updated_at,loyalty_enabled,loyalty_min_donations,loyalty_min_active_days,loyalty_lookback_days','r."performance_enabled",r."performance_min_days",r."performance_min_attacks",r."performance_three_star_percent",r."performance_lookback_days",r."loyalty_min_days",r."absence_reset_days",r."revision",r."updated_at",r."loyalty_enabled",r."loyalty_min_donations",r."loyalty_min_active_days",r."loyalty_lookback_days"'),
  ('cwl_clan_donation_observations','source_clash_tag,player_tag,observed_at,positive_delta','r."source_clash_tag",r."player_tag",r."observed_at",r."positive_delta"'),
  ('cwl_clan_absence_observations','source_clash_tag,player_tag,prior_visit_number,leave_observed_at,last_absent_observed_at,return_observed_at,observed_absent_snapshots,current_streak_seconds,max_streak_seconds','r."source_clash_tag",r."player_tag",r."prior_visit_number",r."leave_observed_at",r."last_absent_observed_at",r."return_observed_at",r."observed_absent_snapshots",r."current_streak_seconds",r."max_streak_seconds"'),
  ('cwl_clan_review_decisions','source_clash_tag,player_tag,review_kind,disposition,evidence_fingerprint,revision,updated_at','r."source_clash_tag",r."player_tag",r."review_kind",r."disposition",r."evidence_fingerprint",r."revision",r."updated_at"'),
  ('cwl_clan_cw_missed_decisions','source_clash_tag,war_key,player_tag,decision,note,actor_id,created_at','r."source_clash_tag",r."war_key",r."player_tag",r."decision",r."note",r."actor_id",r."created_at"')
,
  ('cwl_goldpass_raffles','season,clan_tag,revision,rules,eligibility,organizer_confirmed,official,updated_at,updated_by','r."season",r."clan_tag",r."revision",r."rules",r."eligibility",r."organizer_confirmed",r."official",r."updated_at",r."updated_by"'),
  ('cwl_activity_campaigns','id,clan_tag,title,start_date,end_date,rules,decisions,revision,official,created_at,updated_at','r."id",r."clan_tag",r."title",r."start_date",r."end_date",r."rules",r."decisions",r."revision",r."official",r."created_at",r."updated_at"'),
  ('cwl_activity_member_marks','clan_tag,player_tag,discord,updated_at','r."clan_tag",r."player_tag",r."discord",r."updated_at"'),
  ('cwl_activity_account_links','clan_tag,player_tag,primary_tag,updated_at','r."clan_tag",r."player_tag",r."primary_tag",r."updated_at"')
 ) AS contract(table_name,insert_columns,select_columns)
 LOOP
   v_expected:=v_src_tables->v_set.table_name;
   v_actual:=v_after_tables->v_set.table_name;
   SELECT COALESCE(pg_catalog.jsonb_object_agg(x.key,x.cnt),'{}'::jsonb)
     INTO v_expected_group FROM (
      SELECT (CASE WHEN v_set.table_name='cwl_activity_campaigns' THEN e.value-'clan_id' ELSE e.value-'id'-'clan_id' END)::text AS key,count(*) AS cnt
      FROM pg_catalog.jsonb_array_elements(v_expected) e
      GROUP BY (CASE WHEN v_set.table_name='cwl_activity_campaigns' THEN e.value-'clan_id' ELSE e.value-'id'-'clan_id' END)
     ) x;
   SELECT COALESCE(pg_catalog.jsonb_object_agg(x.key,x.cnt),'{}'::jsonb)
     INTO v_actual_group FROM (
      SELECT (CASE WHEN v_set.table_name='cwl_activity_campaigns' THEN e.value-'clan_id' ELSE e.value-'id'-'clan_id' END)::text AS key,count(*) AS cnt
      FROM pg_catalog.jsonb_array_elements(v_actual) e
      GROUP BY (CASE WHEN v_set.table_name='cwl_activity_campaigns' THEN e.value-'clan_id' ELSE e.value-'id'-'clan_id' END)
     ) x;
   IF v_set.table_name='cwl_change_events' THEN
      -- New owner-created and restore audit are honest additional events,
      -- NEVER substituted for historic source activities.
      FOR v_key,v_expected_n IN SELECT key,(value #>> '{}')::bigint
        FROM pg_catalog.jsonb_each(v_expected_group)
      LOOP
        v_actual_n:=COALESCE((v_actual_group->>v_key)::bigint,0);
        IF v_actual_n<v_expected_n THEN
          RAISE EXCEPTION 'Audit lineage was lost during restore; rollback'
            USING ERRCODE='40001';
        END IF;
      END LOOP;
   ELSIF v_expected_group IS DISTINCT FROM v_actual_group THEN
     RAISE EXCEPTION '21-table restored dataset % differs; rollback',v_set.table_name
       USING ERRCODE='40001';
   END IF;
 END LOOP;
 RETURN pg_catalog.jsonb_build_object(
  'scope','verified-pristine-new-clan-21-datasets',
  'source_clan_id',v_src_id,'target_clan_id',p_target_clan_id,
  'original_receipt_id',p_receipt_id,'checkpoint_id',v_checkpoint,
  'expected_revision',v_original_target_revision,
  'applied_revision',v_new_revision,
  'original_digest',v_proof->>'payload_sha256',
  'source_rows',v_restored_rows,'restored_table_count',21,
  'source_locked_days',v_locked_count,
  'applied',true,'mutation_permitted',false,
  'public_full_restore_available',false,
  'note','Historical evidence retained; restored profile carries a NEW current-actor audit and new revision; generated record IDs remapped'
 );
END;
$function$;) THEN
   RAISE EXCEPTION 'Reconfirm the current pristine-clan target fingerprint and restore scope'
     USING ERRCODE='42501';
 END IF;
 IF pg_catalog.jsonb_typeof(p_payload->'clans') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_array_length(p_payload->'clans')<>pg_catalog.cardinality(p_target_clan_ids)
    OR pg_catalog.cardinality(p_target_clan_ids) NOT BETWEEN 1 AND 10
    OR p_source_index IS NULL OR p_source_index<0
    OR p_source_index>=pg_catalog.cardinality(p_target_clan_ids)
    OR p_target_clan_ids[p_source_index+1] IS DISTINCT FROM p_target_clan_id THEN
   RAISE EXCEPTION 'Each signed source must map once to its exact authorized replacement target'
     USING ERRCODE='22023';
 END IF;
 v_src:=p_payload->'clans'->p_source_index;
 v_src_tag:=v_src->>'clash_tag';
 IF (v_src->>'source_clan_id') !~
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
   RAISE EXCEPTION 'Invalid original source clan ID' USING ERRCODE='22023';
 END IF;
 v_src_id:=(v_src->>'source_clan_id')::uuid;
 IF v_src_id=p_target_clan_id THEN
   RAISE EXCEPTION 'This is not a fresh replacement target; same-clan history restore is separate'
     USING ERRCODE='22023';
 END IF;
 IF p_apply THEN
   PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(p_target_clan_id::text,424242));
 END IF;
 SELECT c.clash_tag INTO v_target_tag
 FROM public.cwl_clans c
 JOIN public.cwl_clan_memberships m
   ON m.clan_id=c.id AND m.user_id=v_actor AND m.role='owner'
 WHERE c.id=p_target_clan_id AND c.owner_user_id=v_actor;
 IF NOT FOUND OR v_target_tag IS DISTINCT FROM v_src_tag THEN
   RAISE EXCEPTION 'Fresh target is not owned, linked and the identical Clash clan tag'
     USING ERRCODE='42501';
 END IF;
 -- A digest from a browser JSON file is not historic collector evidence.
 -- Re-evaluate a protected private SQL receipt on every preview and apply.
 IF NOT private.cwl_verify_owned_backup_witness_v2(p_receipt_id,p_payload) THEN
   RAISE EXCEPTION 'Original format-2 witness required' USING ERRCODE='42501';
 END IF;
 SELECT pg_catalog.jsonb_build_object('payload_sha256',payload_sha256)
 INTO v_proof FROM private.cwl_portable_backup_v2_witnesses WHERE id=p_receipt_id AND owner_user_id=v_actor;
 IF EXISTS (SELECT 1 FROM public.cwl_clans WHERE id=v_src_id) THEN
   RAISE EXCEPTION 'Original clan still exists; replacement restore not permitted' USING ERRCODE='40001';
 END IF;
 IF EXISTS (SELECT 1 FROM private.cwl_portable_v2_restore_checkpoints WHERE source_clan_id=v_src_id OR target_clan_id=p_target_clan_id) THEN
   RAISE EXCEPTION 'Original clan or replacement has already been restored' USING ERRCODE='40001';
 END IF;
 IF p_apply THEN
   PERFORM 1 FROM public.cwl_clans WHERE id=p_target_clan_id FOR UPDATE;
   SELECT revision,profile_json
     INTO v_original_target_revision,v_original_target_profile
   FROM public.cwl_cloud_profiles
   WHERE clan_id=p_target_clan_id FOR UPDATE;
 ELSE
   SELECT revision,profile_json
     INTO v_original_target_revision,v_original_target_profile
   FROM public.cwl_cloud_profiles WHERE clan_id=p_target_clan_id;
 END IF;
 IF NOT FOUND OR v_original_target_revision IS DISTINCT FROM p_expected_revision THEN
   RAISE EXCEPTION 'Target plan changed since preview'
     USING ERRCODE='40001';
 END IF;
 IF p_apply THEN
   PERFORM 1 FROM public.cwl_plan_review_state
    WHERE clan_id=p_target_clan_id FOR UPDATE;
 END IF;
 -- BEGIN FEATURE-EMPTY GUARD #178
 -- Apply holds FOR UPDATE on the clan parent before this check. The six
 -- child tables have immediate foreign keys to that parent. At READ
 -- COMMITTED a child insert that committed before the lock is visible;
 -- subsequent inserts cannot acquire their FK key-share lock until commit.
 IF p_apply AND pg_catalog.current_setting('transaction_isolation') <> 'read committed' THEN
   RAISE EXCEPTION 'Backup restore requires READ COMMITTED; retry in a fresh transaction'
     USING ERRCODE='40001';
 END IF;
 IF EXISTS (SELECT 1 FROM public.cwl_goldpass_raffles WHERE clan_id=p_target_clan_id)
    OR EXISTS (SELECT 1 FROM public.cwl_activity_campaigns WHERE clan_id=p_target_clan_id)
    OR EXISTS (SELECT 1 FROM public.cwl_activity_member_marks WHERE clan_id=p_target_clan_id)
    OR EXISTS (SELECT 1 FROM public.cwl_activity_account_links WHERE clan_id=p_target_clan_id)
    OR EXISTS (SELECT 1 FROM public.cwl_strategic_assignments WHERE clan_id=p_target_clan_id)
    OR EXISTS (SELECT 1 FROM public.cwl_strategic_recompute_claims WHERE clan_id=p_target_clan_id) THEN
   RAISE EXCEPTION 'Replacement clan already contains raffle, member metadata or strategic planning data'
     USING ERRCODE='40001';
 END IF;
 -- END FEATURE-EMPTY GUARD #178
 v_before:=private.cwl_export_owned_backup_v2(ARRAY[p_target_clan_id]);
 v_target_digest:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
   private.cwl_canonical_backup_payload_v2(
     pg_catalog.jsonb_set(v_before,'{created_at}','"1970-01-01T00:00:00Z"'::jsonb))::text,'UTF8')),'hex');
 IF p_apply AND v_target_digest IS DISTINCT FROM p_expected_target_fingerprint THEN
   RAISE EXCEPTION 'Target data changed after comparison; refusing to overwrite any work'
     USING ERRCODE='40001';
 END IF;
 v_src_tables:=v_src->'tables';
 v_target_tables:=v_before->'clans'->0->'tables';
 IF pg_catalog.jsonb_typeof(v_src_tables) IS DISTINCT FROM 'object'
  OR pg_catalog.jsonb_typeof(v_target_tables) IS DISTINCT FROM 'object'
  OR (SELECT count(*) FROM pg_catalog.jsonb_object_keys(v_src_tables))<>21
  OR (SELECT count(*) FROM pg_catalog.jsonb_object_keys(v_target_tables))<>21 THEN
   RAISE EXCEPTION 'Signed snapshot and empty target must each provide all 21 datasets'
     USING ERRCODE='22023';
 END IF;
 IF pg_catalog.jsonb_array_length(v_src_tables->'cwl_cloud_profiles') IS DISTINCT FROM 1
 OR pg_catalog.jsonb_array_length(v_target_tables->'cwl_cloud_profiles') IS DISTINCT FROM 1 THEN
   RAISE EXCEPTION 'Both original and replacement require exactly one Cloud profile'
     USING ERRCODE='22023';
 END IF;
 v_src_profile_row:=v_src_tables->'cwl_cloud_profiles'->0;
 v_src_profile:=v_src_profile_row->'profile_json';
 IF v_src_profile_row->>'data_version' IS DISTINCT FROM '9'
    OR pg_catalog.jsonb_typeof(v_src_profile) IS DISTINCT FROM 'object'
    OR pg_catalog.jsonb_typeof(v_src_profile->'members') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_typeof(v_src_profile->'archives') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_typeof(v_src_profile->'archivedMembers') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_typeof(v_src_profile->'dayGoals') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_typeof(v_src_profile->'config') IS DISTINCT FROM 'object'
    OR pg_catalog.jsonb_typeof(v_src_profile->'cwlLive') IS DISTINCT FROM 'object'
    OR pg_catalog.jsonb_typeof(v_src_profile->'locks') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_array_length(v_src_profile->'locks')<>7
    OR pg_catalog.octet_length(v_src_profile::text)>5242880 THEN
   RAISE EXCEPTION 'Original v9 Cloud profile cannot safely be reconstructed'
     USING ERRCODE='22023';
 END IF;
 -- Strong empty-target gate: archive, completed war, collector evidence,
 -- decisions, configured clan rules and historical plans always block.
 IF pg_catalog.jsonb_typeof(v_original_target_profile) IS DISTINCT FROM 'object'
    OR v_original_target_profile->'members' IS DISTINCT FROM '[]'::jsonb
    OR v_original_target_profile->'archivedMembers' IS DISTINCT FROM '[]'::jsonb
    OR v_original_target_profile->'archives' IS DISTINCT FROM '[]'::jsonb
    OR pg_catalog.jsonb_typeof(v_original_target_profile->'locks') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_array_length(v_original_target_profile->'locks')<>7
    OR v_original_target_profile#>'{cwlLive,rounds}' IS DISTINCT FROM '[]'::jsonb
    OR COALESCE((v_original_target_profile#>>'{cwlLive,warCount}')::integer,0)<>0
    OR EXISTS (
      SELECT 1 FROM pg_catalog.jsonb_array_elements(v_original_target_profile->'locks') d(day)
      WHERE d.day->>'locked' IS DISTINCT FROM 'false'
         OR COALESCE(d.day->>'warTag','')<>''
         OR COALESCE(d.day->>'endTime','')<>''
         OR d.day->'lineup' IS DISTINCT FROM '[]'::jsonb
         OR d.day->'snapshots' IS DISTINCT FROM '{}'::jsonb
    ) THEN
   RAISE EXCEPTION 'Only an unused replacement with seven empty, unlocked CWL days is eligible'
     USING ERRCODE='40001';
 END IF;
 IF pg_catalog.jsonb_array_length(v_target_tables->'cwl_change_events')>1
   OR EXISTS(
    SELECT 1 FROM pg_catalog.jsonb_array_elements(v_target_tables->'cwl_change_events') e(row_data)
    WHERE e.row_data->>'event_type' IS DISTINCT FROM 'profile_created'
   ) THEN
   RAISE EXCEPTION 'Target already contains non-creation audit activity'
     USING ERRCODE='40001';
 END IF;
 v_review_rows:=v_target_tables->'cwl_plan_review_state';
 IF pg_catalog.jsonb_array_length(v_review_rows)>1 OR EXISTS(
    SELECT 1 FROM pg_catalog.jsonb_array_elements(v_review_rows) r(row_data)
    WHERE r.row_data->>'locked' IS DISTINCT FROM 'false'
       OR r.row_data->>'locked_by' IS NOT NULL
       OR r.row_data->>'locked_at' IS NOT NULL
   ) THEN
   RAISE EXCEPTION 'Existing target plan approval state cannot be replaced'
     USING ERRCODE='40001';
 END IF;
 -- No other table may contain even one row. In particular, not even a
 -- partially-verified API war or a custom clan rule may be overwritten.
 FOR v_set IN SELECT * FROM (VALUES
  ('cwl_stat_wars','war_key,war_type,started_at,team_size,opponent_tag,opponent_name,source,roster_tags,finalized,updated_at,missed_log_complete,source_clash_tag','r."war_key",r."war_type",r."started_at",r."team_size",r."opponent_tag",r."opponent_name",r."source",r."roster_tags",r."finalized",r."updated_at",r."missed_log_complete",r."source_clash_tag"'),
  ('cwl_stat_attacks','war_key,attacker_tag,attack_order,attacker_name,attacker_th,defender_tag,defender_name,defender_th,stars,destruction,created_at','r."war_key",r."attacker_tag",r."attack_order",r."attacker_name",r."attacker_th",r."defender_tag",r."defender_name",r."defender_th",r."stars",r."destruction",r."created_at"'),
  ('cwl_stat_missed','war_key,player_tag,player_name,missed_count,created_at','r."war_key",r."player_tag",r."player_name",r."missed_count",r."created_at"'),
  ('cwl_group_archives','season,clan_tag,group_json,created_at,updated_at','r."season",r."clan_tag",r."group_json",r."created_at",r."updated_at"'),
  ('cwl_own_lineup_archives','season,day,war_tag,state,team_size,lineup_json,created_at,updated_at','r."season",r."day",r."war_tag",r."state",r."team_size",r."lineup_json",r."created_at",r."updated_at"'),
  ('cwl_profile_snapshots','revision,profile_json,created_at','r."revision",r."profile_json",r."created_at"'),
  ('cwl_change_events','actor_id,revision,event_type,details,created_at','r."actor_id",r."revision",r."event_type",r."details",r."created_at"'),
  ('cwl_plan_suggestions','cycle_id,author_id,base_revision,suggested_profile,status,submitted_at,decided_at,decided_by','r."cycle_id",r."author_id",r."base_revision",r."suggested_profile",r."status",r."submitted_at",r."decided_at",r."decided_by"'),
  ('cwl_missed_owner_decisions','season,war_key,day,target_day,player_tag,decision,note,actor_id,created_at','r."season",r."war_key",r."day",r."target_day",r."player_tag",r."decision",r."note",r."actor_id",r."created_at"'),
  ('cwl_clan_member_tenure','source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present,confirmed_seconds,observed_visits,last_clash_rank,last_clash_rank_at,rank_before_leave,rank_before_leave_at,last_donations,last_donations_at,last_donation_increase_at,last_donation_increase_by','r."source_clash_tag",r."player_tag",r."first_observed_at",r."last_present_at",r."last_observed_at",r."state_changed_at",r."is_present",r."confirmed_seconds",r."observed_visits",r."last_clash_rank",r."last_clash_rank_at",r."rank_before_leave",r."rank_before_leave_at",r."last_donations",r."last_donations_at",r."last_donation_increase_at",r."last_donation_increase_by"'),
  ('cwl_clan_management_rules','performance_enabled,performance_min_days,performance_min_attacks,performance_three_star_percent,performance_lookback_days,loyalty_min_days,absence_reset_days,revision,updated_at,loyalty_enabled,loyalty_min_donations,loyalty_min_active_days,loyalty_lookback_days','r."performance_enabled",r."performance_min_days",r."performance_min_attacks",r."performance_three_star_percent",r."performance_lookback_days",r."loyalty_min_days",r."absence_reset_days",r."revision",r."updated_at",r."loyalty_enabled",r."loyalty_min_donations",r."loyalty_min_active_days",r."loyalty_lookback_days"'),
  ('cwl_clan_donation_observations','source_clash_tag,player_tag,observed_at,positive_delta','r."source_clash_tag",r."player_tag",r."observed_at",r."positive_delta"'),
  ('cwl_clan_absence_observations','source_clash_tag,player_tag,prior_visit_number,leave_observed_at,last_absent_observed_at,return_observed_at,observed_absent_snapshots,current_streak_seconds,max_streak_seconds','r."source_clash_tag",r."player_tag",r."prior_visit_number",r."leave_observed_at",r."last_absent_observed_at",r."return_observed_at",r."observed_absent_snapshots",r."current_streak_seconds",r."max_streak_seconds"'),
  ('cwl_clan_review_decisions','source_clash_tag,player_tag,review_kind,disposition,evidence_fingerprint,revision,updated_at','r."source_clash_tag",r."player_tag",r."review_kind",r."disposition",r."evidence_fingerprint",r."revision",r."updated_at"'),
  ('cwl_clan_cw_missed_decisions','source_clash_tag,war_key,player_tag,decision,note,actor_id,created_at','r."source_clash_tag",r."war_key",r."player_tag",r."decision",r."note",r."actor_id",r."created_at"')
,
  ('cwl_goldpass_raffles','season,clan_tag,revision,rules,eligibility,organizer_confirmed,official,updated_at,updated_by','r."season",r."clan_tag",r."revision",r."rules",r."eligibility",r."organizer_confirmed",r."official",r."updated_at",r."updated_by"'),
  ('cwl_activity_campaigns','id,clan_tag,title,start_date,end_date,rules,decisions,revision,official,created_at,updated_at','r."id",r."clan_tag",r."title",r."start_date",r."end_date",r."rules",r."decisions",r."revision",r."official",r."created_at",r."updated_at"'),
  ('cwl_activity_member_marks','clan_tag,player_tag,discord,updated_at','r."clan_tag",r."player_tag",r."discord",r."updated_at"'),
  ('cwl_activity_account_links','clan_tag,player_tag,primary_tag,updated_at','r."clan_tag",r."player_tag",r."primary_tag",r."updated_at"')
 ) AS contract(table_name,insert_columns,select_columns)
 LOOP
   v_row:=v_src_tables->v_set.table_name;
   IF pg_catalog.jsonb_typeof(v_row) IS DISTINCT FROM 'array'
     OR pg_catalog.jsonb_array_length(v_row)>100000
     OR pg_catalog.jsonb_typeof(v_target_tables->v_set.table_name) IS DISTINCT FROM 'array' THEN
     RAISE EXCEPTION 'Corrupt or oversized signed 21-table dataset'
       USING ERRCODE='22023';
   END IF;
   IF v_set.table_name NOT IN ('cwl_change_events')
      AND pg_catalog.jsonb_array_length(v_target_tables->v_set.table_name)<>0 THEN
     RAISE EXCEPTION 'Replacement clan is no longer empty; restore is forbidden'
       USING ERRCODE='40001';
   END IF;
   v_restored_rows:=v_restored_rows+pg_catalog.jsonb_array_length(v_row);
   v_table_count:=v_table_count+1;
 END LOOP;
 IF pg_catalog.jsonb_typeof(v_src_tables->'cwl_plan_review_state') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_array_length(v_src_tables->'cwl_plan_review_state')>1 THEN
   RAISE EXCEPTION 'Original plan review state is not valid'
     USING ERRCODE='22023';
 END IF;
 -- The campaign ID is globally stable: never generate a new ID for an
 -- existing official draw. A remaining copy anywhere blocks this restore.
 IF EXISTS (SELECT 1 FROM pg_catalog.jsonb_array_elements(v_src_tables->'cwl_activity_campaigns') r
    JOIN public.cwl_activity_campaigns c ON c.id=(r->>'id')::uuid)
 OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_array_elements(v_src_tables->'cwl_goldpass_raffles') r
    JOIN public.cwl_goldpass_raffles g ON g.clan_tag=r->>'clan_tag' AND g.season=r->>'season') THEN
   RAISE EXCEPTION 'Raffle or campaign identity already exists' USING ERRCODE='40001';
 END IF;
 -- A backup from a previous clan tag must retain history, but avoid copying
 -- another tag's active raffle into the replacement without explicit review.
 IF EXISTS (SELECT 1 FROM pg_catalog.jsonb_array_elements(v_src_tables->'cwl_goldpass_raffles') r
    WHERE r->>'clan_tag' IS DISTINCT FROM v_src_tag)
 OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_array_elements(v_src_tables->'cwl_activity_campaigns') r
    WHERE r->>'clan_tag' IS DISTINCT FROM v_src_tag) THEN
   RAISE EXCEPTION 'Historical raffle tag requires separate recovery review' USING ERRCODE='22023';
 END IF;
 -- Verify that every non-null historical actor (rather than silently
 -- substituting the current actor) still exists in this Auth database.
 SELECT count(*) INTO v_missing_auth
 FROM (SELECT DISTINCT u.actor_id FROM (
   SELECT x.value->>'actor_id' AS actor_id FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_change_events') x
   UNION ALL SELECT x.value->>'actor_id' FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_missed_owner_decisions') x
   UNION ALL SELECT x.value->>'actor_id' FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_clan_cw_missed_decisions') x
   UNION ALL SELECT x.value->>'author_id' FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_plan_suggestions') x
   UNION ALL SELECT x.value->>'decided_by' FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_plan_suggestions') x
   UNION ALL SELECT x.value->>'locked_by' FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_plan_review_state') x
   UNION ALL SELECT x.value->>'updated_by' FROM pg_catalog.jsonb_array_elements(
     v_src_tables->'cwl_goldpass_raffles') x
 ) u WHERE u.actor_id IS NOT NULL) names
 WHERE NOT EXISTS (SELECT 1 FROM auth.users a WHERE a.id::text=names.actor_id);
 IF v_missing_auth>0 THEN
   RAISE EXCEPTION 'Historical author account missing: cannot recreate user, provenance or membership'
     USING ERRCODE='23503';
 END IF;
 SELECT count(*) INTO v_locked_count
 FROM pg_catalog.jsonb_array_elements(v_src_profile->'locks') d(day)
 WHERE d.day->>'locked'='true';
 IF NOT p_apply THEN
   RETURN pg_catalog.jsonb_build_object(
    'scope','verified-pristine-new-clan-21-datasets',
    'source_clan_id',v_src_id,'target_clan_id',p_target_clan_id,
    'original_receipt_id',p_receipt_id,'original_digest',v_proof->>'payload_sha256',
    'target_fingerprint',v_target_digest,
    'expected_revision',v_original_target_revision,
    'source_rows',v_restored_rows,'restored_table_count',21,
    'source_locked_days',v_locked_count,
    'source_archive_rows',pg_catalog.jsonb_array_length(v_src_tables->'cwl_group_archives')
      +pg_catalog.jsonb_array_length(v_src_tables->'cwl_own_lineup_archives'),
    'applied',false,'mutation_permitted',false,'public_full_restore_available',false,
    'warning','Only unused owner-linked replacement clan; original authors preserved, synthetic target audit remains, source receipt must survive'
   );
 END IF;
 INSERT INTO private.cwl_portable_v2_restore_checkpoints(
  actor_user_id,source_clan_id,target_clan_id,source_receipt_id,
  source_digest,before_fingerprint,before_snapshot,source_rows,
  before_revision,after_revision
 ) VALUES (
  v_actor,v_src_id,p_target_clan_id,p_receipt_id,
  v_proof->>'payload_sha256',v_target_digest,v_before,
  v_restored_rows+1,v_original_target_revision,v_original_target_revision+1
 ) RETURNING id INTO v_checkpoint;
 -- Restores the ENTIRE signed profile JSON, including 7 historical day locks,
 -- all members, archives and live observations. Normal profile guards,
 -- bump-revision and a current-actor audit event intentionally remain active.
 UPDATE public.cwl_cloud_profiles
   SET profile_json=v_src_profile
   WHERE clan_id=p_target_clan_id AND revision=v_original_target_revision
   RETURNING revision,profile_json INTO v_new_revision,v_new_profile;
 IF NOT FOUND OR v_new_revision IS DISTINCT FROM v_original_target_revision+1
     OR v_new_profile IS DISTINCT FROM v_src_profile THEN
   RAISE EXCEPTION 'Source plan content, trigger revision or CAS mismatch; whole restore rolled back'
     USING ERRCODE='40001';
 END IF;
 -- Auto-snapshot creates a synthetic empty-target profile on plan UPDATE.
 -- A genuinely fresh target had NO snapshots before this transaction; remove
 -- only that just-generated blank predecessor, then insert real source history.
 DELETE FROM public.cwl_profile_snapshots
  WHERE clan_id=p_target_clan_id AND revision=v_original_target_revision
   AND profile_json=v_original_target_profile;
 IF pg_catalog.jsonb_array_length(v_src_tables->'cwl_plan_review_state')=1 THEN
   v_row:=v_src_tables->'cwl_plan_review_state'->0;
   IF pg_catalog.jsonb_array_length(v_review_rows)=1 THEN
     UPDATE public.cwl_plan_review_state s
     SET cycle_id=(v_row->>'cycle_id')::uuid,
         season=v_row->>'season',
         locked=(v_row->>'locked')::boolean,
         locked_by=(v_row->>'locked_by')::uuid,
         locked_at=(v_row->>'locked_at')::timestamptz,
         updated_at=(v_row->>'updated_at')::timestamptz
     WHERE s.clan_id=p_target_clan_id;
   ELSE
     INSERT INTO public.cwl_plan_review_state (
      clan_id,cycle_id,season,locked,locked_by,locked_at,updated_at)
     SELECT p_target_clan_id,r.cycle_id,r.season,r.locked,r.locked_by,
       r.locked_at,r.updated_at
     FROM pg_catalog.jsonb_populate_record(
       NULL::public.cwl_plan_review_state,v_row) r;
   END IF;
 ELSIF pg_catalog.jsonb_array_length(v_review_rows)=1 THEN
   -- Pristine, unlocked target approval stub, never an active review.
   DELETE FROM public.cwl_plan_review_state WHERE clan_id=p_target_clan_id;
 END IF;
 -- Fixed dependency order: wars before attacks/misses; member-tenure before
 -- donation/absence/review evidence. Historical identity PKs are regenerated
 -- from target sequences/default gen_random_uuid(). No attack key rewrites.
 FOR v_set IN SELECT * FROM (VALUES
  ('cwl_stat_wars','war_key,war_type,started_at,team_size,opponent_tag,opponent_name,source,roster_tags,finalized,updated_at,missed_log_complete,source_clash_tag','r."war_key",r."war_type",r."started_at",r."team_size",r."opponent_tag",r."opponent_name",r."source",r."roster_tags",r."finalized",r."updated_at",r."missed_log_complete",r."source_clash_tag"'),
  ('cwl_stat_attacks','war_key,attacker_tag,attack_order,attacker_name,attacker_th,defender_tag,defender_name,defender_th,stars,destruction,created_at','r."war_key",r."attacker_tag",r."attack_order",r."attacker_name",r."attacker_th",r."defender_tag",r."defender_name",r."defender_th",r."stars",r."destruction",r."created_at"'),
  ('cwl_stat_missed','war_key,player_tag,player_name,missed_count,created_at','r."war_key",r."player_tag",r."player_name",r."missed_count",r."created_at"'),
  ('cwl_group_archives','season,clan_tag,group_json,created_at,updated_at','r."season",r."clan_tag",r."group_json",r."created_at",r."updated_at"'),
  ('cwl_own_lineup_archives','season,day,war_tag,state,team_size,lineup_json,created_at,updated_at','r."season",r."day",r."war_tag",r."state",r."team_size",r."lineup_json",r."created_at",r."updated_at"'),
  ('cwl_profile_snapshots','revision,profile_json,created_at','r."revision",r."profile_json",r."created_at"'),
  ('cwl_change_events','actor_id,revision,event_type,details,created_at','r."actor_id",r."revision",r."event_type",r."details",r."created_at"'),
  ('cwl_plan_suggestions','cycle_id,author_id,base_revision,suggested_profile,status,submitted_at,decided_at,decided_by','r."cycle_id",r."author_id",r."base_revision",r."suggested_profile",r."status",r."submitted_at",r."decided_at",r."decided_by"'),
  ('cwl_missed_owner_decisions','season,war_key,day,target_day,player_tag,decision,note,actor_id,created_at','r."season",r."war_key",r."day",r."target_day",r."player_tag",r."decision",r."note",r."actor_id",r."created_at"'),
  ('cwl_clan_member_tenure','source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present,confirmed_seconds,observed_visits,last_clash_rank,last_clash_rank_at,rank_before_leave,rank_before_leave_at,last_donations,last_donations_at,last_donation_increase_at,last_donation_increase_by','r."source_clash_tag",r."player_tag",r."first_observed_at",r."last_present_at",r."last_observed_at",r."state_changed_at",r."is_present",r."confirmed_seconds",r."observed_visits",r."last_clash_rank",r."last_clash_rank_at",r."rank_before_leave",r."rank_before_leave_at",r."last_donations",r."last_donations_at",r."last_donation_increase_at",r."last_donation_increase_by"'),
  ('cwl_clan_management_rules','performance_enabled,performance_min_days,performance_min_attacks,performance_three_star_percent,performance_lookback_days,loyalty_min_days,absence_reset_days,revision,updated_at,loyalty_enabled,loyalty_min_donations,loyalty_min_active_days,loyalty_lookback_days','r."performance_enabled",r."performance_min_days",r."performance_min_attacks",r."performance_three_star_percent",r."performance_lookback_days",r."loyalty_min_days",r."absence_reset_days",r."revision",r."updated_at",r."loyalty_enabled",r."loyalty_min_donations",r."loyalty_min_active_days",r."loyalty_lookback_days"'),
  ('cwl_clan_donation_observations','source_clash_tag,player_tag,observed_at,positive_delta','r."source_clash_tag",r."player_tag",r."observed_at",r."positive_delta"'),
  ('cwl_clan_absence_observations','source_clash_tag,player_tag,prior_visit_number,leave_observed_at,last_absent_observed_at,return_observed_at,observed_absent_snapshots,current_streak_seconds,max_streak_seconds','r."source_clash_tag",r."player_tag",r."prior_visit_number",r."leave_observed_at",r."last_absent_observed_at",r."return_observed_at",r."observed_absent_snapshots",r."current_streak_seconds",r."max_streak_seconds"'),
  ('cwl_clan_review_decisions','source_clash_tag,player_tag,review_kind,disposition,evidence_fingerprint,revision,updated_at','r."source_clash_tag",r."player_tag",r."review_kind",r."disposition",r."evidence_fingerprint",r."revision",r."updated_at"'),
  ('cwl_clan_cw_missed_decisions','source_clash_tag,war_key,player_tag,decision,note,actor_id,created_at','r."source_clash_tag",r."war_key",r."player_tag",r."decision",r."note",r."actor_id",r."created_at"')
,
  ('cwl_goldpass_raffles','season,clan_tag,revision,rules,eligibility,organizer_confirmed,official,updated_at,updated_by','r."season",r."clan_tag",r."revision",r."rules",r."eligibility",r."organizer_confirmed",r."official",r."updated_at",r."updated_by"'),
  ('cwl_activity_campaigns','id,clan_tag,title,start_date,end_date,rules,decisions,revision,official,created_at,updated_at','r."id",r."clan_tag",r."title",r."start_date",r."end_date",r."rules",r."decisions",r."revision",r."official",r."created_at",r."updated_at"'),
  ('cwl_activity_member_marks','clan_tag,player_tag,discord,updated_at','r."clan_tag",r."player_tag",r."discord",r."updated_at"'),
  ('cwl_activity_account_links','clan_tag,player_tag,primary_tag,updated_at','r."clan_tag",r."player_tag",r."primary_tag",r."updated_at"')
 ) AS contract(table_name,insert_columns,select_columns)
 LOOP
   v_insert_sql:=pg_catalog.format(
     'INSERT INTO public.%I (clan_id,%s) SELECT $1::uuid,%s FROM pg_catalog.jsonb_populate_recordset(NULL::public.%I,$2) AS r',
     v_set.table_name,v_set.insert_columns,v_set.select_columns,v_set.table_name);
   EXECUTE v_insert_sql USING p_target_clan_id,v_src_tables->v_set.table_name;
 END LOOP;
 -- Canonical 21-table postcondition: for every source business data row,
 -- target preserves every original field except its tenant UUID and surrogate
 -- generated PK. Source audit/decision creators are NEVER rewritten.
 v_after:=private.cwl_export_owned_backup_v2(ARRAY[p_target_clan_id]);
 v_after_tables:=v_after->'clans'->0->'tables';
 IF v_after_tables->'cwl_cloud_profiles'->0->'profile_json' IS DISTINCT FROM v_src_profile
   OR (v_after_tables->'cwl_cloud_profiles'->0->>'revision')::bigint
       IS DISTINCT FROM v_new_revision THEN
   RAISE EXCEPTION 'Restored profile or revision is not the verified content'
     USING ERRCODE='40001';
 END IF;
 -- Approval state has a stable business identity (the target clan).
 v_expected:=v_src_tables->'cwl_plan_review_state';
 v_actual:=v_after_tables->'cwl_plan_review_state';
 IF (SELECT COALESCE(pg_catalog.jsonb_agg(x.value-'clan_id'),'[]'::jsonb)
       FROM pg_catalog.jsonb_array_elements(v_expected) x)
    IS DISTINCT FROM
    (SELECT COALESCE(pg_catalog.jsonb_agg(x.value-'clan_id'),'[]'::jsonb)
       FROM pg_catalog.jsonb_array_elements(v_actual) x) THEN
   RAISE EXCEPTION 'Restored locked plan approval state differs from original'
     USING ERRCODE='40001';
 END IF;
 FOR v_set IN SELECT * FROM (VALUES
  ('cwl_stat_wars','war_key,war_type,started_at,team_size,opponent_tag,opponent_name,source,roster_tags,finalized,updated_at,missed_log_complete,source_clash_tag','r."war_key",r."war_type",r."started_at",r."team_size",r."opponent_tag",r."opponent_name",r."source",r."roster_tags",r."finalized",r."updated_at",r."missed_log_complete",r."source_clash_tag"'),
  ('cwl_stat_attacks','war_key,attacker_tag,attack_order,attacker_name,attacker_th,defender_tag,defender_name,defender_th,stars,destruction,created_at','r."war_key",r."attacker_tag",r."attack_order",r."attacker_name",r."attacker_th",r."defender_tag",r."defender_name",r."defender_th",r."stars",r."destruction",r."created_at"'),
  ('cwl_stat_missed','war_key,player_tag,player_name,missed_count,created_at','r."war_key",r."player_tag",r."player_name",r."missed_count",r."created_at"'),
  ('cwl_group_archives','season,clan_tag,group_json,created_at,updated_at','r."season",r."clan_tag",r."group_json",r."created_at",r."updated_at"'),
  ('cwl_own_lineup_archives','season,day,war_tag,state,team_size,lineup_json,created_at,updated_at','r."season",r."day",r."war_tag",r."state",r."team_size",r."lineup_json",r."created_at",r."updated_at"'),
  ('cwl_profile_snapshots','revision,profile_json,created_at','r."revision",r."profile_json",r."created_at"'),
  ('cwl_change_events','actor_id,revision,event_type,details,created_at','r."actor_id",r."revision",r."event_type",r."details",r."created_at"'),
  ('cwl_plan_suggestions','cycle_id,author_id,base_revision,suggested_profile,status,submitted_at,decided_at,decided_by','r."cycle_id",r."author_id",r."base_revision",r."suggested_profile",r."status",r."submitted_at",r."decided_at",r."decided_by"'),
  ('cwl_missed_owner_decisions','season,war_key,day,target_day,player_tag,decision,note,actor_id,created_at','r."season",r."war_key",r."day",r."target_day",r."player_tag",r."decision",r."note",r."actor_id",r."created_at"'),
  ('cwl_clan_member_tenure','source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present,confirmed_seconds,observed_visits,last_clash_rank,last_clash_rank_at,rank_before_leave,rank_before_leave_at,last_donations,last_donations_at,last_donation_increase_at,last_donation_increase_by','r."source_clash_tag",r."player_tag",r."first_observed_at",r."last_present_at",r."last_observed_at",r."state_changed_at",r."is_present",r."confirmed_seconds",r."observed_visits",r."last_clash_rank",r."last_clash_rank_at",r."rank_before_leave",r."rank_before_leave_at",r."last_donations",r."last_donations_at",r."last_donation_increase_at",r."last_donation_increase_by"'),
  ('cwl_clan_management_rules','performance_enabled,performance_min_days,performance_min_attacks,performance_three_star_percent,performance_lookback_days,loyalty_min_days,absence_reset_days,revision,updated_at,loyalty_enabled,loyalty_min_donations,loyalty_min_active_days,loyalty_lookback_days','r."performance_enabled",r."performance_min_days",r."performance_min_attacks",r."performance_three_star_percent",r."performance_lookback_days",r."loyalty_min_days",r."absence_reset_days",r."revision",r."updated_at",r."loyalty_enabled",r."loyalty_min_donations",r."loyalty_min_active_days",r."loyalty_lookback_days"'),
  ('cwl_clan_donation_observations','source_clash_tag,player_tag,observed_at,positive_delta','r."source_clash_tag",r."player_tag",r."observed_at",r."positive_delta"'),
  ('cwl_clan_absence_observations','source_clash_tag,player_tag,prior_visit_number,leave_observed_at,last_absent_observed_at,return_observed_at,observed_absent_snapshots,current_streak_seconds,max_streak_seconds','r."source_clash_tag",r."player_tag",r."prior_visit_number",r."leave_observed_at",r."last_absent_observed_at",r."return_observed_at",r."observed_absent_snapshots",r."current_streak_seconds",r."max_streak_seconds"'),
  ('cwl_clan_review_decisions','source_clash_tag,player_tag,review_kind,disposition,evidence_fingerprint,revision,updated_at','r."source_clash_tag",r."player_tag",r."review_kind",r."disposition",r."evidence_fingerprint",r."revision",r."updated_at"'),
  ('cwl_clan_cw_missed_decisions','source_clash_tag,war_key,player_tag,decision,note,actor_id,created_at','r."source_clash_tag",r."war_key",r."player_tag",r."decision",r."note",r."actor_id",r."created_at"')
,
  ('cwl_goldpass_raffles','season,clan_tag,revision,rules,eligibility,organizer_confirmed,official,updated_at,updated_by','r."season",r."clan_tag",r."revision",r."rules",r."eligibility",r."organizer_confirmed",r."official",r."updated_at",r."updated_by"'),
  ('cwl_activity_campaigns','id,clan_tag,title,start_date,end_date,rules,decisions,revision,official,created_at,updated_at','r."id",r."clan_tag",r."title",r."start_date",r."end_date",r."rules",r."decisions",r."revision",r."official",r."created_at",r."updated_at"'),
  ('cwl_activity_member_marks','clan_tag,player_tag,discord,updated_at','r."clan_tag",r."player_tag",r."discord",r."updated_at"'),
  ('cwl_activity_account_links','clan_tag,player_tag,primary_tag,updated_at','r."clan_tag",r."player_tag",r."primary_tag",r."updated_at"')
 ) AS contract(table_name,insert_columns,select_columns)
 LOOP
   v_expected:=v_src_tables->v_set.table_name;
   v_actual:=v_after_tables->v_set.table_name;
   SELECT COALESCE(pg_catalog.jsonb_object_agg(x.key,x.cnt),'{}'::jsonb)
     INTO v_expected_group FROM (
      SELECT (CASE WHEN v_set.table_name='cwl_activity_campaigns' THEN e.value-'clan_id' ELSE e.value-'id'-'clan_id' END)::text AS key,count(*) AS cnt
      FROM pg_catalog.jsonb_array_elements(v_expected) e
      GROUP BY (CASE WHEN v_set.table_name='cwl_activity_campaigns' THEN e.value-'clan_id' ELSE e.value-'id'-'clan_id' END)
     ) x;
   SELECT COALESCE(pg_catalog.jsonb_object_agg(x.key,x.cnt),'{}'::jsonb)
     INTO v_actual_group FROM (
      SELECT (CASE WHEN v_set.table_name='cwl_activity_campaigns' THEN e.value-'clan_id' ELSE e.value-'id'-'clan_id' END)::text AS key,count(*) AS cnt
      FROM pg_catalog.jsonb_array_elements(v_actual) e
      GROUP BY (CASE WHEN v_set.table_name='cwl_activity_campaigns' THEN e.value-'clan_id' ELSE e.value-'id'-'clan_id' END)
     ) x;
   IF v_set.table_name='cwl_change_events' THEN
      -- New owner-created and restore audit are honest additional events,
      -- NEVER substituted for historic source activities.
      FOR v_key,v_expected_n IN SELECT key,(value #>> '{}')::bigint
        FROM pg_catalog.jsonb_each(v_expected_group)
      LOOP
        v_actual_n:=COALESCE((v_actual_group->>v_key)::bigint,0);
        IF v_actual_n<v_expected_n THEN
          RAISE EXCEPTION 'Audit lineage was lost during restore; rollback'
            USING ERRCODE='40001';
        END IF;
      END LOOP;
   ELSIF v_expected_group IS DISTINCT FROM v_actual_group THEN
     RAISE EXCEPTION '21-table restored dataset % differs; rollback',v_set.table_name
       USING ERRCODE='40001';
   END IF;
 END LOOP;
 RETURN pg_catalog.jsonb_build_object(
  'scope','verified-pristine-new-clan-21-datasets',
  'source_clan_id',v_src_id,'target_clan_id',p_target_clan_id,
  'original_receipt_id',p_receipt_id,'checkpoint_id',v_checkpoint,
  'expected_revision',v_original_target_revision,
  'applied_revision',v_new_revision,
  'original_digest',v_proof->>'payload_sha256',
  'source_rows',v_restored_rows,'restored_table_count',21,
  'source_locked_days',v_locked_count,
  'applied',true,'mutation_permitted',false,
  'public_full_restore_available',false,
  'note','Historical evidence retained; restored profile carries a NEW current-actor audit and new revision; generated record IDs remapped'
 );
END;
$function$;
REVOKE ALL ON FUNCTION private.cwl_restore_v2_member(uuid,jsonb,integer,uuid[],uuid,bigint,text,boolean,text) FROM PUBLIC,anon,authenticated,service_role;

-- Single transaction for 1–10 targets. All previews run before first mutation.
-- No public path into the member worker. This candidate deliberately uses
-- table-level locks on raffle/clan tables during apply for cross-clan identity
-- checks; evaluate contention and draw-RPC interop before production exposure.
CREATE FUNCTION private.cwl_restore_owned_backup_v2(
 p_receipt_id uuid,p_payload jsonb,p_targets uuid[],p_revisions bigint[],
 p_fingerprints text[] DEFAULT NULL,p_apply boolean DEFAULT false,p_confirmation text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE
 v_actor uuid:=auth.uid(); v_n integer; v_i integer; v_target uuid;
 v_preview jsonb; v_rows jsonb:='[]'::jsonb; v_applied jsonb:='[]'::jsonb;
BEGIN
 IF v_actor IS NULL OR p_apply IS NULL OR p_targets IS NULL OR p_revisions IS NULL
 OR NOT private.cwl_verify_owned_backup_witness_v2(p_receipt_id,p_payload) THEN
   RAISE EXCEPTION 'Authenticated original format-2 backup required' USING ERRCODE='42501';
 END IF;
 v_n:=pg_catalog.jsonb_array_length(p_payload->'clans');
 IF v_n NOT BETWEEN 1 AND 10 OR pg_catalog.cardinality(p_targets)<>v_n
 OR pg_catalog.cardinality(p_revisions)<>v_n
 OR pg_catalog.array_lower(p_targets,1)<>1 OR pg_catalog.array_lower(p_revisions,1)<>1
 OR (SELECT count(DISTINCT x) FROM pg_catalog.unnest(p_targets) x)<>v_n
 OR EXISTS (SELECT 1 FROM pg_catalog.unnest(p_revisions) x WHERE x IS NULL OR x<1) THEN
   RAISE EXCEPTION 'Expected distinct targets and revisions for every source' USING ERRCODE='22023';
 END IF;
 -- Source order must match its signed canonical order; no client-side splicing.
 IF p_payload IS DISTINCT FROM private.cwl_canonical_backup_payload_v2(p_payload) THEN
   -- Only array ordering may differ from canonical; verify sorted source IDs
   -- explicitly below, allowing ordinary client row ordering.
   NULL;
 END IF;
 FOR v_i IN 1..v_n LOOP
   IF v_i>1 AND (p_payload#>>ARRAY['clans',(v_i-2)::text,'source_clan_id']) >=
       (p_payload#>>ARRAY['clans',(v_i-1)::text,'source_clan_id']) THEN
     RAISE EXCEPTION 'Source mapping is not in canonical order' USING ERRCODE='22023';
   END IF;
   IF NOT EXISTS (SELECT 1 FROM public.cwl_clans c JOIN public.cwl_clan_memberships m
     ON m.clan_id=c.id AND m.user_id=v_actor AND m.role='owner'
     WHERE c.id=p_targets[v_i] AND c.owner_user_id=v_actor
       AND c.clash_tag=p_payload#>>ARRAY['clans',(v_i-1)::text,'clash_tag']) THEN
     RAISE EXCEPTION 'Target owner or clan tag mismatch' USING ERRCODE='42501';
   END IF;
 END LOOP;
 IF p_apply THEN
   IF p_confirmation IS DISTINCT FROM 'RESTORE_ORIGINAL_TO_EMPTY_CLAN_V2'
   OR p_fingerprints IS NULL OR pg_catalog.cardinality(p_fingerprints)<>v_n
   OR pg_catalog.array_lower(p_fingerprints,1)<>1
   OR EXISTS (SELECT 1 FROM pg_catalog.unnest(p_fingerprints) x WHERE x IS NULL OR x !~ '^[0-9a-f]{64}$')
   OR pg_catalog.current_setting('transaction_isolation')<>'read committed' THEN
     RAISE EXCEPTION 'Reconfirm every target fingerprint before format-2 apply' USING ERRCODE='42501';
   END IF;
   LOCK TABLE public.cwl_clans,public.cwl_goldpass_raffles,public.cwl_activity_campaigns IN SHARE ROW EXCLUSIVE MODE;
   FOR v_target IN SELECT x FROM pg_catalog.unnest(p_targets) x ORDER BY x LOOP
     PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_target::text,424242));
     PERFORM 1 FROM public.cwl_clans WHERE id=v_target FOR UPDATE;
     PERFORM 1 FROM public.cwl_cloud_profiles WHERE clan_id=v_target FOR UPDATE;
     PERFORM 1 FROM public.cwl_plan_review_state WHERE clan_id=v_target FOR UPDATE;
   END LOOP;
 END IF;
 FOR v_i IN 1..v_n LOOP
   v_preview:=private.cwl_restore_v2_member(p_receipt_id,p_payload,v_i-1,p_targets,p_targets[v_i],p_revisions[v_i],NULL,false,NULL);
   IF p_apply AND v_preview->>'target_fingerprint' IS DISTINCT FROM p_fingerprints[v_i] THEN
     RAISE EXCEPTION 'Target changed after preview' USING ERRCODE='40001';
   END IF;
   v_rows:=v_rows||pg_catalog.jsonb_build_array(v_preview);
 END LOOP;
 IF NOT p_apply THEN
   RETURN pg_catalog.jsonb_build_object('applied',false,'format_version',2,'previews',v_rows);
 END IF;
 FOR v_i IN 1..v_n LOOP
   v_preview:=private.cwl_restore_v2_member(p_receipt_id,p_payload,v_i-1,p_targets,p_targets[v_i],
     p_revisions[v_i],p_fingerprints[v_i],true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN');
   IF v_preview->>'applied' IS DISTINCT FROM 'true' OR v_preview->>'restored_table_count' IS DISTINCT FROM '21' THEN
     RAISE EXCEPTION 'Incomplete format-2 restore' USING ERRCODE='40001';
   END IF;
   v_applied:=v_applied||pg_catalog.jsonb_build_array(v_preview);
 END LOOP;
 RETURN pg_catalog.jsonb_build_object('applied',true,'format_version',2,'results',v_applied);
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_restore_owned_backup_v2(uuid,jsonb,uuid[],bigint[],text[],boolean,text) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
