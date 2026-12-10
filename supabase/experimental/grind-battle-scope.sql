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
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}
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
    AND (EXISTS(SELECT 1 FROM jsonb_array_elements(p_rows) x WHERE x->>'timestamp'=r->>'timestamp' AND (w->'modes') ? (x->>'mode'))
      OR EXISTS(SELECT 1 FROM private.cwl_grind_battle_observations o WHERE o.clan_id=p_clan AND o.source_clash_tag=p_tag
        AND o.player_tag=p_player AND o.battle_at=at_time AND (w->'modes') ? o.mode)))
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
),
 player_tag text NOT NULL CHECK(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $scope$
DECLARE windows jsonb; r jsonb; candidate jsonb; at_time timestamptz;
 accepted jsonb:='[]'::jsonb; filtered int:=0; result jsonb;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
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
    AND (EXISTS(SELECT 1 FROM jsonb_array_elements(p_rows) x WHERE x->>'timestamp'=r->>'timestamp' AND (w->'modes') ? (x->>'mode'))
      OR EXISTS(SELECT 1 FROM private.cwl_grind_battle_observations o WHERE o.clan_id=p_clan AND o.source_clash_tag=p_tag
        AND o.player_tag=p_player AND o.battle_at=at_time AND (w->'modes') ? o.mode)))
  THEN accepted:=accepted||jsonb_build_array(r);
  ELSE filtered:=filtered+1;END IF;
 END LOOP;
 result:=private.cwl_record_grind_battle_evidence(p_clan,p_tag,p_player,accepted);
 RETURN result||jsonb_build_object('filtered',filtered);
END
$scope$;
REVOKE ALL ON FUNCTION private.cwl_record_grind_battle_campaign_evidence(uuid,text,text,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_record_grind_battle_campaign_evidence(uuid,text,text,jsonb,text) TO service_role;
),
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
    AND (EXISTS(SELECT 1 FROM jsonb_array_elements(p_rows) x WHERE x->>'timestamp'=r->>'timestamp' AND (w->'modes') ? (x->>'mode'))
      OR EXISTS(SELECT 1 FROM private.cwl_grind_battle_observations o WHERE o.clan_id=p_clan AND o.source_clash_tag=p_tag
        AND o.player_tag=p_player AND o.battle_at=at_time AND (w->'modes') ? o.mode)))
  THEN accepted:=accepted||jsonb_build_array(r);
  ELSE filtered:=filtered+1;END IF;
 END LOOP;
 result:=private.cwl_record_grind_battle_evidence(p_clan,p_tag,p_player,accepted);
 RETURN result||jsonb_build_object('filtered',filtered);
END
$scope$;
REVOKE ALL ON FUNCTION private.cwl_record_grind_battle_campaign_evidence(uuid,text,text,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_record_grind_battle_campaign_evidence(uuid,text,text,jsonb,text) TO service_role;
