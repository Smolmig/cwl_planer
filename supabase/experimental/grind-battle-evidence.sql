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
