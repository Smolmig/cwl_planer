-- EXPERIMENTAL ONLY: private, append-only, normalized raid observation variants.
-- No polling, public read access or Grind criterion activation. Backup and live
-- source reconciliation must be proved before this becomes a migration.
CREATE TABLE private.cwl_grind_raid_observations (
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 start_at timestamptz NOT NULL,
 end_at timestamptz NOT NULL CHECK(end_at>start_at),
 payload_hash text NOT NULL CHECK(payload_hash ~ '^[0-9a-f]{64}$'),
 total_attacks integer NOT NULL CHECK(total_attacks BETWEEN 0 AND 20000),
 members jsonb NOT NULL CHECK(jsonb_typeof(members)='array' AND jsonb_array_length(members)<=200),
 observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(clan_id,source_clash_tag,start_at,payload_hash)
);
ALTER TABLE private.cwl_grind_raid_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_raid_observations FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA private TO service_role;
GRANT SELECT,INSERT ON private.cwl_grind_raid_observations TO service_role;

-- Called only by a trusted server collector that has fetched this clan route.
-- Validation is atomic for a whole batch; a retry or reordering cannot add credit.
CREATE FUNCTION public.cwl_record_grind_raid_evidence(p_clan uuid,p_tag text,p_seasons jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $raid$
DECLARE
 actual_tag text; s jsonb; m jsonb; members jsonb; start_time timestamptz; end_time timestamptz;
 total bigint; summed bigint; n int; unique_n int; affected int; inserted int:=0; duplicated int:=0;
 hash text; conflicts int;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 SELECT clash_tag INTO actual_tag FROM public.cwl_clans WHERE id=p_clan FOR SHARE;
 IF actual_tag IS DISTINCT FROM p_tag OR p_tag IS NULL OR p_tag !~ '^#[0289PYLQGRJCUV]{3,15}$'
 THEN RAISE EXCEPTION 'raid clan identity mismatch' USING ERRCODE='22023';END IF;
 IF jsonb_typeof(p_seasons) IS DISTINCT FROM 'array' OR octet_length(p_seasons::text)>524288
 THEN RAISE EXCEPTION 'invalid raid batch' USING ERRCODE='22023';END IF;
 IF jsonb_array_length(p_seasons)>10 THEN RAISE EXCEPTION 'raid batch too large' USING ERRCODE='22023';END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(p_seasons) LOOP
  IF jsonb_typeof(s) IS DISTINCT FROM 'object' OR s-ARRAY['clanTag','start','end','totalAttacks','members']<>'{}'::jsonb
    OR s->>'clanTag' IS DISTINCT FROM p_tag
    OR coalesce(s->>'start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
    OR coalesce(s->>'end','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
    OR jsonb_typeof(s->'totalAttacks') IS DISTINCT FROM 'number'
    OR coalesce(s->>'totalAttacks','') !~ '^[0-9]{1,5}$'
    OR jsonb_typeof(s->'members') IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'invalid raid season' USING ERRCODE='22023';END IF;
  start_time:=(s->>'start')::timestamptz;end_time:=(s->>'end')::timestamptz;
  total:=(s->>'totalAttacks')::bigint;
  IF start_time>=end_time OR end_time>clock_timestamp() OR total>20000
    OR to_char(start_time AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')<>s->>'start'
    OR to_char(end_time AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')<>s->>'end'
    OR jsonb_array_length(s->'members')>200
  THEN RAISE EXCEPTION 'invalid raid bounds' USING ERRCODE='22023';END IF;
  FOR m IN SELECT value FROM jsonb_array_elements(s->'members') LOOP
   IF jsonb_typeof(m) IS DISTINCT FROM 'object' OR m-ARRAY['tag','attacks','limit','baseLimit','bonusLimit','capitalGold']<>'{}'::jsonb
    OR coalesce(m->>'tag','') !~ '^#[0289PYLQGRJCUV]{3,15}$'
    OR EXISTS(SELECT 1 FROM unnest(ARRAY['attacks','limit','baseLimit','bonusLimit','capitalGold']) k
       WHERE jsonb_typeof(m->k) IS DISTINCT FROM 'number' OR coalesce(m->>k,'') !~ '^[0-9]{1,16}$')
   THEN RAISE EXCEPTION 'invalid raid member' USING ERRCODE='22023';END IF;
   IF (m->>'baseLimit')::bigint<1 OR (m->>'limit')::bigint>100
    OR (m->>'baseLimit')::bigint+(m->>'bonusLimit')::bigint<>(m->>'limit')::bigint
    OR (m->>'attacks')::bigint>(m->>'limit')::bigint OR (m->>'capitalGold')::bigint>9000000000000000
   THEN RAISE EXCEPTION 'invalid raid member limits' USING ERRCODE='22023';END IF;
  END LOOP;
  SELECT coalesce(jsonb_agg(value ORDER BY (value->>'tag') COLLATE "C"),'[]'::jsonb),
    count(*)::int,count(DISTINCT value->>'tag')::int,coalesce(sum((value->>'attacks')::bigint),0)
  INTO members,n,unique_n,summed FROM jsonb_array_elements(s->'members');
  IF n<>unique_n OR summed<>total THEN RAISE EXCEPTION 'unreconciled raid season' USING ERRCODE='22023';END IF;
  hash:=encode(sha256(convert_to(jsonb_build_object('end',s->>'end','totalAttacks',total,'members',members)::text,'UTF8')),'hex');
  INSERT INTO private.cwl_grind_raid_observations(clan_id,source_clash_tag,start_at,end_at,payload_hash,total_attacks,members)
  VALUES(p_clan,p_tag,start_time,end_time,hash,total,members) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS affected=ROW_COUNT;
  inserted:=inserted+affected;duplicated:=duplicated+1-affected;
 END LOOP;
 SELECT count(*)::int INTO conflicts FROM (
  SELECT start_at FROM private.cwl_grind_raid_observations WHERE clan_id=p_clan AND source_clash_tag=p_tag
  GROUP BY start_at HAVING count(*)>1
 ) c;
 RETURN jsonb_build_object('inserted',inserted,'duplicates',duplicated,'conflictingSeasons',conflicts);
END
$raid$;
REVOKE ALL ON FUNCTION public.cwl_record_grind_raid_evidence(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cwl_record_grind_raid_evidence(uuid,text,jsonb) TO service_role;

-- A private lower-bound projection, not yet reachable from the campaign RPC.
-- A season with two conflicting validated variants contributes nothing, even
-- if one variant would have fallen inside the requested dates.
CREATE FUNCTION private.cwl_grind_raid_window(p_clan uuid,p_tag text,p_start date,p_end date)
RETURNS TABLE(player_tag text,raid_attacks bigint,capital_gold bigint,completed_weekends bigint,observed_weekends bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $raid$
 WITH bounds AS (
  SELECT p_start::timestamp AT TIME ZONE 'Europe/Vienna' lo,
   (p_end+1)::timestamp AT TIME ZONE 'Europe/Vienna' hi
  WHERE p_end>=p_start
 ), unique_seasons AS (
  SELECT start_at FROM private.cwl_grind_raid_observations
  WHERE clan_id=p_clan AND source_clash_tag=p_tag GROUP BY start_at HAVING count(*)=1
 ), verified AS (
  SELECT o.members FROM private.cwl_grind_raid_observations o JOIN unique_seasons u USING(start_at) CROSS JOIN bounds b
  WHERE o.clan_id=p_clan AND o.source_clash_tag=p_tag AND o.start_at>=b.lo AND o.end_at<b.hi
  AND EXISTS(SELECT 1 FROM public.cwl_clans c WHERE c.id=p_clan AND c.clash_tag=p_tag)
  AND NOT EXISTS(SELECT 1 FROM private.cwl_grind_raid_observations x
    WHERE x.clan_id=o.clan_id AND x.source_clash_tag=o.source_clash_tag
      AND x.start_at<>o.start_at AND x.start_at<o.end_at AND x.end_at>o.start_at)
 )
 SELECT m->>'tag',sum((m->>'attacks')::bigint)::bigint,sum((m->>'capitalGold')::bigint)::bigint,
   count(*) FILTER(WHERE m->>'attacks'=m->>'limit'),count(*)
 FROM verified v CROSS JOIN LATERAL jsonb_array_elements(v.members) m GROUP BY m->>'tag'
$raid$;
REVOKE ALL ON FUNCTION private.cwl_grind_raid_window(uuid,text,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_raid_window(uuid,text,date,date) TO service_role;

-- Separate campaign-level completeness signal. Counts observed season starts,
-- never expected weekends: missing provider records are not a failure or a zero.
CREATE FUNCTION private.cwl_grind_raid_coverage(p_clan uuid,p_tag text,p_start date,p_end date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $raid$
 WITH bounds AS (
  SELECT p_start::timestamp AT TIME ZONE 'Europe/Vienna' lo,
    (p_end+1)::timestamp AT TIME ZONE 'Europe/Vienna' hi
  WHERE p_end>=p_start
 ), observations AS (
  SELECT o.* FROM private.cwl_grind_raid_observations o
  JOIN public.cwl_clans c ON c.id=o.clan_id AND c.clash_tag=o.source_clash_tag
  WHERE o.clan_id=p_clan AND o.source_clash_tag=p_tag
 ), classified AS (
  SELECT o.start_at,
   count(*)>1 OR bool_or(EXISTS(SELECT 1 FROM observations x WHERE x.start_at<>o.start_at
      AND x.start_at<o.end_at AND x.end_at>o.start_at)) AS conflicting,
   bool_or(o.start_at<b.lo OR o.end_at>=b.hi) AS partial,
   bool_or(o.start_at<b.hi AND o.end_at>b.lo) AS touches
  FROM observations o CROSS JOIN bounds b GROUP BY o.start_at
 )
 SELECT jsonb_build_object('coverage','lower_bound',
   'verifiedWeekends',count(*) FILTER(WHERE touches AND NOT conflicting AND NOT partial),
   'conflictingStarts',count(*) FILTER(WHERE touches AND conflicting),
   'boundaryStarts',count(*) FILTER(WHERE touches AND NOT conflicting AND partial),
   'expectedWeekends',null)
 FROM classified
$raid$;
REVOKE ALL ON FUNCTION private.cwl_grind_raid_coverage(uuid,text,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_raid_coverage(uuid,text,date,date) TO service_role;
