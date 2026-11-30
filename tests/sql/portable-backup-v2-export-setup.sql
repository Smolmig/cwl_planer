-- ISOLATED synthetic fixture. Column types copied from live catalog;
-- no user data, no real table constraints or RLS except new candidate receipt.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE SCHEMA private;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('fixture.actor',true),'')::uuid
$$;
CREATE TABLE public.cwl_activity_account_links(clan_id uuid, clan_tag text, player_tag text, primary_tag text, updated_at timestamp with time zone);
CREATE TABLE public.cwl_activity_campaigns(id uuid, clan_id uuid, clan_tag text, title text, start_date date, end_date date, rules jsonb, decisions jsonb, revision bigint, official jsonb, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.cwl_activity_member_marks(clan_id uuid, clan_tag text, player_tag text, discord boolean, updated_at timestamp with time zone);
CREATE TABLE public.cwl_change_events(id bigint, clan_id uuid, actor_id uuid, revision bigint, event_type text, details jsonb, created_at timestamp with time zone);
CREATE TABLE public.cwl_clan_absence_observations(clan_id uuid, source_clash_tag text, player_tag text, prior_visit_number integer, leave_observed_at timestamp with time zone, last_absent_observed_at timestamp with time zone, return_observed_at timestamp with time zone, observed_absent_snapshots integer, current_streak_seconds bigint, max_streak_seconds bigint);
CREATE TABLE public.cwl_clan_cw_missed_decisions(id bigint, clan_id uuid, source_clash_tag text, war_key text, player_tag text, decision text, note text, actor_id uuid, created_at timestamp with time zone);
CREATE TABLE public.cwl_clan_donation_observations(clan_id uuid, source_clash_tag text, player_tag text, observed_at timestamp with time zone, positive_delta integer);
CREATE TABLE public.cwl_clan_management_rules(clan_id uuid, performance_enabled boolean, performance_min_days integer, performance_min_attacks integer, performance_three_star_percent integer, performance_lookback_days integer, loyalty_min_days integer, absence_reset_days integer, revision bigint, updated_at timestamp with time zone, loyalty_enabled boolean, loyalty_min_donations integer, loyalty_min_active_days integer, loyalty_lookback_days integer);
CREATE TABLE public.cwl_clan_member_tenure(clan_id uuid, source_clash_tag text, player_tag text, first_observed_at timestamp with time zone, last_present_at timestamp with time zone, last_observed_at timestamp with time zone, state_changed_at timestamp with time zone, is_present boolean, confirmed_seconds bigint, observed_visits integer, last_clash_rank text, last_clash_rank_at timestamp with time zone, rank_before_leave text, rank_before_leave_at timestamp with time zone, last_donations integer, last_donations_at timestamp with time zone, last_donation_increase_at timestamp with time zone, last_donation_increase_by integer);
CREATE TABLE public.cwl_clan_memberships(clan_id uuid, user_id uuid, role text, joined_at timestamp with time zone, display_name text);
CREATE TABLE public.cwl_clan_review_decisions(clan_id uuid, source_clash_tag text, player_tag text, review_kind text, disposition text, evidence_fingerprint text, revision bigint, updated_at timestamp with time zone);
CREATE TABLE public.cwl_clans(id uuid PRIMARY KEY, name text, clash_tag text, owner_user_id uuid, created_at timestamp with time zone);
CREATE TABLE public.cwl_cloud_profiles(clan_id uuid, profile_json jsonb, data_version smallint, revision bigint, updated_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.cwl_goldpass_raffles(clan_id uuid, season text, clan_tag text, revision bigint, rules jsonb, eligibility jsonb, organizer_confirmed boolean, official jsonb, updated_at timestamp with time zone, updated_by uuid);
CREATE TABLE public.cwl_group_archives(clan_id uuid, season text, clan_tag text, group_json jsonb, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.cwl_missed_owner_decisions(id bigint, clan_id uuid, season text, war_key text, day smallint, player_tag text, decision text, note text, actor_id uuid, created_at timestamp with time zone, target_day smallint);
CREATE TABLE public.cwl_own_lineup_archives(clan_id uuid, season text, day smallint, war_tag text, state text, team_size smallint, lineup_json jsonb, created_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.cwl_plan_review_state(clan_id uuid, cycle_id uuid, season text, locked boolean, locked_by uuid, locked_at timestamp with time zone, updated_at timestamp with time zone);
CREATE TABLE public.cwl_plan_suggestions(id uuid, clan_id uuid, cycle_id uuid, author_id uuid, base_revision bigint, suggested_profile jsonb, status text, submitted_at timestamp with time zone, decided_at timestamp with time zone, decided_by uuid);
CREATE TABLE public.cwl_profile_snapshots(id bigint, clan_id uuid, revision bigint, profile_json jsonb, created_at timestamp with time zone);
CREATE TABLE public.cwl_stat_attacks(clan_id uuid, war_key text, attacker_tag text, attack_order smallint, attacker_name text, attacker_th smallint, defender_tag text, defender_name text, defender_th smallint, stars smallint, destruction smallint, created_at timestamp with time zone);
CREATE TABLE public.cwl_stat_missed(clan_id uuid, war_key text, player_tag text, player_name text, missed_count smallint, created_at timestamp with time zone);
CREATE TABLE public.cwl_stat_wars(clan_id uuid, war_key text, war_type text, started_at timestamp with time zone, team_size smallint, opponent_tag text, opponent_name text, source text, roster_tags jsonb, finalized boolean, updated_at timestamp with time zone, missed_log_complete boolean, source_clash_tag text);
CREATE OR REPLACE FUNCTION public.cwl_export_owned_backup(p_clan_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := auth.uid();
  v_requested integer;
  v_count integer;
  v_clan record;
  v_clans jsonb := '[]'::jsonb;
  v_tables jsonb;
  v_table_name text;
  v_table_rows jsonb;
BEGIN
  IF v_owner IS NULL OR p_clan_ids IS NULL OR
     cardinality(p_clan_ids) NOT BETWEEN 1 AND 30 OR
     EXISTS (SELECT 1 FROM unnest(p_clan_ids) AS ids(id) WHERE ids.id IS NULL) THEN
    RAISE EXCEPTION 'invalid or unauthenticated cloud export selection'
      USING ERRCODE = '42501';
  END IF;
  v_requested := cardinality(p_clan_ids);
  IF (SELECT COUNT(DISTINCT ids.id) FROM unnest(p_clan_ids) AS ids(id)) <> v_requested THEN
    RAISE EXCEPTION 'duplicate source clan in cloud export'
      USING ERRCODE = '22023';
  END IF;

  -- Both the Auth UID's ownership and an actual owner membership must match
  -- for ALL requested tenants. We never rely on IDs supplied by JSON/clients.
  SELECT COUNT(*) INTO v_count
  FROM public.cwl_clans AS c
  JOIN public.cwl_clan_memberships AS m
    ON m.clan_id = c.id AND m.user_id = v_owner AND m.role = 'owner'
  WHERE c.id = ANY(p_clan_ids) AND c.owner_user_id = v_owner;
  IF v_count <> v_requested THEN
    RAISE EXCEPTION 'not authorized to export every requested clan'
      USING ERRCODE = '42501';
  END IF;

  FOR v_clan IN
    SELECT id, name, clash_tag
    FROM public.cwl_clans
    WHERE id = ANY(p_clan_ids) AND owner_user_id = v_owner
    ORDER BY id
  LOOP
    -- Each projection is explicit: future table columns (incl. secrets) cannot
    -- quietly enter the backup. A table read failure aborts the entire RPC.
    -- LIMIT 100001 is a fail-closed sentinel; NEVER return a truncated table.
    SELECT jsonb_build_object(
   'cwl_cloud_profiles', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT clan_id, profile_json, data_version, revision, created_at, updated_at
       FROM public.cwl_cloud_profiles
       WHERE clan_id = v_clan.id
       ORDER BY clan_id
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_profile_snapshots', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT id, clan_id, revision, profile_json, created_at
       FROM public.cwl_profile_snapshots
       WHERE clan_id = v_clan.id
       ORDER BY id
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_change_events', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT id, clan_id, actor_id, revision, event_type, details, created_at
       FROM public.cwl_change_events
       WHERE clan_id = v_clan.id
       ORDER BY id
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_stat_wars', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT clan_id, war_key, war_type, started_at, team_size, opponent_tag, opponent_name, source, roster_tags, finalized, updated_at, missed_log_complete, source_clash_tag
       FROM public.cwl_stat_wars
       WHERE clan_id = v_clan.id
       ORDER BY clan_id, war_key
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_stat_attacks', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT clan_id, war_key, attacker_tag, attack_order, attacker_name, attacker_th, defender_tag, defender_name, defender_th, stars, destruction, created_at
       FROM public.cwl_stat_attacks
       WHERE clan_id = v_clan.id
       ORDER BY clan_id, war_key, attacker_tag, attack_order
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_stat_missed', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT clan_id, war_key, player_tag, player_name, missed_count, created_at
       FROM public.cwl_stat_missed
       WHERE clan_id = v_clan.id
       ORDER BY clan_id, war_key, player_tag
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_plan_review_state', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT clan_id, cycle_id, season, locked, locked_by, locked_at, updated_at
       FROM public.cwl_plan_review_state
       WHERE clan_id = v_clan.id
       ORDER BY clan_id
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_plan_suggestions', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT id, clan_id, cycle_id, author_id, base_revision, suggested_profile, status, submitted_at, decided_at, decided_by
       FROM public.cwl_plan_suggestions
       WHERE clan_id = v_clan.id
       ORDER BY id
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_group_archives', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT clan_id, season, clan_tag, group_json, created_at, updated_at
       FROM public.cwl_group_archives
       WHERE clan_id = v_clan.id
       ORDER BY clan_id, season
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_own_lineup_archives', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT clan_id, season, day, war_tag, state, team_size, lineup_json, created_at, updated_at
       FROM public.cwl_own_lineup_archives
       WHERE clan_id = v_clan.id
       ORDER BY clan_id, season, day
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_missed_owner_decisions', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT id, clan_id, season, war_key, day, target_day, player_tag, decision, note, actor_id, created_at
       FROM public.cwl_missed_owner_decisions
       WHERE clan_id = v_clan.id
       ORDER BY id
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_clan_member_tenure', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT clan_id, source_clash_tag, player_tag, first_observed_at, last_present_at, last_observed_at, state_changed_at, is_present, confirmed_seconds, observed_visits, last_clash_rank, last_clash_rank_at, rank_before_leave, rank_before_leave_at, last_donations, last_donations_at, last_donation_increase_at, last_donation_increase_by
       FROM public.cwl_clan_member_tenure
       WHERE clan_id = v_clan.id
       ORDER BY clan_id, source_clash_tag, player_tag
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_clan_management_rules', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT clan_id, performance_enabled, performance_min_days, performance_min_attacks, performance_three_star_percent, performance_lookback_days, loyalty_min_days, absence_reset_days, revision, updated_at, loyalty_enabled, loyalty_min_donations, loyalty_min_active_days, loyalty_lookback_days
       FROM public.cwl_clan_management_rules
       WHERE clan_id = v_clan.id
       ORDER BY clan_id
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_clan_donation_observations', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT clan_id, source_clash_tag, player_tag, observed_at, positive_delta
       FROM public.cwl_clan_donation_observations
       WHERE clan_id = v_clan.id
       ORDER BY clan_id, source_clash_tag, player_tag, observed_at
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_clan_absence_observations', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT clan_id, source_clash_tag, player_tag, prior_visit_number, leave_observed_at, last_absent_observed_at, return_observed_at, observed_absent_snapshots, current_streak_seconds, max_streak_seconds
       FROM public.cwl_clan_absence_observations
       WHERE clan_id = v_clan.id
       ORDER BY clan_id, source_clash_tag, player_tag, prior_visit_number
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_clan_review_decisions', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT clan_id, source_clash_tag, player_tag, review_kind, disposition, evidence_fingerprint, revision, updated_at
       FROM public.cwl_clan_review_decisions
       WHERE clan_id = v_clan.id
       ORDER BY clan_id, source_clash_tag, player_tag, review_kind
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb),
   'cwl_clan_cw_missed_decisions', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT id, clan_id, source_clash_tag, war_key, player_tag, decision, note, actor_id, created_at
       FROM public.cwl_clan_cw_missed_decisions
       WHERE clan_id = v_clan.id
       ORDER BY id
       LIMIT 100001
     ) AS item
   ), '[]'::jsonb)
    ) INTO v_tables;

    FOR v_table_name, v_table_rows IN
      SELECT key, value FROM jsonb_each(v_tables)
    LOOP
      IF jsonb_array_length(v_table_rows) > 100000 THEN
        RAISE EXCEPTION 'cloud export table exceeds row limit'
          USING ERRCODE = '54000';
      END IF;
    END LOOP;
    IF jsonb_array_length(v_tables->'cwl_cloud_profiles') <> 1 THEN
      RAISE EXCEPTION 'cloud export requires exactly one clan profile'
        USING ERRCODE = '22023';
    END IF;
    IF octet_length(v_tables::text) > 67108864 THEN
      RAISE EXCEPTION 'cloud export exceeds 64 MiB per clan'
        USING ERRCODE = '54000';
    END IF;
    v_clans := v_clans || jsonb_build_array(jsonb_build_object(
      'source_clan_id',v_clan.id,
      'name',v_clan.name,
      'clash_tag',v_clan.clash_tag,
      'tables',v_tables
    ));
    -- Bound the total server response, not only each clan's dataset.
    -- Aborts without returning even a partial multi-clan backup.
    IF octet_length(v_clans::text) > 67108864 THEN
      RAISE EXCEPTION 'cloud export exceeds 64 MiB overall'
        USING ERRCODE = '54000';
    END IF;
  END LOOP;
  -- No checksum yet: the browser verifies/serializes this same trusted RPC
  -- response into the portable format and computes its canonical SHA-256.
  RETURN jsonb_build_object(
    'kind','cwl-cloud-app-backup',
    'format_version',1,
    'created_at',transaction_timestamp(),
    'consistency','server-stable-statement',
    'clans',v_clans
  );
END;
$function$;
CREATE OR REPLACE FUNCTION private.cwl_canonical_backup_payload(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
DECLARE
 v_clan jsonb;
 v_key text;
 v_raw jsonb;
 v_arr jsonb;
 v_tables jsonb;
 v_clans jsonb:='[]'::jsonb;
BEGIN
 IF pg_catalog.jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR
    pg_catalog.jsonb_typeof(p_payload->'clans') IS DISTINCT FROM 'array' OR
    pg_catalog.jsonb_array_length(p_payload->'clans') NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'Invalid canonical backup envelope'
      USING ERRCODE='22023';
 END IF;
 FOR v_clan IN
    SELECT c.value FROM pg_catalog.jsonb_array_elements(p_payload->'clans') c(value)
      ORDER BY c.value->>'source_clan_id'
 LOOP
   IF pg_catalog.jsonb_typeof(v_clan->'tables') IS DISTINCT FROM 'object' OR
      (SELECT count(*) FROM pg_catalog.jsonb_object_keys(v_clan->'tables'))<>17 THEN
      RAISE EXCEPTION 'A witnessed source requires exactly 17 datasets'
        USING ERRCODE='22023';
   END IF;
   v_tables:='{}'::jsonb;
   FOR v_key,v_raw IN SELECT key,value FROM pg_catalog.jsonb_each(v_clan->'tables')
   LOOP
     IF pg_catalog.jsonb_typeof(v_raw) IS DISTINCT FROM 'array' OR
        pg_catalog.jsonb_array_length(v_raw)>100000 THEN
       RAISE EXCEPTION 'Witness dataset is missing, malformed or too large'
         USING ERRCODE='22023';
     END IF;
     SELECT coalesce(pg_catalog.jsonb_agg(row_data ORDER BY row_data::text),'[]'::jsonb)
       INTO v_arr
     FROM pg_catalog.jsonb_array_elements(v_raw) r(row_data);
     v_tables:=v_tables||pg_catalog.jsonb_build_object(v_key,v_arr);
   END LOOP;
   v_clans:=v_clans||pg_catalog.jsonb_build_array(
     pg_catalog.jsonb_set(v_clan,'{tables}',v_tables));
 END LOOP;
 RETURN pg_catalog.jsonb_set(p_payload,'{clans}',v_clans);
END;
$function$;
INSERT INTO auth.users VALUES ('00000000-0000-4000-8000-000000000099'),('00000000-0000-4000-8000-000000000077');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
('00000000-0000-4000-8000-000000000001','Fixture A','#PYP','00000000-0000-4000-8000-000000000099'),
('00000000-0000-4000-8000-000000000002','Fixture B','#PYQ','00000000-0000-4000-8000-000000000099'),
('00000000-0000-4000-8000-000000000003','Foreign','#PYC','00000000-0000-4000-8000-000000000077');
INSERT INTO public.cwl_clan_memberships(clan_id,user_id,role) SELECT id,owner_user_id,'owner' FROM public.cwl_clans;
INSERT INTO public.cwl_cloud_profiles(clan_id,profile_json,data_version,revision) SELECT id,'{}',9,1 FROM public.cwl_clans;
INSERT INTO public.cwl_goldpass_raffles(clan_id,season,clan_tag,revision,rules,eligibility,organizer_confirmed,official) VALUES
('00000000-0000-4000-8000-000000000001','2026-11','#PYP',2,'{}','{}',true,'{"winner":{"tag":"#PYY"},"drawnAt":"fixture"}');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,rules,decisions,revision,official) VALUES
('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001','#PYP','Grind','[]','{}',2,'{"winner":{"tag":"#PYY"},"drawnAt":"fixture"}'),
('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000001','#PYP','Draft','[]','{}',1,NULL);
INSERT INTO public.cwl_activity_member_marks(clan_id,clan_tag,player_tag,discord) VALUES
('00000000-0000-4000-8000-000000000001','#PYP','#PYY',false);
INSERT INTO public.cwl_activity_account_links(clan_id,clan_tag,player_tag,primary_tag) VALUES
('00000000-0000-4000-8000-000000000001','#PYP','#PYQ','#PYY');

CREATE TABLE public.cwl_normal_war_details(clan_id uuid,source_clash_tag text,war_key text,started_at timestamptz,ended_at timestamptz,report jsonb,captured_at timestamptz);
INSERT INTO public.cwl_normal_war_details VALUES
('00000000-0000-4000-8000-000000000001','#PYG','normal:20261120T100000.000Z:#PYQ','2026-11-20T10:00:00Z','2026-11-21T10:00:00Z','{"format_version":1,"war_key":"normal:20261120T100000.000Z:#PYQ","source_clash_tag":"#PYG","state":"warEnded","teamSize":5,"attacksPerMember":2,"startTime":"20261120T100000.000Z","endTime":"20261121T100000.000Z","started_at":"2026-11-20T10:00:00Z","ended_at":"2026-11-21T10:00:00Z","source":"api","complete":true,"result":"draw","clan":{"tag":"#PYG","name":"Own","stars":0,"destructionPercentage":0,"attacks":0,"members":[{"tag":"#P2P","name":"P0","mapPosition":1,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2Y","name":"P1","mapPosition":2,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2Q","name":"P2","mapPosition":3,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2G","name":"P3","mapPosition":4,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2R","name":"P4","mapPosition":5,"townHallLevel":18,"attacks":[],"missed":2}]},"opponent":{"tag":"#PYQ","name":"Enemy","stars":0,"destructionPercentage":0,"attacks":0,"members":[{"tag":"#Q2P","name":"Q0","mapPosition":1,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2Y","name":"Q1","mapPosition":2,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2Q","name":"Q2","mapPosition":3,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2G","name":"Q3","mapPosition":4,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2R","name":"Q4","mapPosition":5,"townHallLevel":18,"attacks":[],"missed":2}]}}'::jsonb,'2026-11-21T10:01:00Z'),
('00000000-0000-4000-8000-000000000003','#PYG','normal:20261120T100000.000Z:#PYQ','2026-11-20T10:00:00Z','2026-11-21T10:00:00Z','{"format_version":1,"war_key":"normal:20261120T100000.000Z:#PYQ","source_clash_tag":"#PYG","state":"warEnded","teamSize":5,"attacksPerMember":2,"startTime":"20261120T100000.000Z","endTime":"20261121T100000.000Z","started_at":"2026-11-20T10:00:00Z","ended_at":"2026-11-21T10:00:00Z","source":"api","complete":true,"result":"draw","clan":{"tag":"#PYG","name":"Own","stars":0,"destructionPercentage":0,"attacks":0,"members":[{"tag":"#P2P","name":"P0","mapPosition":1,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2Y","name":"P1","mapPosition":2,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2Q","name":"P2","mapPosition":3,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2G","name":"P3","mapPosition":4,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#P2R","name":"P4","mapPosition":5,"townHallLevel":18,"attacks":[],"missed":2}]},"opponent":{"tag":"#PYQ","name":"Enemy","stars":0,"destructionPercentage":0,"attacks":0,"members":[{"tag":"#Q2P","name":"Q0","mapPosition":1,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2Y","name":"Q1","mapPosition":2,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2Q","name":"Q2","mapPosition":3,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2G","name":"Q3","mapPosition":4,"townHallLevel":18,"attacks":[],"missed":2},{"tag":"#Q2R","name":"Q4","mapPosition":5,"townHallLevel":18,"attacks":[],"missed":2}]}}'::jsonb,'2026-11-21T10:01:00Z');
