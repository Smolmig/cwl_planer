-- Reviewed pilot backend: all new capture/goal flags disabled by default.
DO $pre$
BEGIN
 IF EXISTS(SELECT 1 FROM public.cwl_activity_campaigns) THEN RAISE EXCEPTION 'pilot preflight: existing campaigns; review required';END IF;
 IF to_regclass('private.cwl_grind_battle_control') IS NOT NULL OR to_regprocedure('public.cwl_grind_public_read(uuid)') IS NOT NULL THEN RAISE EXCEPTION 'pilot backend already installed';END IF;
END $pre$;

-- SOURCE: supabase/experimental/grind-raid-goal-policy.sql
-- EXPERIMENTAL: new Grind Raid goals reward only completed personal attack limits.
-- Do not rewrite any existing campaign or official receipt. Old rules may
-- still be saved unchanged; changing them requires removing old raid goals.
DO $patch$
DECLARE f regprocedure:='private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean)'::regprocedure;
 d text:=pg_get_functiondef(f);a text;b text;
BEGIN
 a:=$old$  select value->'minimum' into flexible from jsonb_array_elements(p_rules) where value->>'metric'='qualificationPolicy';$old$;
 b:=$new$  if (p_action='create' or p_rules is distinct from c.rules) and exists(
   select 1 from jsonb_array_elements(p_rules) r where r->>'metric' in ('raidAttacks','capitalGold')
  ) then raise exception 'legacy_raid_goal';end if;
  select value->'minimum' into flexible from jsonb_array_elements(p_rules) where value->>'metric'='qualificationPolicy';$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'raid goal validation anchor changed';END IF;
 EXECUTE replace(d,a,b);
 IF has_function_privilege('anon',f,'execute') THEN RAISE EXCEPTION 'unexpected activity ACL';END IF;
END
$patch$;

-- SOURCE: supabase/experimental/grind-raid-eventwide.sql
-- EXPERIMENTAL: retain verified raid observations for any open Grind
-- campaign, independent of selected goals. Does not add city-gold goals,
-- alter scoring, publish evidence or enable the disabled collector.
DO $patch$
DECLARE f regprocedure; d text; a text:=$old$AND EXISTS(SELECT 1 FROM jsonb_array_elements(a.rules) r
    WHERE r->>'metric' IN ('raidAttacks','raidCompletedWeekends','capitalGold'))$old$;
 b text:=$old$AND EXISTS(SELECT 1 FROM jsonb_array_elements(c.rules) r
      WHERE r->>'metric' IN ('raidAttacks','raidCompletedWeekends','capitalGold'))$old$;
BEGIN
 f:='public.cwl_grind_raid_capture_scopes()'::regprocedure;
 d:=pg_get_functiondef(f);
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'raid scope anchor changed';END IF;
 EXECUTE replace(d,a,'');
 f:='public.cwl_record_grind_raid_campaign_evidence(uuid,text,jsonb)'::regprocedure;
 d:=pg_get_functiondef(f);
 IF (length(d)-length(replace(d,b,'')))/length(b)<>1 THEN RAISE EXCEPTION 'raid write scope anchor changed';END IF;
 EXECUTE replace(d,b,'');
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN ('cwl_grind_raid_capture_scopes','cwl_record_grind_raid_campaign_evidence')
 AND (has_function_privilege('anon',p.oid,'execute') OR has_function_privilege('authenticated',p.oid,'execute')))
 THEN RAISE EXCEPTION 'raid scope exposed';END IF;
END
$patch$;

-- SOURCE: supabase/experimental/grind-battle-evidence.sql
-- EXPERIMENTAL ONLY: account-wide Battlelog variants observed in a tenant.
-- No public RPC, no automatic collection, no evidence of clan membership.
CREATE TABLE private.cwl_grind_battle_observations (
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 player_tag text NOT NULL CHECK(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 battle_at timestamptz NOT NULL,
 mode text NOT NULL CHECK(mode IN ('RANKED','HOME_VILLAGE','LEGEND')),
 stars smallint NOT NULL CHECK(stars BETWEEN 0 AND 3),
 destruction numeric NOT NULL CHECK(destruction BETWEEN 0 AND 100),
 opponent_tag text NOT NULL CHECK(opponent_tag='' OR opponent_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 observed_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK(battle_at<=observed_at),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag,battle_at,mode,stars,destruction,opponent_tag)
);
ALTER TABLE private.cwl_grind_battle_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_battle_observations FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA private TO service_role;
GRANT SELECT,INSERT ON private.cwl_grind_battle_observations TO service_role;

-- Trusted server only. Caller must verify fetched profile and route identity.
-- This private reference will require campaign/scope guards before exposure.
CREATE FUNCTION private.cwl_record_grind_battle_evidence(p_clan uuid,p_tag text,p_player text,p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $battle$
DECLARE actual_tag text; r jsonb; t timestamptz; observed timestamptz:=clock_timestamp();
 affected int; inserted int:=0; duplicated int:=0;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 SELECT clash_tag INTO actual_tag FROM public.cwl_clans WHERE id=p_clan FOR SHARE;
 IF p_tag IS NULL OR p_tag !~ '^#[0289PYLQGRJCUV]{3,15}$' OR actual_tag IS DISTINCT FROM p_tag
 OR p_player IS NULL OR p_player !~ '^#[0289PYLQGRJCUV]{3,15}$'
 THEN RAISE EXCEPTION 'battle identity mismatch' USING ERRCODE='22023';END IF;
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR octet_length(p_rows::text)>262144
 THEN RAISE EXCEPTION 'invalid battle batch' USING ERRCODE='22023';END IF;
 IF jsonb_array_length(p_rows)>200 THEN RAISE EXCEPTION 'battle batch too large' USING ERRCODE='22023';END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  IF jsonb_typeof(r) IS DISTINCT FROM 'object'
   OR r-ARRAY['playerTag','timestamp','mode','stars','destruction','opponentTag']<>'{}'::jsonb
   OR r->>'playerTag' IS DISTINCT FROM p_player
   OR coalesce(r->>'timestamp','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
   OR coalesce(r->>'mode','') NOT IN ('RANKED','HOME_VILLAGE','LEGEND')
   OR jsonb_typeof(r->'stars') IS DISTINCT FROM 'number' OR coalesce(r->>'stars','') !~ '^[0-3]$'
   OR jsonb_typeof(r->'destruction') IS DISTINCT FROM 'number'
   OR NOT (r ? 'opponentTag')
   OR (r->'opponentTag'<>'null'::jsonb AND (jsonb_typeof(r->'opponentTag') IS DISTINCT FROM 'string'
     OR coalesce(r->>'opponentTag','') !~ '^#[0289PYLQGRJCUV]{3,15}$'))
  THEN RAISE EXCEPTION 'invalid battle row' USING ERRCODE='22023';END IF;
  t:=(r->>'timestamp')::timestamptz;
  IF t>observed OR to_char(t AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')<>r->>'timestamp'
   OR (r->>'destruction')::numeric NOT BETWEEN 0 AND 100
  THEN RAISE EXCEPTION 'invalid battle bounds' USING ERRCODE='22023';END IF;
  INSERT INTO private.cwl_grind_battle_observations(clan_id,source_clash_tag,player_tag,battle_at,mode,stars,destruction,opponent_tag,observed_at)
  VALUES(p_clan,p_tag,p_player,t,r->>'mode',(r->>'stars')::smallint,(r->>'destruction')::numeric,coalesce(r->>'opponentTag',''),observed)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS affected=ROW_COUNT;
  inserted:=inserted+affected;duplicated:=duplicated+1-affected;
 END LOOP;
 RETURN jsonb_build_object('inserted',inserted,'duplicates',duplicated);
END
$battle$;
REVOKE ALL ON FUNCTION private.cwl_record_grind_battle_evidence(uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_record_grind_battle_evidence(uuid,text,text,jsonb) TO service_role;

-- Account observations only, never clan credit. Keep conflict rows visible
-- but null their values. All persisted variants participate in reconciliation.
CREATE FUNCTION private.cwl_grind_battle_reconciled(p_clan uuid,p_tag text,p_player text,p_lo timestamptz,p_hi timestamptz)
RETURNS TABLE(battle_at timestamptz,mode text,stars smallint,destruction numeric,opponent_tag text,conflicting boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $battle$
 WITH grouped AS (
  SELECT o.battle_at,min(o.mode) mode,min(o.stars) stars,min(o.destruction) destruction,
    min(nullif(o.opponent_tag,'')) opponent_tag,
    count(DISTINCT (o.mode,o.stars,o.destruction))>1 OR count(DISTINCT nullif(o.opponent_tag,''))>1 conflicting
  FROM private.cwl_grind_battle_observations o
  JOIN public.cwl_clans c ON c.id=o.clan_id AND c.clash_tag=o.source_clash_tag
  WHERE o.clan_id=p_clan AND o.source_clash_tag=p_tag AND o.player_tag=p_player
   AND o.battle_at>=p_lo AND o.battle_at<p_hi
  GROUP BY o.battle_at
 )
 SELECT g.battle_at,CASE WHEN NOT g.conflicting THEN g.mode END,
 CASE WHEN NOT g.conflicting THEN g.stars END,CASE WHEN NOT g.conflicting THEN g.destruction END,
 CASE WHEN NOT g.conflicting THEN g.opponent_tag END,g.conflicting
 FROM grouped g ORDER BY g.battle_at
$battle$;
REVOKE ALL ON FUNCTION private.cwl_grind_battle_reconciled(uuid,text,text,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_battle_reconciled(uuid,text,text,timestamptz,timestamptz) TO service_role;

-- SOURCE: supabase/experimental/grind-battle-scope.sql
-- EXPERIMENTAL: service-only campaign observation scope. This is NOT
-- a historical clan-membership proof and must never be used as one.
CREATE FUNCTION private.cwl_grind_battle_capture_scopes()
RETURNS TABLE(clan_id uuid,source_clash_tag text,player_tag text,start text,"end" text,modes text[])
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $scope$
 WITH candidates AS (
 SELECT a.clan_id,a.clan_tag,t.player_tag,
 greatest(a.start_date::timestamp AT TIME ZONE 'Europe/Vienna',t.first_observed_at) lo,
 (a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna' hi,
 ARRAY['HOME_VILLAGE','LEGEND','RANKED']::text[] modes
 FROM public.cwl_activity_campaigns a
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 JOIN public.cwl_clan_member_tenure t ON t.clan_id=a.clan_id AND t.source_clash_tag=a.clan_tag
 WHERE current_user='service_role' AND a.official IS NULL
 AND a.start_date<=(statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date
 AND statement_timestamp()<((a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna')+interval '3 hours'
 AND t.is_present AND t.last_present_at>=statement_timestamp()-interval '3 hours'
 AND t.last_present_at<=statement_timestamp()
 )
 SELECT DISTINCT c.clan_id,c.clan_tag,c.player_tag,
 to_char(c.lo AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 to_char(c.hi AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),c.modes
 FROM candidates c WHERE c.lo<c.hi
$scope$;
REVOKE ALL ON FUNCTION private.cwl_grind_battle_capture_scopes() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_battle_capture_scopes() TO service_role;

-- Independently re-evaluate current scope at write time. Keep corrections to
-- previously retained timestamps even when the new response has only a
-- different mode. Account observations are never credited here.
-- Last accepted poll per player. An empty but well-formed response updates
-- freshness, never resets stored counts or asserts complete log coverage.
CREATE TABLE private.cwl_grind_battle_poll_status (
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 player_tag text NOT NULL CHECK(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 last_poll_at timestamptz NOT NULL,
 last_clean_at timestamptz,
 last_quality text NOT NULL CHECK(last_quality IN ('clean','partial')),
 CHECK(last_clean_at IS NULL OR last_clean_at<=last_poll_at),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag)
);
ALTER TABLE private.cwl_grind_battle_poll_status ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_battle_poll_status FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE(last_poll_at,last_clean_at,last_quality) ON private.cwl_grind_battle_poll_status TO service_role;
CREATE FUNCTION private.cwl_record_grind_battle_campaign_evidence(p_clan uuid,p_tag text,p_player text,p_rows jsonb,p_poll_quality text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $scope$
DECLARE windows jsonb; r jsonb; candidate jsonb; at_time timestamptz;
 accepted jsonb:='[]'::jsonb; filtered int:=0; result jsonb;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 IF p_poll_quality IS NOT NULL AND p_poll_quality NOT IN ('clean','partial') THEN RAISE EXCEPTION 'invalid poll quality' USING ERRCODE='22023';END IF;
 IF p_tag IS NULL OR p_tag !~ '^#[0289PYLQGRJCUV]{3,15}$' OR p_player IS NULL OR p_player !~ '^#[0289PYLQGRJCUV]{3,15}$'
 THEN RAISE EXCEPTION 'invalid battle scope identity' USING ERRCODE='22023';END IF;
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR octet_length(p_rows::text)>262144
 THEN RAISE EXCEPTION 'invalid battle batch' USING ERRCODE='22023';END IF;
 IF jsonb_array_length(p_rows)>200 THEN RAISE EXCEPTION 'battle batch too large' USING ERRCODE='22023';END IF;
 PERFORM 1 FROM public.cwl_clans c WHERE c.id=p_clan AND c.clash_tag=p_tag FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('skipped','no_open_scope');END IF;
 -- Serialize writes per tenant/player; a later correction cannot miss an
 -- earlier committed variant solely because two collectors overlapped.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grind-battle|'||p_clan::text||'|'||p_tag||'|'||p_player,0));
 PERFORM 1 FROM public.cwl_clan_member_tenure t WHERE t.clan_id=p_clan AND t.source_clash_tag=p_tag AND t.player_tag=p_player FOR SHARE;
 PERFORM 1 FROM public.cwl_activity_campaigns a WHERE a.clan_id=p_clan AND a.clan_tag=p_tag AND a.official IS NULL ORDER BY a.id FOR SHARE;
 SELECT coalesce(jsonb_agg(to_jsonb(s)),'[]'::jsonb) INTO windows FROM private.cwl_grind_battle_capture_scopes() s
 WHERE s.clan_id=p_clan AND s.source_clash_tag=p_tag AND s.player_tag=p_player;
 IF jsonb_array_length(windows)=0 THEN RETURN jsonb_build_object('skipped','no_open_scope');END IF;
 -- Validate scope-relevant identifiers and times before using them in filters.
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  IF jsonb_typeof(r) IS DISTINCT FROM 'object' OR r->>'playerTag' IS DISTINCT FROM p_player
   OR coalesce(r->>'mode','') NOT IN ('RANKED','HOME_VILLAGE','LEGEND')
   OR coalesce(r->>'timestamp','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
  THEN RAISE EXCEPTION 'invalid battle scope row' USING ERRCODE='22023';END IF;
  at_time:=(r->>'timestamp')::timestamptz;
  IF at_time>clock_timestamp() OR to_char(at_time AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')<>r->>'timestamp'
  THEN RAISE EXCEPTION 'invalid battle time' USING ERRCODE='22023';END IF;
 END LOOP;
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  at_time:=(r->>'timestamp')::timestamptz;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(windows) w
   WHERE at_time>=(w->>'start')::timestamptz AND at_time<(w->>'end')::timestamptz
  )
  THEN accepted:=accepted||jsonb_build_array(r);
  ELSE filtered:=filtered+1;END IF;
 END LOOP;
 result:=private.cwl_record_grind_battle_evidence(p_clan,p_tag,p_player,accepted);
 IF p_poll_quality IS NOT NULL THEN
  at_time:=clock_timestamp();
  INSERT INTO private.cwl_grind_battle_poll_status AS old(clan_id,source_clash_tag,player_tag,last_poll_at,last_clean_at,last_quality)
  VALUES(p_clan,p_tag,p_player,at_time,CASE WHEN p_poll_quality='clean' THEN at_time END,p_poll_quality)
  ON CONFLICT(clan_id,source_clash_tag,player_tag) DO UPDATE SET
   last_poll_at=excluded.last_poll_at,last_clean_at=coalesce(excluded.last_clean_at,old.last_clean_at),last_quality=excluded.last_quality
   WHERE excluded.last_poll_at>=old.last_poll_at;
 END IF;
 RETURN result||jsonb_build_object('filtered',filtered);
END
$scope$;
REVOKE ALL ON FUNCTION private.cwl_record_grind_battle_campaign_evidence(uuid,text,text,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_record_grind_battle_campaign_evidence(uuid,text,text,jsonb,text) TO service_role;

-- SOURCE: supabase/experimental/grind-battle-control.sql
-- EXPERIMENTAL: one server-owned rotation cursor and short exclusive lease.
-- Disabled by default; only the database administrator can enable capture.
-- No public RPC, scheduler integration, or production mutation.
CREATE TABLE private.cwl_grind_battle_control (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 cursor_tag text CHECK(cursor_tag IS NULL OR cursor_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 lease_token uuid,
 lease_until timestamptz,
 CHECK((lease_token IS NULL)=(lease_until IS NULL))
);
INSERT INTO private.cwl_grind_battle_control(singleton) VALUES(true);
ALTER TABLE private.cwl_grind_battle_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_battle_control FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,UPDATE(cursor_tag,lease_token,lease_until) ON private.cwl_grind_battle_control TO service_role;

CREATE FUNCTION private.cwl_claim_grind_battle_rotation()
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $lease$
DECLARE token uuid; cursor_value text; expires timestamptz;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 UPDATE private.cwl_grind_battle_control SET lease_token=gen_random_uuid(),
 lease_until=clock_timestamp()+interval '3 minutes'
 WHERE singleton AND enabled AND (lease_until IS NULL OR lease_until<=clock_timestamp())
 RETURNING lease_token,cursor_tag,lease_until INTO token,cursor_value,expires;
 IF NOT FOUND THEN RETURN jsonb_build_object('claimed',false);END IF;
 RETURN jsonb_build_object('claimed',true,'token',token,'cursor',cursor_value,'expires',expires);
END
$lease$;
REVOKE ALL ON FUNCTION private.cwl_claim_grind_battle_rotation() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_claim_grind_battle_rotation() TO service_role;

-- A delayed worker must never overwrite a new worker's position. No cursor
-- reset when a run attempted no players; leave the last durable position.
CREATE FUNCTION private.cwl_finish_grind_battle_rotation(p_token uuid,p_cursor text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $lease$
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 IF p_token IS NULL OR (p_cursor IS NOT NULL AND p_cursor !~ '^#[0289PYLQGRJCUV]{3,15}$')
 THEN RAISE EXCEPTION 'invalid rotation result' USING ERRCODE='22023';END IF;
 UPDATE private.cwl_grind_battle_control SET cursor_tag=coalesce(p_cursor,cursor_tag),lease_token=NULL,lease_until=NULL
 WHERE singleton AND enabled AND lease_token=p_token AND lease_until>clock_timestamp();
 RETURN FOUND;
END
$lease$;
REVOKE ALL ON FUNCTION private.cwl_finish_grind_battle_rotation(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_finish_grind_battle_rotation(uuid,text) TO service_role;

-- SOURCE: supabase/experimental/grind-battle-membership.sql
-- EXPERIMENTAL ONLY: observed membership points, not continuous clan proof.
-- No retroactive history, no extra API requests, no qualification mutation.
CREATE TABLE private.cwl_grind_battle_roster_points (
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 player_tag text NOT NULL CHECK(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 observed_at timestamptz NOT NULL,
 is_present boolean NOT NULL,
 visit_number integer NOT NULL CHECK(visit_number>=1),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag,observed_at,is_present,visit_number)
);
ALTER TABLE private.cwl_grind_battle_roster_points ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_battle_roster_points FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON private.cwl_grind_battle_roster_points TO service_role;

-- Capture actual observations from the existing trusted full-roster write,
-- in its transaction. Restore/admin writes do not manufacture points.
-- Only when explicitly enabled and a relevant campaign is open.
CREATE FUNCTION private.cwl_capture_grind_battle_roster_point()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $point$
BEGIN
 IF current_user<>'service_role' THEN RETURN NEW;END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.last_observed_at<=OLD.last_observed_at THEN RETURN NEW;END IF;
 END IF;
 IF NEW.last_observed_at>clock_timestamp() OR NOT EXISTS(
  SELECT 1 FROM private.cwl_grind_battle_control WHERE singleton AND enabled
 ) THEN RETURN NEW;END IF;
 IF NOT EXISTS(
  SELECT 1 FROM public.cwl_activity_campaigns a JOIN public.cwl_clans c
  ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
  WHERE a.clan_id=NEW.clan_id AND a.clan_tag=NEW.source_clash_tag AND a.official IS NULL
  AND NEW.last_observed_at>=a.start_date::timestamp AT TIME ZONE 'Europe/Vienna'
  -- Allow one closing observation, but never extend the scoring window.
  AND NEW.last_observed_at<(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna'+interval '3 hours'
 ) THEN RETURN NEW;END IF;
 INSERT INTO private.cwl_grind_battle_roster_points(clan_id,source_clash_tag,player_tag,observed_at,is_present,visit_number)
 VALUES(NEW.clan_id,NEW.source_clash_tag,NEW.player_tag,NEW.last_observed_at,NEW.is_present,NEW.observed_visits)
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END
$point$;
REVOKE ALL ON FUNCTION private.cwl_capture_grind_battle_roster_point() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_capture_grind_battle_roster_point() TO service_role;
CREATE TRIGGER cwl_grind_battle_roster_point_after_write
 AFTER INSERT OR UPDATE ON public.cwl_clan_member_tenure
 FOR EACH ROW EXECUTE FUNCTION private.cwl_capture_grind_battle_roster_point();

-- Nearest actual points on either side, same tenant and linked Clash tag.
-- Even two present observations in one visit cannot rule out a hidden
-- leave/rejoin. The explicit bracket status must never be sold as certainty.
CREATE FUNCTION private.cwl_grind_battle_membership_at(p_clan uuid,p_tag text,p_player text,p_at timestamptz)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $point$
 WITH pts AS (
  SELECT x.observed_at,bool_and(x.is_present) present,min(x.visit_number) visit,
  count(DISTINCT (x.is_present,x.visit_number))>1 conflicting
  FROM private.cwl_grind_battle_roster_points x
  JOIN public.cwl_clans c ON c.id=x.clan_id AND c.clash_tag=x.source_clash_tag
  WHERE x.clan_id=p_clan AND x.source_clash_tag=p_tag AND x.player_tag=p_player
   AND x.observed_at BETWEEN p_at-interval '3 hours' AND p_at+interval '3 hours'
  GROUP BY x.observed_at
 ), before_point AS (
  SELECT * FROM pts WHERE observed_at<=p_at ORDER BY observed_at DESC LIMIT 1
 ), after_point AS (
  SELECT * FROM pts WHERE observed_at>=p_at ORDER BY observed_at LIMIT 1
 )
 SELECT CASE
  WHEN b.conflicting OR a.conflicting THEN 'conflict'
  WHEN b.observed_at IS NULL OR a.observed_at IS NULL THEN 'unobserved'
  WHEN a.observed_at-b.observed_at>interval '3 hours' THEN 'gap'
  WHEN b.visit<>a.visit OR b.present<>a.present THEN 'transition'
  WHEN b.present AND a.present THEN 'bracketed_present'
  ELSE 'bracketed_absent' END
 FROM (SELECT 1) base LEFT JOIN before_point b ON true LEFT JOIN after_point a ON true
$point$;
REVOKE ALL ON FUNCTION private.cwl_grind_battle_membership_at(uuid,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_battle_membership_at(uuid,text,text,timestamptz) TO service_role;

-- Shadow diagnostic only: no campaign qualification, no confirmed credits.
CREATE FUNCTION private.cwl_grind_battle_membership_review(p_clan uuid,p_tag text,p_player text,p_lo timestamptz,p_hi timestamptz)
RETURNS TABLE(battle_at timestamptz,mode text,stars smallint,scope_status text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $point$
 SELECT r.battle_at,r.mode,r.stars,CASE WHEN r.conflicting THEN 'battle_conflict'
 ELSE private.cwl_grind_battle_membership_at(p_clan,p_tag,p_player,r.battle_at) END
 FROM private.cwl_grind_battle_reconciled(p_clan,p_tag,p_player,p_lo,p_hi) r
$point$;
REVOKE ALL ON FUNCTION private.cwl_grind_battle_membership_review(uuid,text,text,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_battle_membership_review(uuid,text,text,timestamptz,timestamptz) TO service_role;

-- SOURCE: supabase/experimental/grind-battle-progress.sql
-- EXPERIMENTAL: pragmatic Grind scoring convention approved 10.12.2026.
-- Two nearby present observations in the same visit are sufficient for
-- contest credit; a hidden brief leave/rejoin is not a disqualifier.
-- Known absence, missing brackets, gaps and conflicts never subtract credit
-- from other attacks and never set a player's eligibility to failed.
CREATE FUNCTION private.cwl_grind_battle_progress(p_clan uuid,p_tag text,p_player text,p_start date,p_end date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $progress$
 WITH bounds AS (
  SELECT p_start::timestamp AT TIME ZONE 'Europe/Vienna' lo,
   (p_end+1)::timestamp AT TIME ZONE 'Europe/Vienna' hi
  WHERE p_end>=p_start
 ), reviewed AS (
  SELECT r.* FROM bounds b CROSS JOIN LATERAL
   private.cwl_grind_battle_membership_review(p_clan,p_tag,p_player,b.lo,b.hi) r
 ), eligible AS (
  SELECT mode,count(*)::bigint attacks,sum(stars)::bigint stars,
   count(*) FILTER(WHERE stars=3)::bigint triples
  FROM reviewed WHERE scope_status='bracketed_present'
   AND (mode<>'HOME_VILLAGE' OR stars>=1) GROUP BY mode
 ), metrics AS (
  SELECT (CASE mode WHEN 'RANKED' THEN 'ranked' WHEN 'HOME_VILLAGE' THEN 'home' ELSE 'legend' END)||m.name metric,
   m.value FROM eligible CROSS JOIN LATERAL
   (VALUES ('Attacks',attacks),('Stars',stars),('Triples',triples)) m(name,value)
   WHERE mode<>'LEGEND' OR m.name<>'Triples'
 ), coverage AS (
  SELECT count(*) FILTER(WHERE scope_status='bracketed_absent') absent,
   count(*) FILTER(WHERE scope_status IN ('transition','gap','unobserved')) pending,
   count(*) FILTER(WHERE scope_status IN ('conflict','battle_conflict')) conflicts,
   count(*) FILTER(WHERE scope_status='bracketed_present' AND mode='HOME_VILLAGE' AND stars=0) home_losses
  FROM reviewed
 )
 SELECT jsonb_build_object('evidence',coalesce((SELECT jsonb_object_agg(metric,
  jsonb_build_object('value',value,'coverage','lower_bound')) FROM metrics),'{}'::jsonb),
  'membershipPolicy','observed_brackets_v1','coverage','unknown','excludedAbsent',absent,
  'pendingScope',pending,'conflicts',conflicts,'excludedHomeLosses',home_losses)
 FROM coverage
$progress$;
REVOKE ALL ON FUNCTION private.cwl_grind_battle_progress(uuid,text,text,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_battle_progress(uuid,text,text,date,date) TO service_role;

-- SOURCE: supabase/experimental/grind-battle-bridge.sql
-- EXPERIMENTAL: service-only REST bridge; no browser/public data access.
-- All writes require a currently valid lease and a fresh server-owned scope.
CREATE FUNCTION public.cwl_grind_battle_claim()
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $bridge$
 SELECT private.cwl_claim_grind_battle_rotation()
$bridge$;
CREATE FUNCTION public.cwl_grind_battle_finish(p_token uuid,p_cursor text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $bridge$
 SELECT private.cwl_finish_grind_battle_rotation(p_token,p_cursor)
$bridge$;
CREATE FUNCTION public.cwl_grind_battle_scopes(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $bridge$
DECLARE scopes jsonb;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM private.cwl_grind_battle_control WHERE singleton AND enabled AND lease_token=p_token AND lease_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'battle lease unavailable' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.clan_id,s.player_tag,s.start),'[]'::jsonb) INTO scopes
 FROM (SELECT * FROM private.cwl_grind_battle_capture_scopes() LIMIT 10001) s;
 IF jsonb_array_length(scopes)>10000 THEN RAISE EXCEPTION 'battle scope limit';END IF;
 RETURN scopes;
END
$bridge$;
CREATE FUNCTION public.cwl_grind_battle_record(p_token uuid,p_clan uuid,p_tag text,p_player text,p_rows jsonb,p_poll_quality text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $bridge$
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM private.cwl_grind_battle_control WHERE singleton AND enabled AND lease_token=p_token AND lease_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('skipped','lease_unavailable');END IF;
 RETURN private.cwl_record_grind_battle_campaign_evidence(p_clan,p_tag,p_player,p_rows,p_poll_quality);
END
$bridge$;
REVOKE ALL ON FUNCTION public.cwl_grind_battle_claim(),public.cwl_grind_battle_finish(uuid,text),public.cwl_grind_battle_scopes(uuid),public.cwl_grind_battle_record(uuid,uuid,text,text,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cwl_grind_battle_claim(),public.cwl_grind_battle_finish(uuid,text),public.cwl_grind_battle_scopes(uuid),public.cwl_grind_battle_record(uuid,uuid,text,text,jsonb,text) TO service_role;

-- SOURCE: supabase/experimental/grind-games-counter.sql
-- EXPERIMENTAL: Games Champion is an account lifetime counter, not a
-- clan-games ledger. Only bounded same-visit observed increases are candidates.
-- Keep last baseline + positive deltas, not an entire profile per poll.
CREATE TABLE private.cwl_grind_games_baseline (
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 player_tag text NOT NULL CHECK(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 observed_at timestamptz NOT NULL,
 counter_value bigint NOT NULL CHECK(counter_value BETWEEN 0 AND 9007199254740991),
 visit_number integer NOT NULL CHECK(visit_number>=1),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag)
);
CREATE TABLE private.cwl_grind_games_deltas (
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL,
 player_tag text NOT NULL,
 interval_start timestamptz NOT NULL,
 observed_at timestamptz NOT NULL,
 positive_delta bigint NOT NULL CHECK(positive_delta>0),
 visit_number integer NOT NULL CHECK(visit_number>=1),
 CHECK(interval_start<observed_at AND observed_at-interval_start<=interval '3 hours'),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag,observed_at)
);
ALTER TABLE private.cwl_grind_games_baseline ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.cwl_grind_games_deltas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_games_baseline,private.cwl_grind_games_deltas FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE(observed_at,counter_value,visit_number) ON private.cwl_grind_games_baseline TO service_role;
GRANT SELECT,INSERT ON private.cwl_grind_games_deltas TO service_role;

-- Trusted caller verifies the exact player profile and current clan. Scope
-- rechecked under lock; raw browser data is never accepted. Baseline only on
-- first poll, reset, visit change or gap; old deltas survive.
CREATE FUNCTION private.cwl_record_grind_games_counter(p_clan uuid,p_tag text,p_player text,p_at timestamptz,p_value bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $games$
DECLARE previous private.cwl_grind_games_baseline%ROWTYPE; visit int; delta bigint:=0; reason text:='baseline'; had_previous boolean;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 IF p_at IS NULL OR p_at>clock_timestamp() OR p_at<clock_timestamp()-interval '3 hours'
 OR p_value IS NULL OR p_value NOT BETWEEN 0 AND 9007199254740991
 OR coalesce(p_tag,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' OR coalesce(p_player,'') !~ '^#[0289PYLQGRJCUV]{3,15}$'
 THEN RAISE EXCEPTION 'invalid games counter' USING ERRCODE='22023';END IF;
 PERFORM 1 FROM public.cwl_clans WHERE id=p_clan AND clash_tag=p_tag FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','no_scope','delta',0);END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('grind-games|'||p_clan::text||'|'||p_tag||'|'||p_player,0));
 SELECT t.observed_visits INTO visit FROM public.cwl_clan_member_tenure t
 WHERE t.clan_id=p_clan AND t.source_clash_tag=p_tag AND t.player_tag=p_player AND t.is_present
 AND t.last_present_at BETWEEN p_at-interval '3 hours' AND clock_timestamp()
 AND t.state_changed_at<=p_at FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','no_scope','delta',0);END IF;
 PERFORM 1 FROM public.cwl_activity_campaigns a
 WHERE a.clan_id=p_clan AND a.clan_tag=p_tag AND a.official IS NULL
 AND p_at>=a.start_date::timestamp AT TIME ZONE 'Europe/Vienna'
 AND p_at<(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna' ORDER BY a.id FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','no_scope','delta',0);END IF;
 SELECT * INTO previous FROM private.cwl_grind_games_baseline b
 WHERE b.clan_id=p_clan AND b.source_clash_tag=p_tag AND b.player_tag=p_player FOR UPDATE;
 had_previous:=FOUND;
 IF had_previous THEN
  IF p_at<=previous.observed_at THEN
   RETURN jsonb_build_object('status',CASE WHEN p_at=previous.observed_at AND p_value<>previous.counter_value THEN 'conflict' ELSE 'duplicate_or_old' END,'delta',0);
  END IF;
  IF visit<>previous.visit_number THEN reason:='new_visit';
  ELSIF p_at-previous.observed_at>interval '3 hours' THEN reason:='gap';
  ELSIF p_value<previous.counter_value THEN reason:='reset';
  ELSIF NOT EXISTS(SELECT 1 FROM public.cwl_activity_campaigns a
   WHERE a.clan_id=p_clan AND a.clan_tag=p_tag AND a.official IS NULL
   AND previous.observed_at>=a.start_date::timestamp AT TIME ZONE 'Europe/Vienna'
   AND p_at<(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna') THEN reason:='boundary';
  ELSE
   delta:=p_value-previous.counter_value;reason:=CASE WHEN delta=0 THEN 'unchanged' ELSE 'increase' END;
   IF delta>0 THEN
    INSERT INTO private.cwl_grind_games_deltas VALUES(p_clan,p_tag,p_player,previous.observed_at,p_at,delta,visit);
   END IF;
  END IF;
 END IF;
 INSERT INTO private.cwl_grind_games_baseline AS b VALUES(p_clan,p_tag,p_player,p_at,p_value,visit)
 ON CONFLICT(clan_id,source_clash_tag,player_tag) DO UPDATE SET observed_at=excluded.observed_at,counter_value=excluded.counter_value,visit_number=excluded.visit_number;
 RETURN jsonb_build_object('status',reason,'delta',delta);
END
$games$;
REVOKE ALL ON FUNCTION private.cwl_record_grind_games_counter(uuid,text,text,timestamptz,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_record_grind_games_counter(uuid,text,text,timestamptz,bigint) TO service_role;

-- A lower bound under the same observed-membership convention, not a
-- provider-certified clan attribution. No baseline is not a confirmed zero.
CREATE FUNCTION private.cwl_grind_games_progress(p_clan uuid,p_tag text,p_player text,p_start date,p_end date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $games$
 WITH rows AS (
  SELECT d.positive_delta FROM private.cwl_grind_games_deltas d
  JOIN public.cwl_clans c ON c.id=d.clan_id AND c.clash_tag=d.source_clash_tag
  WHERE d.clan_id=p_clan AND d.source_clash_tag=p_tag AND d.player_tag=p_player AND p_end>=p_start
  AND d.interval_start>=p_start::timestamp AT TIME ZONE 'Europe/Vienna'
  AND d.observed_at<(p_end+1)::timestamp AT TIME ZONE 'Europe/Vienna'
 )
 SELECT jsonb_build_object('evidence',CASE WHEN count(*)>0 THEN jsonb_build_object('clanGamesPoints',jsonb_build_object('value',sum(positive_delta),'coverage','lower_bound')) ELSE '{}'::jsonb END,
 'membershipPolicy','observed_profile_same_visit_v1','coverage','unknown')
 FROM rows
$games$;
REVOKE ALL ON FUNCTION private.cwl_grind_games_progress(uuid,text,text,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_games_progress(uuid,text,text,date,date) TO service_role;

-- SOURCE: supabase/experimental/grind-games-bridge.sql
-- EXPERIMENTAL: one leased RPC for both sources, no additional game API GET.
-- Games-only observations may succeed while the Battlelog is unavailable;
-- that does not update battle poll freshness. A games error never rolls back
-- an already accepted battle write (isolated subtransaction).
CREATE FUNCTION public.cwl_grind_activity_record(p_token uuid,p_clan uuid,p_tag text,p_player text,p_rows jsonb,p_poll_quality text,p_games_at timestamptz,p_games_value bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $bridge$
DECLARE battle jsonb:='{}'::jsonb; games jsonb;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM private.cwl_grind_battle_control WHERE singleton AND enabled AND lease_token=p_token AND lease_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('skipped','lease_unavailable');END IF;
 IF (p_rows IS NULL)<>(p_poll_quality IS NULL) OR p_games_at IS NULL OR p_games_value IS NULL
 THEN RAISE EXCEPTION 'invalid activity sample' USING ERRCODE='22023';END IF;
 IF p_rows IS NOT NULL THEN
  battle:=private.cwl_record_grind_battle_campaign_evidence(p_clan,p_tag,p_player,p_rows,p_poll_quality);
  IF battle ? 'skipped' THEN RETURN battle;END IF;
 END IF;
 BEGIN
  games:=private.cwl_record_grind_games_counter(p_clan,p_tag,p_player,p_games_at,p_games_value);
 EXCEPTION WHEN OTHERS THEN
  games:=jsonb_build_object('status','unavailable','delta',0);
 END;
 RETURN battle||jsonb_build_object('games',games);
END
$bridge$;
REVOKE ALL ON FUNCTION public.cwl_grind_activity_record(uuid,uuid,text,text,jsonb,text,timestamptz,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cwl_grind_activity_record(uuid,uuid,text,text,jsonb,text,timestamptz,bigint) TO service_role;

-- SOURCE: supabase/experimental/grind-new-source-campaign.sql
-- EXPERIMENTAL: connect observed activity to the existing owner evaluation.
-- Goal readiness is a separate administrator decision, default false.
-- Existing saved rules and official receipts are not rewritten.
ALTER TABLE private.cwl_grind_battle_control
 ADD COLUMN battle_goals_enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN games_goals_enabled boolean NOT NULL DEFAULT false;
CREATE FUNCTION private.cwl_grind_source_ready(p_metric text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $ready$
 SELECT coalesce((SELECT enabled AND CASE
  WHEN p_metric='clanGamesPoints' THEN games_goals_enabled
  WHEN p_metric IN ('rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples') THEN battle_goals_enabled
  ELSE false END FROM private.cwl_grind_battle_control WHERE singleton),false)
$ready$;
REVOKE ALL ON FUNCTION private.cwl_grind_source_ready(text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.cwl_activity_new_sources_context(p_clan uuid,p_tag text,p_start date,p_end date,p_players jsonb,p_battle boolean,p_games boolean)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $context$
 WITH base AS (SELECT value AS p FROM jsonb_array_elements(p_players)),
 bounds AS (SELECT p_start::timestamp AT TIME ZONE 'Europe/Vienna' lo,(p_end+1)::timestamp AT TIME ZONE 'Europe/Vienna' hi),
 relevant AS (
  SELECT p->>'tag' tag FROM base
  UNION SELECT x.player_tag FROM private.cwl_grind_battle_observations x,bounds b
  WHERE p_battle AND x.clan_id=p_clan AND x.source_clash_tag=p_tag AND x.battle_at>=b.lo AND x.battle_at<b.hi
  UNION SELECT x.player_tag FROM private.cwl_grind_games_deltas x,bounds b
  WHERE p_games AND x.clan_id=p_clan AND x.source_clash_tag=p_tag AND x.interval_start>=b.lo AND x.observed_at<b.hi
 ), names AS (
  SELECT DISTINCT ON (m->>'playerTag') m->>'playerTag' tag,left(m->>'name',80) name
  FROM public.cwl_cloud_profiles p
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p.profile_json->'members')='array'
    THEN p.profile_json->'members' ELSE '[]'::jsonb END) m
  WHERE p.clan_id=p_clan AND m->>'playerTag' IS NOT NULL ORDER BY m->>'playerTag',m->>'name'
 ), enriched AS (
  SELECT t.tag,coalesce(b.p,jsonb_build_object('tag',t.tag,'name',coalesce(n.name,t.tag),'discord',m.discord))
   ||jsonb_build_object('evidence',coalesce(b.p->'evidence','{}'::jsonb)
    ||CASE WHEN p_battle THEN coalesce(bt.e->'evidence','{}'::jsonb) ELSE '{}'::jsonb END
    ||CASE WHEN p_games THEN coalesce(g.e->'evidence','{}'::jsonb) ELSE '{}'::jsonb END) AS row
  FROM relevant t LEFT JOIN base b ON b.p->>'tag'=t.tag LEFT JOIN names n ON n.tag=t.tag
  LEFT JOIN public.cwl_activity_member_marks m ON m.clan_id=p_clan AND m.clan_tag=p_tag AND m.player_tag=t.tag
  LEFT JOIN LATERAL (SELECT private.cwl_grind_battle_progress(p_clan,p_tag,t.tag,p_start,p_end) e WHERE p_battle) bt ON true
  LEFT JOIN LATERAL (SELECT private.cwl_grind_games_progress(p_clan,p_tag,t.tag,p_start,p_end) e WHERE p_games) g ON true
 )
 SELECT coalesce(jsonb_agg(row ORDER BY tag),'[]'::jsonb) FROM enriched
$context$;
REVOKE ALL ON FUNCTION private.cwl_activity_new_sources_context(uuid,text,date,date,jsonb,boolean,boolean) FROM PUBLIC,anon,authenticated;

DO $patch$
DECLARE f regprocedure:='private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean)'::regprocedure;
 d text:=pg_get_functiondef(f);a text;b text;
BEGIN
 a:=$old$return jsonb_build_object('raidAvailable',private.cwl_grind_raid_ready());$old$;
 b:=$new$return jsonb_build_object('raidAvailable',private.cwl_grind_raid_ready(),
 'battleAvailable',private.cwl_grind_source_ready('rankedAttacks'),'gamesAvailable',private.cwl_grind_source_ready('clanGamesPoints'));$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'capabilities changed';END IF; d:=replace(d,a,b);
 a:=$old$elsif k in ('donations','cwStars','cwAttacks','cwTriples','cwlStars','cwlAttacks','cwlTriples','raidAttacks','capitalGold','raidCompletedWeekends') then$old$;
 b:=$new$elsif k in ('rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples','clanGamesPoints') then
    if (p_action='create' or p_rules is distinct from c.rules) and not private.cwl_grind_source_ready(k) then raise exception 'activity_metric_not_available';end if;
    if jsonb_typeof(rule->'minimum') is distinct from 'number' or coalesce(rule->>'minimum','') !~ '^[0-9]{1,8}$' then raise exception 'invalid_activity_rule';end if;
   elsif k in ('donations','cwStars','cwAttacks','cwTriples','cwlStars','cwlAttacks','cwlTriples','raidAttacks','capitalGold','raidCompletedWeekends') then$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'metric validator changed';END IF; d:=replace(d,a,b);
 a:=$old$  players:=raid_context->'players';
 end if;$old$;
 b:=$new$  players:=raid_context->'players';
 end if;
 if exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric' in
 ('rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples','clanGamesPoints')) then
  players:=private.cwl_activity_new_sources_context(p_clan,own,c.start_date,least(c.end_date,today),players,
   exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric' in ('rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples')),
   exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric'='clanGamesPoints'));
 end if;$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'source dispatch changed';END IF;
 EXECUTE replace(d,a,b);
 IF has_function_privilege('anon',f,'execute') THEN RAISE EXCEPTION 'unexpected activity ACL';END IF;
END
$patch$;

-- SOURCE: supabase/experimental/grind-public-progress.sql
-- EXPERIMENTAL: cached public event projection. Only the owner publishes.
-- No visitor triggers a qualification calculation or accesses raw tables.
CREATE TABLE private.cwl_grind_publications (
 campaign_id uuid PRIMARY KEY REFERENCES public.cwl_activity_campaigns(id) ON DELETE CASCADE,
 public_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 published boolean NOT NULL DEFAULT true,
 refreshed_at timestamptz NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND octet_length(payload::text)<=1048576)
);
ALTER TABLE private.cwl_grind_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_publications FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.cwl_grind_public_player_ref(p_public uuid,p_tag text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path='' AS $ref$
 SELECT substr(encode(sha256(convert_to(p_public::text||'|'||p_tag,'UTF8')),'hex'),1,24)
$ref$;
REVOKE ALL ON FUNCTION private.cwl_grind_public_player_ref(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.cwl_grind_public_payload(p_public uuid,p_clan uuid,p_tag text,p_result jsonb,p_at timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $projection$
 WITH source AS (
  SELECT coalesce(p_result->'official'->'rows',p_result->'rows','[]'::jsonb) rows,
   coalesce(p_result->'official'->'pool',p_result->'pool','[]'::jsonb) pool,
   p_result->'official' official
 ), allowed AS (
  SELECT ARRAY['donations','cwStars','cwAttacks','cwTriples','raidCompletedWeekends',
  'rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples','clanGamesPoints','discord','voted'] keys
 ), players AS (
  SELECT r,private.cwl_grind_public_player_ref(p_public,r->>'tag') ref,
   CASE WHEN coalesce(r->>'name','')='' OR r->>'name'=r->>'tag' THEN
    'Spieler '||right(private.cwl_grind_public_player_ref(p_public,r->>'tag'),6)
    ELSE left(r->>'name',80) END display_name
  FROM source CROSS JOIN LATERAL jsonb_array_elements(rows) r
 ), public_rows AS (
  SELECT jsonb_build_object('id',p.ref,'name',p.display_name,'status',p.r->>'status',
   'checks',coalesce((SELECT jsonb_agg(jsonb_build_object('metric',c->>'metric','minimum',c->'minimum',
    'value',c->'value','status',c->>'status','coverage',coalesce(c->>'coverage',p.r->'evidence'->(c->>'metric')->>'coverage','unknown')) ORDER BY ord)
    FROM jsonb_array_elements(coalesce(p.r->'checks','[]'::jsonb)) WITH ORDINALITY x(c,ord),allowed a WHERE c->>'metric'=ANY(a.keys)),'[]'::jsonb),
   'qualification',CASE WHEN p.r ? 'qualification' THEN jsonb_build_object(
    'optionalMet',p.r#>'{qualification,optionalMet}','minimumOptionalCategories',p.r#>'{qualification,minimumOptionalCategories}',
    'baseTickets',p.r#>'{qualification,baseTickets}','bonusTickets',p.r#>'{qualification,bonusTickets}',
    'bonusPending',p.r#>'{qualification,bonusPending}') ELSE NULL END,
   'tickets',coalesce((SELECT coalesce((x->>'tickets')::int,1) FROM source CROSS JOIN LATERAL jsonb_array_elements(pool) x WHERE x->>'tag'=p.r->>'tag'),0),
   'sources',jsonb_build_object(
    'donations',jsonb_build_object('lastObservedAt',t.last_donations_at,'kind','counter_observation'),
    'wars',jsonb_build_object('lastObservedAt',NULL,'kind','unknown'),
    'raid',jsonb_build_object('lastObservedAt',raid.observed_at,'kind','ended_raid_evidence'),
    'battle',jsonb_build_object('lastObservedAt',bt.last_poll_at,'lastCleanAt',bt.last_clean_at,'quality',bt.last_quality,'kind','poll'),
    'games',jsonb_build_object('lastObservedAt',g.observed_at,'kind','counter_observation')
   )) row,p.ref,p.display_name
  FROM players p
  LEFT JOIN public.cwl_clan_member_tenure t ON t.clan_id=p_clan AND t.source_clash_tag=p_tag AND t.player_tag=p.r->>'tag'
  LEFT JOIN private.cwl_grind_battle_poll_status bt ON bt.clan_id=p_clan AND bt.source_clash_tag=p_tag AND bt.player_tag=p.r->>'tag'
  LEFT JOIN private.cwl_grind_games_baseline g ON g.clan_id=p_clan AND g.source_clash_tag=p_tag AND g.player_tag=p.r->>'tag'
  LEFT JOIN LATERAL (SELECT max(o.observed_at) observed_at FROM private.cwl_grind_raid_observations o
   WHERE o.clan_id=p_clan AND o.source_clash_tag=p_tag AND EXISTS(SELECT 1 FROM jsonb_array_elements(o.members) m WHERE m->>'tag'=p.r->>'tag')) raid ON true
 ), public_pool AS (
  SELECT jsonb_build_object('id',p.ref,'name',p.display_name,'tickets',coalesce((x->>'tickets')::int,1)) row,ord
  FROM source CROSS JOIN LATERAL jsonb_array_elements(pool) WITH ORDINALITY q(x,ord)
  JOIN players p ON p.r->>'tag'=x->>'tag'
 )
 SELECT jsonb_build_object('schemaVersion',1,'title',p_result->>'title','start',p_result->>'start','end',p_result->>'end','refreshedAt',p_at,
  'rules',coalesce((SELECT jsonb_agg(jsonb_build_object('metric',x->>'metric','minimum',x->'minimum') ORDER BY ord)
    FROM jsonb_array_elements(p_result->'rules') WITH ORDINALITY q(x,ord),allowed a WHERE x->>'metric'=ANY(a.keys)),'[]'::jsonb),
  'qualificationPolicy',(SELECT x->'minimum' FROM jsonb_array_elements(p_result->'rules') x WHERE x->>'metric'='qualificationPolicy'),
  'onePerPerson',p_result->'rules' @> '[{"metric":"onePerPerson","minimum":true}]'::jsonb,
  'participants',coalesce((SELECT jsonb_agg(row ORDER BY display_name,ref) FROM public_rows),'[]'::jsonb),
  'totalTickets',coalesce((SELECT sum((row->>'tickets')::int) FROM public_pool),0),
  'official',CASE WHEN source.official IS NOT NULL AND source.official<>'null'::jsonb THEN jsonb_build_object(
   'drawnAt',source.official->'drawnAt','winnerId',private.cwl_grind_public_player_ref(p_public,source.official#>>'{winner,tag}'),
   'ticket',source.official->'ticket','pool',coalesce((SELECT jsonb_agg(row ORDER BY ord) FROM public_pool),'[]'::jsonb)) ELSE NULL END)
 FROM source
$projection$;
REVOKE ALL ON FUNCTION private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

-- Owner-only publication control. Use the existing authoritative owner read,
-- never accept a browser-supplied snapshot. Refresh retains the same link.
-- Withdrawal leaves the cached payload inaccessible; republish rotates link.
CREATE FUNCTION public.cwl_grind_publication_manage(p_clan uuid,p_campaign uuid,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $manage$
DECLARE c public.cwl_activity_campaigns%ROWTYPE; saved private.cwl_grind_publications%ROWTYPE; actor uuid:=auth.uid();
 result jsonb; token uuid; now_at timestamptz:=clock_timestamp(); payload jsonb;
BEGIN
 IF actor IS NULL OR p_action IS NULL OR p_action NOT IN ('status','publish','refresh','withdraw')
 THEN RAISE EXCEPTION 'invalid publication request' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM public.cwl_clans x WHERE x.id=p_clan AND x.owner_user_id=actor FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'publication owner only' USING ERRCODE='42501';END IF;
 SELECT a.* INTO c FROM public.cwl_activity_campaigns a JOIN public.cwl_clans x ON x.id=a.clan_id AND x.clash_tag=a.clan_tag
 WHERE a.id=p_campaign AND a.clan_id=p_clan FOR UPDATE OF a;
 IF NOT FOUND THEN RAISE EXCEPTION 'publication unavailable' USING ERRCODE='42501';END IF;
 SELECT * INTO saved FROM private.cwl_grind_publications WHERE campaign_id=c.id;
 IF p_action='status' THEN
  RETURN jsonb_build_object('published',coalesce(saved.published,false),'publicId',CASE WHEN saved.published THEN saved.public_id END,'refreshedAt',saved.refreshed_at);
 END IF;
 IF p_action='withdraw' THEN
  UPDATE private.cwl_grind_publications SET published=false WHERE campaign_id=c.id;
  RETURN jsonb_build_object('published',false);
 END IF;
 IF p_action='refresh' AND saved.published IS DISTINCT FROM true THEN RAISE EXCEPTION 'publication not enabled';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(c.rules) r WHERE coalesce(r->>'metric','') NOT IN
 ('donations','cwStars','cwAttacks','cwTriples','raidCompletedWeekends','rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples','clanGamesPoints','discord','voted','onePerPerson','qualificationPolicy'))
 THEN RAISE EXCEPTION 'legacy campaign cannot be published';END IF;
 token:=CASE WHEN saved.published THEN saved.public_id ELSE gen_random_uuid() END;
 result:=private.cwl_activity_manage(p_clan,'read',c.id);
 payload:=private.cwl_grind_public_payload(token,p_clan,c.clan_tag,result,now_at);
 IF jsonb_array_length(payload->'participants')>1000 THEN RAISE EXCEPTION 'publication participant limit';END IF;
 INSERT INTO private.cwl_grind_publications AS old(campaign_id,public_id,published,refreshed_at,payload)
 VALUES(c.id,token,true,now_at,payload)
 ON CONFLICT(campaign_id) DO UPDATE SET public_id=excluded.public_id,published=true,refreshed_at=excluded.refreshed_at,payload=excluded.payload;
 RETURN jsonb_build_object('published',true,'publicId',token,'refreshedAt',now_at);
END
$manage$;
REVOKE ALL ON FUNCTION public.cwl_grind_publication_manage(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_publication_manage(uuid,uuid,text) TO authenticated;

-- One indexed cached lookup. An unknown, withdrawn or relinked event is
-- indistinguishable. No actor, tags, campaign ID, notes, witness or raw rows.
CREATE FUNCTION public.cwl_grind_public_read(p_public uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $public$
 SELECT p.payload FROM private.cwl_grind_publications p
 JOIN public.cwl_activity_campaigns a ON a.id=p.campaign_id
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE p.public_id=p_public AND p.published
$public$;
REVOKE ALL ON FUNCTION public.cwl_grind_public_read(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_public_read(uuid) TO anon,authenticated;

-- SOURCE: supabase/experimental/grind-public-refresh.sql
-- EXPERIMENTAL: automatic public snapshots. Reuse exactly the owner
-- evaluator without spoofing JWT/session claims or widening public privileges.
-- The explicit actor is supplied only by trusted server code.
DO $patch$
DECLARE f regprocedure:='private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean)'::regprocedure;
 d text:=pg_get_functiondef(f); internal_def text;
BEGIN
 IF (length(d)-length(replace(d,'actor uuid:=auth.uid();','')))/length('actor uuid:=auth.uid();')<>1
 THEN RAISE EXCEPTION 'activity actor anchor changed';END IF;
 IF strpos(d,'FUNCTION private.cwl_activity_manage(')=0 THEN RAISE EXCEPTION 'activity signature changed';END IF;
 internal_def:=replace(d,'FUNCTION private.cwl_activity_manage(','FUNCTION private.cwl_activity_manage_internal(p_actor uuid, ');
 internal_def:=replace(internal_def,'actor uuid:=auth.uid();','actor uuid:=p_actor;');
 EXECUTE internal_def;
END
$patch$;
REVOKE ALL ON FUNCTION private.cwl_activity_manage_internal(uuid,uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.cwl_activity_manage(
 p_clan uuid,p_action text,p_id uuid DEFAULT NULL,p_revision bigint DEFAULT NULL,
 p_title text DEFAULT NULL,p_start date DEFAULT NULL,p_end date DEFAULT NULL,
 p_rules jsonb DEFAULT NULL,p_decisions jsonb DEFAULT NULL,p_witness text DEFAULT NULL,
 p_player text DEFAULT NULL,p_discord boolean DEFAULT NULL
) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $owner$
 SELECT private.cwl_activity_manage_internal(auth.uid(),p_clan,p_action,p_id,p_revision,p_title,p_start,p_end,p_rules,p_decisions,p_witness,p_player,p_discord)
$owner$;
-- Stop refreshing archived official results after the first official snapshot.
-- Retry on later ticks if one event fails; do not expose raw error details.
CREATE FUNCTION private.cwl_grind_refresh_publications(p_limit integer DEFAULT 4)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $refresh$
DECLARE item record; result jsonb; projection jsonb; done integer:=0; failed integer:=0;
 at_time timestamptz;
BEGIN
 IF current_user<>'postgres' THEN RAISE EXCEPTION 'administrator only' USING ERRCODE='42501';END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'invalid refresh limit';END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended('cwl-grind-public-refresh',0)) THEN
 RETURN jsonb_build_object('status','busy','refreshed',0,'failed',0);END IF;
 FOR item IN
 SELECT p.campaign_id,p.public_id,p.refreshed_at,a.clan_id,a.clan_tag,c.owner_user_id
 FROM private.cwl_grind_publications p
 JOIN public.cwl_activity_campaigns a ON a.id=p.campaign_id
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE p.published AND (p.payload->'official' IS NULL OR p.payload->'official'='null'::jsonb)
 AND (p.refreshed_at<=clock_timestamp()-interval '5 minutes' OR a.official IS NOT NULL)
 ORDER BY p.refreshed_at,p.campaign_id LIMIT p_limit
 LOOP
  BEGIN
   -- Same lock order as owner publish/withdraw: clan then campaign.
   PERFORM 1 FROM public.cwl_clans c WHERE c.id=item.clan_id AND c.clash_tag=item.clan_tag AND c.owner_user_id=item.owner_user_id FOR SHARE;
   IF NOT FOUND THEN CONTINUE;END IF;
   PERFORM 1 FROM public.cwl_activity_campaigns a WHERE a.id=item.campaign_id AND a.clan_id=item.clan_id AND a.clan_tag=item.clan_tag FOR UPDATE SKIP LOCKED;
   IF NOT FOUND THEN CONTINUE;END IF;
   PERFORM 1 FROM private.cwl_grind_publications p WHERE p.campaign_id=item.campaign_id AND p.public_id=item.public_id AND p.published AND p.refreshed_at=item.refreshed_at FOR UPDATE;
   IF NOT FOUND THEN CONTINUE;END IF;
   result:=private.cwl_activity_manage_internal(item.owner_user_id,item.clan_id,'read',item.campaign_id);
   at_time:=clock_timestamp();
   projection:=private.cwl_grind_public_payload(item.public_id,item.clan_id,item.clan_tag,result,at_time);
   IF jsonb_array_length(projection->'participants')>1000 THEN RAISE EXCEPTION 'publication participant limit';END IF;
   UPDATE private.cwl_grind_publications SET payload=projection,refreshed_at=at_time WHERE campaign_id=item.campaign_id;
   done:=done+1;
  EXCEPTION WHEN OTHERS THEN failed:=failed+1;
  END;
 END LOOP;
 RETURN jsonb_build_object('status','checked','refreshed',done,'failed',failed);
END
$refresh$;
REVOKE ALL ON FUNCTION private.cwl_grind_refresh_publications(integer) FROM PUBLIC,anon,authenticated,service_role;
-- Candidate schedule only; intentionally not activated in this migration.
-- Proposed: */5 * * * *, independent of collector cadence.

DO $post$
BEGIN
 IF EXISTS(SELECT 1 FROM private.cwl_grind_battle_control WHERE enabled OR battle_goals_enabled OR games_goals_enabled) THEN RAISE EXCEPTION 'unexpected enabled capture';END IF;
 IF NOT EXISTS(SELECT 1 FROM private.cwl_grind_battle_control WHERE singleton) THEN RAISE EXCEPTION 'missing control';END IF;
 IF has_function_privilege('anon','public.cwl_grind_publication_manage(uuid,uuid,text)','execute') OR NOT has_function_privilege('anon','public.cwl_grind_public_read(uuid)','execute') OR NOT has_function_privilege('authenticated','public.cwl_grind_publication_manage(uuid,uuid,text)','execute') THEN RAISE EXCEPTION 'publication ACL';END IF;
 IF has_function_privilege('anon','public.cwl_grind_activity_record(uuid,uuid,text,text,jsonb,text,timestamptz,bigint)','execute') OR has_function_privilege('authenticated','public.cwl_grind_activity_record(uuid,uuid,text,text,jsonb,text,timestamptz,bigint)','execute') THEN RAISE EXCEPTION 'collector ACL';END IF;
 IF public.cwl_grind_public_read(gen_random_uuid()) IS NOT NULL THEN RAISE EXCEPTION 'unexpected public event';END IF;
 IF private.cwl_grind_refresh_publications()->>'refreshed'<>'0' THEN RAISE EXCEPTION 'unexpected refresh';END IF;
END $post$;
