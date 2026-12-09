-- EXPERIMENTAL: server-authorized raid capture scopes. Not wired to collector.
-- The rule must be explicitly present in an open campaign. The seven-day
-- post-end retry period is a proposed operational budget, not a contest rule.
CREATE FUNCTION public.cwl_grind_raid_capture_scopes()
RETURNS TABLE(clan_id uuid,source_clash_tag text,start_date date,end_date date)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $scope$
 SELECT DISTINCT a.clan_id,a.clan_tag,a.start_date,a.end_date
 FROM public.cwl_activity_campaigns a
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE current_user='service_role' AND a.official IS NULL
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
