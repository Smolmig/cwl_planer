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
