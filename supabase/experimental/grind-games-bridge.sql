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
