-- Installed 2026-12-10; portable schema statements. Production guards executed around migration.
BEGIN;
-- Additive raw response metadata: no extra provider requests, no additional
-- out-of-window attack rows, and no assertion of complete evidence.
CREATE TABLE private.cwl_grind_battle_response_coverage (
 clan_id uuid NOT NULL,source_clash_tag text NOT NULL,player_tag text NOT NULL,observed_at timestamptz NOT NULL,
 read_started timestamptz NOT NULL,received_at timestamptz NOT NULL,
 raw_count integer NOT NULL CHECK(raw_count BETWEEN 0 AND 200),
 timed_count integer NOT NULL CHECK(timed_count BETWEEN 0 AND raw_count),
 oldest_at timestamptz,newest_at timestamptz,paged boolean NOT NULL,
 CHECK(read_started<=received_at AND received_at<=observed_at+interval '5 seconds'),
 CHECK((timed_count=0 AND oldest_at IS NULL AND newest_at IS NULL) OR
 (timed_count>0 AND oldest_at IS NOT NULL AND newest_at IS NOT NULL AND oldest_at<=newest_at AND newest_at<=received_at)),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag,observed_at),
 FOREIGN KEY(clan_id,source_clash_tag,player_tag,observed_at) REFERENCES private.cwl_grind_battle_poll_observations ON DELETE CASCADE
);
ALTER TABLE private.cwl_grind_battle_response_coverage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_battle_response_coverage FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON private.cwl_grind_battle_response_coverage TO service_role;
-- Old RPCs stay functional during rollout. The existing leased writers
-- enforce identity/scope and record the poll before this metadata is linked.
CREATE FUNCTION public.cwl_grind_activity_record_with_coverage(p_token uuid,p_clan uuid,p_tag text,p_player text,p_rows jsonb,p_poll_quality text,p_poll_meta jsonb,p_games_at timestamptz DEFAULT NULL,p_games_value bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $coverage$
DECLARE result jsonb; poll_at timestamptz; n int; raw_n int; timed_n int; started timestamptz; received timestamptz; oldest timestamptz; newest timestamptz; inserted int:=0;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 IF (p_games_at IS NULL)<>(p_games_value IS NULL) OR p_poll_quality IS NULL OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid activity sample';END IF;
 IF p_games_at IS NULL THEN result:=public.cwl_grind_battle_record(p_token,p_clan,p_tag,p_player,p_rows,p_poll_quality);
 ELSE result:=public.cwl_grind_activity_record(p_token,p_clan,p_tag,p_player,p_rows,p_poll_quality,p_games_at,p_games_value);END IF;
 IF result ? 'skipped' THEN RETURN result;END IF;
 -- Metadata is supplementary; a bad/old metadata payload must not discard
 -- the valid primary battle evidence. Invalid metadata never proves absence.
 BEGIN
  IF jsonb_typeof(p_poll_meta) IS DISTINCT FROM 'object' OR octet_length(p_poll_meta::text)>2048 OR
   p_poll_meta-ARRAY['rawCount','timedCount','oldestAt','newestAt','readStarted','receivedAt','paged']<>'{}'::jsonb OR
   jsonb_typeof(p_poll_meta->'rawCount') IS DISTINCT FROM 'number' OR jsonb_typeof(p_poll_meta->'timedCount') IS DISTINCT FROM 'number' OR
   coalesce(p_poll_meta->>'rawCount','') !~ '^[0-9]{1,3}$' OR coalesce(p_poll_meta->>'timedCount','') !~ '^[0-9]{1,3}$' OR
   jsonb_typeof(p_poll_meta->'paged') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'invalid poll metadata';END IF;
  raw_n:=(p_poll_meta->>'rawCount')::int;timed_n:=(p_poll_meta->>'timedCount')::int;
  started:=(p_poll_meta->>'readStarted')::timestamptz;received:=(p_poll_meta->>'receivedAt')::timestamptz;
  oldest:=(p_poll_meta->>'oldestAt')::timestamptz;newest:=(p_poll_meta->>'newestAt')::timestamptz;
  SELECT o.observed_at,o.normalized_count INTO poll_at,n FROM private.cwl_grind_battle_poll_observations o JOIN private.cwl_grind_battle_poll_status s
   ON s.clan_id=o.clan_id AND s.source_clash_tag=o.source_clash_tag AND s.player_tag=o.player_tag AND s.last_poll_at=o.observed_at
   WHERE o.clan_id=p_clan AND o.source_clash_tag=p_tag AND o.player_tag=p_player;
  IF poll_at IS NULL OR started IS NULL OR received IS NULL OR started>received OR started<poll_at-interval '3 minutes' OR received>poll_at+interval '5 seconds' OR raw_n<n OR timed_n<n THEN RETURN result||jsonb_build_object('coverageRecorded',false);END IF;
  INSERT INTO private.cwl_grind_battle_response_coverage VALUES(p_clan,p_tag,p_player,poll_at,started,received,raw_n,timed_n,oldest,newest,(p_poll_meta->>'paged')::boolean) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted=ROW_COUNT;
 EXCEPTION WHEN OTHERS THEN inserted:=0;
 END;
 RETURN result||jsonb_build_object('coverageRecorded',inserted=1);
END
$coverage$;
REVOKE ALL ON FUNCTION public.cwl_grind_activity_record_with_coverage(uuid,uuid,text,text,jsonb,text,jsonb,timestamptz,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cwl_grind_activity_record_with_coverage(uuid,uuid,text,text,jsonb,text,jsonb,timestamptz,bigint) TO service_role;

COMMIT;
