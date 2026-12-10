BEGIN;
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

-- Operational switch: only a database administrator can enable capture.
-- A trusted collector can attest its own recent execution, not enable itself.
CREATE TABLE private.cwl_grind_raid_control (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 last_seen timestamptz
);
INSERT INTO private.cwl_grind_raid_control(singleton) VALUES(true);
ALTER TABLE private.cwl_grind_raid_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_raid_control FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,UPDATE(last_seen) ON private.cwl_grind_raid_control TO service_role;
CREATE FUNCTION public.cwl_grind_raid_collector_status()
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $control$
DECLARE active boolean;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 UPDATE private.cwl_grind_raid_control SET last_seen=clock_timestamp()
 WHERE singleton AND enabled RETURNING enabled INTO active;
 RETURN jsonb_build_object('enabled',coalesce(active,false));
END
$control$;
REVOKE ALL ON FUNCTION public.cwl_grind_raid_collector_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cwl_grind_raid_collector_status() TO service_role;
CREATE FUNCTION private.cwl_grind_raid_ready()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $control$
 SELECT coalesce((SELECT enabled AND last_seen >= statement_timestamp()-interval '2 hours'
 AND last_seen <= statement_timestamp() FROM private.cwl_grind_raid_control WHERE singleton),false)
$control$;
REVOKE ALL ON FUNCTION private.cwl_grind_raid_ready() FROM PUBLIC,anon,authenticated;

-- EXPERIMENTAL: server-authorized raid capture scopes. Not wired to collector.
-- The rule must be explicitly present in an open campaign. The seven-day
-- post-end retry period is a proposed operational budget, not a contest rule.
CREATE FUNCTION public.cwl_grind_raid_capture_scopes()
RETURNS TABLE(clan_id uuid,source_clash_tag text,start_date date,end_date date)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $scope$
 SELECT DISTINCT a.clan_id,a.clan_tag,a.start_date,a.end_date
 FROM public.cwl_activity_campaigns a
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE current_user='service_role' AND EXISTS(SELECT 1 FROM private.cwl_grind_raid_control WHERE singleton AND enabled) AND a.official IS NULL
  AND a.start_date<=(statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date
  AND a.end_date>=(statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date-7
  AND EXISTS(SELECT 1 FROM jsonb_array_elements(a.rules) r
    WHERE r->>'metric' IN ('raidAttacks','raidCompletedWeekends','capitalGold'))
 ORDER BY a.clan_id,a.clan_tag,a.start_date,a.end_date
$scope$;
REVOKE ALL ON FUNCTION public.cwl_grind_raid_capture_scopes() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cwl_grind_raid_capture_scopes() TO service_role;

-- Guarded production candidate entry point: only currently relevant campaign
-- intervals may be retained. Raw writer remains server-only for isolated
-- recovery/testing; the automatic runner must use this wrapper exclusively.
CREATE FUNCTION public.cwl_record_grind_raid_campaign_evidence(p_clan uuid,p_tag text,p_seasons jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $scope$
DECLARE a record; windows tstzrange[]:=ARRAY[]::tstzrange[]; s jsonb;
 accepted jsonb:='[]'::jsonb; lo timestamptz; hi timestamptz;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM private.cwl_grind_raid_control WHERE singleton AND enabled;
 IF NOT FOUND THEN RETURN jsonb_build_object('inserted',0,'duplicates',0,'skipped','no_open_raid_scope');END IF;
 IF jsonb_typeof(p_seasons) IS DISTINCT FROM 'array' OR octet_length(p_seasons::text)>524288
 THEN RAISE EXCEPTION 'invalid raid batch' USING ERRCODE='22023';END IF;
 IF jsonb_array_length(p_seasons)>10 THEN RAISE EXCEPTION 'raid batch too large' USING ERRCODE='22023';END IF;
 -- Lock clan first, then qualifying campaign rows to serialize against
 -- linkage, rule changes and official drawing. A stale selection cannot write.
 PERFORM 1 FROM public.cwl_clans c WHERE c.id=p_clan AND c.clash_tag=p_tag FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'raid clan identity mismatch' USING ERRCODE='22023';END IF;
 FOR a IN SELECT c.start_date,c.end_date FROM public.cwl_activity_campaigns c
  WHERE c.clan_id=p_clan AND c.clan_tag=p_tag AND c.official IS NULL
    AND c.start_date<=(statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date
    AND c.end_date>=(statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date-7
    AND EXISTS(SELECT 1 FROM jsonb_array_elements(c.rules) r
      WHERE r->>'metric' IN ('raidAttacks','raidCompletedWeekends','capitalGold'))
  ORDER BY c.id FOR SHARE
 LOOP
  windows:=array_append(windows,tstzrange(a.start_date::timestamp AT TIME ZONE 'Europe/Vienna',
    (a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna','[)'));
 END LOOP;
 IF cardinality(windows)=0 THEN RETURN jsonb_build_object('inserted',0,'duplicates',0,'skipped','no_open_raid_scope');END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(p_seasons) LOOP
  IF s->>'clanTag' IS DISTINCT FROM p_tag
    OR coalesce(s->>'start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
    OR coalesce(s->>'end','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
  THEN RAISE EXCEPTION 'invalid raid scope item' USING ERRCODE='22023';END IF;
  lo:=(s->>'start')::timestamptz;hi:=(s->>'end')::timestamptz;
  IF lo>=hi OR hi>clock_timestamp() THEN RAISE EXCEPTION 'invalid raid bounds' USING ERRCODE='22023';END IF;
  -- Keep touching boundary variants as conflict evidence, but the window
  -- projection grants credit only for a whole unambiguous weekend.
  IF EXISTS(SELECT 1 FROM unnest(windows) w WHERE w && tstzrange(lo,hi,'[)'))
  THEN accepted:=accepted||jsonb_build_array(s);END IF;
 END LOOP;
 RETURN public.cwl_record_grind_raid_evidence(p_clan,p_tag,accepted);
END
$scope$;
REVOKE ALL ON FUNCTION public.cwl_record_grind_raid_campaign_evidence(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cwl_record_grind_raid_campaign_evidence(uuid,text,jsonb) TO service_role;

-- EXPERIMENTAL: no production release. Only explicitly opted-in Raid campaigns
-- receive new fields; existing donation/CW/CWL witness and pool remain identical.
CREATE FUNCTION private.cwl_activity_raid_context(p_clan uuid,p_tag text,p_start date,p_end date,p_players jsonb)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $raid$
 WITH base AS (SELECT value AS p FROM jsonb_array_elements(p_players)),
 raid AS (SELECT * FROM private.cwl_grind_raid_window(p_clan,p_tag,p_start,p_end)),
 relevant AS (SELECT p->>'tag' AS tag FROM base UNION SELECT player_tag FROM raid),
 names AS (
  SELECT DISTINCT ON (m->>'playerTag') m->>'playerTag' AS tag,left(m->>'name',80) AS name
  FROM public.cwl_cloud_profiles p
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p.profile_json->'members')='array'
    THEN p.profile_json->'members' ELSE '[]'::jsonb END) m
  WHERE p.clan_id=p_clan AND m->>'playerTag' IS NOT NULL
  ORDER BY m->>'playerTag',m->>'name'
 ), enriched AS (
  SELECT t.tag,coalesce(b.p,jsonb_build_object('tag',t.tag,'name',coalesce(n.name,t.tag),'discord',m.discord))
   ||jsonb_build_object('evidence',coalesce(b.p->'evidence','{}'::jsonb)||jsonb_build_object(
    'raidAttacks',jsonb_build_object('value',r.raid_attacks,'coverage',CASE WHEN r.player_tag IS NULL THEN 'unknown' ELSE 'lower_bound' END),
    'capitalGold',jsonb_build_object('value',r.capital_gold,'coverage',CASE WHEN r.player_tag IS NULL THEN 'unknown' ELSE 'lower_bound' END),
    'raidCompletedWeekends',jsonb_build_object('value',r.completed_weekends,'coverage',CASE WHEN r.player_tag IS NULL THEN 'unknown' ELSE 'lower_bound' END)),
    'raidObservedWeekends',r.observed_weekends) AS p
  FROM relevant t LEFT JOIN base b ON b.p->>'tag'=t.tag LEFT JOIN raid r ON r.player_tag=t.tag
  LEFT JOIN names n ON n.tag=t.tag
  LEFT JOIN public.cwl_activity_member_marks m ON m.clan_id=p_clan AND m.clan_tag=p_tag AND m.player_tag=t.tag
 )
 SELECT jsonb_build_object('players',coalesce((SELECT jsonb_agg(p ORDER BY tag) FROM enriched),'[]'::jsonb),
  'coverage',private.cwl_grind_raid_coverage(p_clan,p_tag,p_start,p_end))
$raid$;
REVOKE ALL ON FUNCTION private.cwl_activity_raid_context(uuid,text,date,date,jsonb) FROM PUBLIC,anon,authenticated;

DO $patch$
DECLARE f regprocedure:='private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean)'::regprocedure;
 d text:=pg_get_functiondef(f);a text;b text;
BEGIN
 a:=$old$ if p_action='list' then$old$;
 b:=$new$ if p_action='capabilities' then
 return jsonb_build_object('raidAvailable',private.cwl_grind_raid_ready());
 end if;
 if p_action='list' then$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity capabilities anchor changed';END IF;
 d:=replace(d,a,b);
 a:=$old$  for k,v in select key,value from jsonb_each(p_decisions) loop$old$;
 b:=$new$  if (p_action='create' or p_rules is distinct from c.rules) and exists(select 1 from jsonb_array_elements(p_rules) r
   where r->>'metric' in ('raidAttacks','raidCompletedWeekends','capitalGold')) and not private.cwl_grind_raid_ready()
  then raise exception 'raid_capture_not_ready';end if;
  for k,v in select key,value from jsonb_each(p_decisions) loop$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity raid availability anchor changed';END IF;
 d:=replace(d,a,b);
 a:='unknown_count int:=0; witness text;';
 b:='raid_context jsonb; unknown_count int:=0; witness text;';
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity declaration changed';END IF;
 d:=replace(d,a,b);
 a:=$old$elsif k in ('donations','cwStars','cwAttacks','cwTriples','cwlStars','cwlAttacks','cwlTriples') then$old$;
 b:=$new$elsif k in ('donations','cwStars','cwAttacks','cwTriples','cwlStars','cwlAttacks','cwlTriples','raidAttacks','capitalGold','raidCompletedWeekends') then$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity rule validator changed';END IF;
 d:=replace(d,a,b);
 a:=$old$players:=private.cwl_activity_evidence(p_clan,own,c.start_date,least(c.end_date,today));$old$;
 b:=$new$players:=private.cwl_activity_evidence(p_clan,own,c.start_date,least(c.end_date,today));
 if exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric' in ('raidAttacks','capitalGold','raidCompletedWeekends')) then
  raid_context:=private.cwl_activity_raid_context(p_clan,own,c.start_date,least(c.end_date,today),players);
  players:=raid_context->'players';
 end if;$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity evidence dispatch changed';END IF;
 d:=replace(d,a,b);
 a:=$old$jsonb_build_object('id',c.id,'revision',c.revision,'rules',c.rules,'rows',rows,'pool',pool)::text$old$;
 b:=$new$(jsonb_build_object('id',c.id,'revision',c.revision,'rules',c.rules,'rows',rows,'pool',pool)
 ||case when raid_context is null then '{}'::jsonb else jsonb_build_object('raidCoverage',raid_context->'coverage') end)::text$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity witness changed';END IF;
 d:=replace(d,a,b);
 a:=$old$'pool',pool,'ticket',rnd%total,'rows',rows,'rules',c.rules,'decisions',c.decisions,'start',c.start_date,'end',c.end_date),$old$;
 b:=$new$'pool',pool,'ticket',rnd%total,'rows',rows,'rules',c.rules,'decisions',c.decisions,'start',c.start_date,'end',c.end_date)
 ||case when raid_context is null then '{}'::jsonb else jsonb_build_object('raidCoverage',raid_context->'coverage') end,$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity official snapshot changed';END IF;
 d:=replace(d,a,b);
 a:=$old$'ready',today>c.end_date and total>0 and unknown_count=0,'coverage','lower_bound');$old$;
 b:=$new$'ready',today>c.end_date and total>0 and unknown_count=0,'coverage','lower_bound')
 ||case when raid_context is null then '{}'::jsonb else jsonb_build_object('raidCoverage',raid_context->'coverage') end;$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity response changed';END IF;
 EXECUTE replace(d,a,b);
 IF has_function_privilege('anon',f,'execute') THEN RAISE EXCEPTION 'unexpected activity ACL';END IF;
END
$patch$;

COMMIT;
