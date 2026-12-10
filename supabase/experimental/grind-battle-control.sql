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
