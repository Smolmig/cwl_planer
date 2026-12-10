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
