BEGIN;
-- Additive, service-role only. Do not change the existing collector schedule.
-- Independent, administrator-owned fast-roster toggle; deploy both writer paths before activation.
ALTER TABLE private.cwl_grind_battle_control ADD COLUMN fast_roster_enabled boolean NOT NULL DEFAULT false;
-- Dedupe campaign scopes, include baseline and closing sample. Oldest clan first.
CREATE FUNCTION public.cwl_grind_fast_roster_scopes()
RETURNS TABLE(clan_id uuid,source_clash_tag text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 WITH scopes AS (
 SELECT DISTINCT a.clan_id,a.clan_tag
 FROM public.cwl_activity_campaigns a JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE current_user='service_role' AND EXISTS(SELECT 1 FROM private.cwl_grind_battle_control b WHERE b.singleton AND b.enabled AND b.fast_roster_enabled) AND a.official IS NULL
 AND statement_timestamp()>=coalesce(a.start_at,a.start_date::timestamp AT TIME ZONE 'Europe/Vienna')-interval '30 minutes'
 AND statement_timestamp()<coalesce(a.end_at,(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna')+interval '30 minutes'
 ), freshness AS (
 SELECT s.*, (SELECT max(t.last_observed_at) FROM public.cwl_clan_member_tenure t WHERE t.clan_id=s.clan_id AND t.source_clash_tag=s.clan_tag) last_seen
 FROM scopes s
 )
 SELECT f.clan_id,f.clan_tag FROM freshness f WHERE f.last_seen IS NULL OR f.last_seen<=statement_timestamp()-interval '2 minutes' ORDER BY f.last_seen NULLS FIRST,f.clan_tag,f.clan_id LIMIT 100
$fn$;
REVOKE ALL ON FUNCTION public.cwl_grind_fast_roster_scopes() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cwl_grind_fast_roster_scopes() TO service_role;

-- Both collector lanes must use this wrapper before fast capture is enabled.
-- A slow war scan may finish after a newer roster read; reject its stale sample.
-- Existing roster writer owns membership/visit/donation calculations.
CREATE FUNCTION public.cwl_observe_clan_roster_evidence_at(p_clan uuid,p_clash_tag text,p_members jsonb,p_read_started timestamptz,p_fast boolean DEFAULT false)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE latest timestamptz;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 IF p_read_started IS NULL OR p_read_started>clock_timestamp()+interval '5 seconds' OR p_read_started<clock_timestamp()-interval '3 minutes' THEN RAISE EXCEPTION 'invalid roster sample time';END IF;
 IF p_clan IS NULL OR p_fast IS NULL OR NOT EXISTS(SELECT 1 FROM public.cwl_clans c WHERE c.id=p_clan AND c.clash_tag=p_clash_tag) THEN RAISE EXCEPTION 'invalid clan';END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_clan::text,0));
 IF p_fast AND NOT EXISTS(SELECT 1 FROM private.cwl_grind_battle_control b WHERE b.singleton AND b.enabled AND b.fast_roster_enabled) THEN RETURN 0;END IF;
 IF p_fast AND NOT EXISTS(SELECT 1 FROM public.cwl_activity_campaigns a WHERE a.clan_id=p_clan AND a.clan_tag=p_clash_tag AND a.official IS NULL AND clock_timestamp()>=coalesce(a.start_at,a.start_date::timestamp AT TIME ZONE 'Europe/Vienna')-interval '30 minutes' AND clock_timestamp()<coalesce(a.end_at,(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna')+interval '30 minutes') THEN RETURN 0;END IF;
 SELECT max(t.last_observed_at) INTO latest FROM public.cwl_clan_member_tenure t WHERE t.clan_id=p_clan AND t.source_clash_tag=p_clash_tag;
 IF latest IS NOT NULL AND (latest>=p_read_started OR (p_fast AND latest>p_read_started-interval '2 minutes')) THEN RETURN 0;END IF;
 RETURN public.cwl_observe_clan_roster_evidence(p_clan,p_clash_tag,p_members);
END
$fn$;
REVOKE ALL ON FUNCTION public.cwl_observe_clan_roster_evidence_at(uuid,text,jsonb,timestamptz,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cwl_observe_clan_roster_evidence_at(uuid,text,jsonb,timestamptz,boolean) TO service_role;

COMMIT;