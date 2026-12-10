-- EXPERIMENTAL, not applied. Exact-time evidence functions alongside the
-- existing inclusive calendar-day functions. No production rows changed.
-- Use [p_lo,p_hi); an incomplete observation interval never earns credit.
-- Legacy date-based functions and archived receipts stay unchanged.
ALTER TABLE public.cwl_activity_campaigns ADD COLUMN start_at timestamptz, ADD COLUMN end_at timestamptz;
ALTER TABLE public.cwl_activity_campaigns ADD CONSTRAINT cwl_activity_exact_period CHECK(
 (start_at IS NULL AND end_at IS NULL) OR
 (start_at IS NOT NULL AND end_at IS NOT NULL AND isfinite(start_at) AND isfinite(end_at)
  AND end_at>start_at AND end_at-start_at<=interval '366 days'
  AND start_date=(start_at AT TIME ZONE 'Europe/Vienna')::date
  AND end_date=(end_at AT TIME ZONE 'Europe/Vienna')::date));
-- Interpret a wall-clock minute in Vienna, rejecting non-existent and ambiguous DST times.
CREATE FUNCTION private.cwl_grind_vienna_minute(p_local timestamp without time zone)
RETURNS timestamptz LANGUAGE plpgsql STABLE SET search_path='' AS $time$
DECLARE t timestamptz;
BEGIN
 IF p_local IS NULL OR NOT isfinite(p_local) OR date_trunc('minute',p_local)<>p_local THEN RAISE EXCEPTION 'invalid_activity_time'; END IF;
 t:=p_local AT TIME ZONE 'Europe/Vienna';
 IF (t AT TIME ZONE 'Europe/Vienna')<>p_local OR ((t-interval '1 hour') AT TIME ZONE 'Europe/Vienna')=p_local OR ((t+interval '1 hour') AT TIME ZONE 'Europe/Vienna')=p_local
 THEN RAISE EXCEPTION 'ambiguous_activity_time'; END IF;
 RETURN t;
END $time$;
REVOKE ALL ON FUNCTION private.cwl_grind_vienna_minute(timestamp) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.cwl_grind_donation_window_timed(p_clan uuid, p_tag text, p_lo timestamp with time zone, p_hi timestamp with time zone)
 RETURNS TABLE(player_tag text, amount bigint, ambiguous bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 WITH bounds AS (
  SELECT p_lo lo,
         p_hi hi
  WHERE p_hi>p_lo
 ), candidates AS (
  SELECT d.player_tag,d.positive_delta,d.observed_at,
    coalesce(d.interval_start,d.observed_at-interval '3 hours') lower_start,b.lo,b.hi
  FROM public.cwl_clan_donation_observations d CROSS JOIN bounds b
  WHERE d.clan_id=p_clan AND d.source_clash_tag=p_tag
    AND d.observed_at>b.lo AND d.observed_at<b.hi+interval '3 hours'
 )
 SELECT c.player_tag,
   coalesce(sum(c.positive_delta) FILTER(WHERE c.lower_start>=c.lo AND c.observed_at<c.hi),0)::bigint,
   count(*) FILTER(WHERE c.lower_start<c.hi AND (c.lower_start<c.lo OR c.observed_at>=c.hi))::bigint
 FROM candidates c WHERE c.lower_start<c.hi
 GROUP BY c.player_tag
$function$;
REVOKE ALL ON FUNCTION private.cwl_grind_donation_window_timed(uuid,text,timestamp with time zone,timestamp with time zone) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.cwl_activity_evidence_timed(p_clan uuid, p_tag text, p_lo timestamp with time zone, p_hi timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with bounds as (
 select p_lo as lo,
 p_hi as hi
), wars as (
 select w.war_key,w.war_type from public.cwl_stat_wars w,bounds b
 where w.clan_id=p_clan and w.source_clash_tag=p_tag and w.source='api' and w.finalized
 and w.war_type in ('normal','cwl') and w.started_at>=b.lo and w.started_at<b.hi
 and jsonb_typeof(w.roster_tags)='array'
), attacks as (
 select a.attacker_tag as tag,w.war_type,count(*)::int as attacks,
 sum(a.stars)::int as stars,count(*) filter(where a.stars=3)::int as triples
 from wars w join public.cwl_stat_attacks a on a.clan_id=p_clan and a.war_key=w.war_key
 join public.cwl_stat_wars sw on sw.clan_id=a.clan_id and sw.war_key=a.war_key
 where a.attacker_tag ~ '^#[0289PYLQGRJCUV]{3,15}$' and a.stars between 0 and 3
 and sw.roster_tags ? a.attacker_tag
 group by a.attacker_tag,w.war_type
), donations as (
 select d.player_tag as tag,d.amount,d.ambiguous
 from private.cwl_grind_donation_window_timed(p_clan,p_tag,p_lo,p_hi) d
), roster as (
 select t.player_tag as tag from public.cwl_clan_member_tenure t,bounds b
 where t.clan_id=p_clan and t.source_clash_tag=p_tag
 and ((t.first_observed_at<b.hi and t.last_present_at>=b.lo)
   or (p_hi<=p_lo and t.is_present))
 union select tag from attacks union select tag from donations where amount>0
), names as (
 select distinct on (m->>'playerTag') m->>'playerTag' as tag,left(m->>'name',80) as name
 from public.cwl_cloud_profiles p
 cross join lateral jsonb_array_elements(coalesce(p.profile_json->'members','[]'::jsonb)) m
 where p.clan_id=p_clan and m->>'playerTag' is not null
 order by m->>'playerTag',m->>'name'
), rows as (
 select r.tag,coalesce(n.name,r.tag) as name,
 jsonb_build_object('donations',jsonb_build_object('value',coalesce(d.amount,0),'coverage','lower_bound','ambiguousIntervals',coalesce(d.ambiguous,0)),
 'cwStars',jsonb_build_object('value',coalesce(c.stars,0),'coverage','lower_bound'),
 'cwAttacks',jsonb_build_object('value',coalesce(c.attacks,0),'coverage','lower_bound'),
 'cwTriples',jsonb_build_object('value',coalesce(c.triples,0),'coverage','lower_bound'),
 'cwlStars',jsonb_build_object('value',coalesce(l.stars,0),'coverage','lower_bound'),
 'cwlAttacks',jsonb_build_object('value',coalesce(l.attacks,0),'coverage','lower_bound'),
 'cwlTriples',jsonb_build_object('value',coalesce(l.triples,0),'coverage','lower_bound')) as evidence,
 m.discord
 from roster r left join names n using(tag)
 left join donations d using(tag)
 left join attacks c on c.tag=r.tag and c.war_type='normal'
 left join attacks l on l.tag=r.tag and l.war_type='cwl'
 left join public.cwl_activity_member_marks m on m.clan_id=p_clan and m.clan_tag=p_tag and m.player_tag=r.tag
 where r.tag ~ '^#[0289PYLQGRJCUV]{3,15}$'
)
select coalesce(jsonb_agg(to_jsonb(rows) order by tag),'[]'::jsonb) from rows
$function$;
REVOKE ALL ON FUNCTION private.cwl_activity_evidence_timed(uuid,text,timestamp with time zone,timestamp with time zone) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.cwl_grind_raid_window_timed(p_clan uuid, p_tag text, p_lo timestamp with time zone, p_hi timestamp with time zone)
 RETURNS TABLE(player_tag text, raid_attacks bigint, capital_gold bigint, completed_weekends bigint, observed_weekends bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 WITH bounds AS (
  SELECT p_lo lo,
   p_hi hi
  WHERE p_hi>p_lo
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
$function$;
REVOKE ALL ON FUNCTION private.cwl_grind_raid_window_timed(uuid,text,timestamp with time zone,timestamp with time zone) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.cwl_grind_raid_coverage_timed(p_clan uuid, p_tag text, p_lo timestamp with time zone, p_hi timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 WITH bounds AS (
  SELECT p_lo lo,
    p_hi hi
  WHERE p_hi>p_lo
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
$function$;
REVOKE ALL ON FUNCTION private.cwl_grind_raid_coverage_timed(uuid,text,timestamp with time zone,timestamp with time zone) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.cwl_activity_raid_context_timed(p_clan uuid, p_tag text, p_lo timestamp with time zone, p_hi timestamp with time zone, p_players jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 WITH base AS (SELECT value AS p FROM jsonb_array_elements(p_players)),
 raid AS (SELECT * FROM private.cwl_grind_raid_window_timed(p_clan,p_tag,p_lo,p_hi)),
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
  'coverage',private.cwl_grind_raid_coverage_timed(p_clan,p_tag,p_lo,p_hi))
$function$;
REVOKE ALL ON FUNCTION private.cwl_activity_raid_context_timed(uuid,text,timestamp with time zone,timestamp with time zone,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.cwl_grind_battle_progress_timed(p_clan uuid, p_tag text, p_player text, p_lo timestamp with time zone, p_hi timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 WITH bounds AS (
  SELECT p_lo lo,
   p_hi hi
  WHERE p_hi>p_lo
 ), reviewed AS (
  SELECT r.* FROM bounds b CROSS JOIN LATERAL
   private.cwl_grind_battle_membership_review(p_clan,p_tag,p_player,b.lo,b.hi) r
 ), eligible AS (
  SELECT mode,count(*)::bigint attacks,sum(stars)::bigint stars,
   count(*) FILTER(WHERE stars=3)::bigint triples
  FROM reviewed WHERE scope_status='bracketed_present'
   AND (mode<>'HOME_VILLAGE' OR stars>=1) GROUP BY mode
 ), metrics AS (
  SELECT (CASE mode WHEN 'RANKED' THEN 'ranked' WHEN 'HOME_VILLAGE' THEN 'home' ELSE 'legend' END)||m.name metric,
   m.value FROM eligible CROSS JOIN LATERAL
   (VALUES ('Attacks',attacks),('Stars',stars),('Triples',triples)) m(name,value)
   WHERE mode<>'LEGEND' OR m.name<>'Triples'
 ), coverage AS (
  SELECT count(*) FILTER(WHERE scope_status='bracketed_absent') absent,
   count(*) FILTER(WHERE scope_status IN ('transition','gap','unobserved')) pending,
   count(*) FILTER(WHERE scope_status IN ('conflict','battle_conflict')) conflicts,
   count(*) FILTER(WHERE scope_status='bracketed_present' AND mode='HOME_VILLAGE' AND stars=0) home_losses
  FROM reviewed
 )
 SELECT jsonb_build_object('evidence',coalesce((SELECT jsonb_object_agg(metric,
  jsonb_build_object('value',value,'coverage','lower_bound')) FROM metrics),'{}'::jsonb),
  'membershipPolicy','observed_brackets_v1','coverage','unknown','excludedAbsent',absent,
  'pendingScope',pending,'conflicts',conflicts,'excludedHomeLosses',home_losses)
 FROM coverage
$function$;
REVOKE ALL ON FUNCTION private.cwl_grind_battle_progress_timed(uuid,text,text,timestamp with time zone,timestamp with time zone) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.cwl_grind_games_progress_timed(p_clan uuid, p_tag text, p_player text, p_lo timestamp with time zone, p_hi timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 WITH rows AS (
  SELECT d.positive_delta FROM private.cwl_grind_games_deltas d
  JOIN public.cwl_clans c ON c.id=d.clan_id AND c.clash_tag=d.source_clash_tag
  WHERE d.clan_id=p_clan AND d.source_clash_tag=p_tag AND d.player_tag=p_player AND p_hi>p_lo
  AND d.interval_start>=p_lo
  AND d.observed_at<p_hi
 )
 SELECT jsonb_build_object('evidence',CASE WHEN count(*)>0 THEN jsonb_build_object('clanGamesPoints',jsonb_build_object('value',sum(positive_delta),'coverage','lower_bound')) ELSE '{}'::jsonb END,
 'membershipPolicy','observed_profile_same_visit_v1','coverage','unknown')
 FROM rows
$function$;
REVOKE ALL ON FUNCTION private.cwl_grind_games_progress_timed(uuid,text,text,timestamp with time zone,timestamp with time zone) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.cwl_activity_new_sources_context_timed(p_clan uuid, p_tag text, p_lo timestamp with time zone, p_hi timestamp with time zone, p_players jsonb, p_battle boolean, p_games boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 WITH base AS (SELECT value AS p FROM jsonb_array_elements(p_players)),
 bounds AS (SELECT p_lo lo,p_hi hi),
 relevant AS (
  SELECT p->>'tag' tag FROM base
  UNION SELECT x.player_tag FROM private.cwl_grind_battle_observations x,bounds b
  WHERE p_battle AND x.clan_id=p_clan AND x.source_clash_tag=p_tag AND x.battle_at>=b.lo AND x.battle_at<b.hi
  UNION SELECT x.player_tag FROM private.cwl_grind_games_deltas x,bounds b
  WHERE p_games AND x.clan_id=p_clan AND x.source_clash_tag=p_tag AND x.interval_start>=b.lo AND x.observed_at<b.hi
 ), names AS (
  SELECT DISTINCT ON (m->>'playerTag') m->>'playerTag' tag,left(m->>'name',80) name
  FROM public.cwl_cloud_profiles p
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p.profile_json->'members')='array'
    THEN p.profile_json->'members' ELSE '[]'::jsonb END) m
  WHERE p.clan_id=p_clan AND m->>'playerTag' IS NOT NULL ORDER BY m->>'playerTag',m->>'name'
 ), enriched AS (
  SELECT t.tag,coalesce(b.p,jsonb_build_object('tag',t.tag,'name',coalesce(n.name,t.tag),'discord',m.discord))
   ||jsonb_build_object('evidence',coalesce(b.p->'evidence','{}'::jsonb)
    ||CASE WHEN p_battle THEN coalesce(bt.e->'evidence','{}'::jsonb) ELSE '{}'::jsonb END
    ||CASE WHEN p_games THEN coalesce(g.e->'evidence','{}'::jsonb) ELSE '{}'::jsonb END) AS row
  FROM relevant t LEFT JOIN base b ON b.p->>'tag'=t.tag LEFT JOIN names n ON n.tag=t.tag
  LEFT JOIN public.cwl_activity_member_marks m ON m.clan_id=p_clan AND m.clan_tag=p_tag AND m.player_tag=t.tag
  LEFT JOIN LATERAL (SELECT private.cwl_grind_battle_progress_timed(p_clan,p_tag,t.tag,p_lo,p_hi) e WHERE p_battle) bt ON true
  LEFT JOIN LATERAL (SELECT private.cwl_grind_games_progress_timed(p_clan,p_tag,t.tag,p_lo,p_hi) e WHERE p_games) g ON true
 )
 SELECT coalesce(jsonb_agg(row ORDER BY tag),'[]'::jsonb) FROM enriched
$function$;
REVOKE ALL ON FUNCTION private.cwl_activity_new_sources_context_timed(uuid,text,timestamp with time zone,timestamp with time zone,jsonb,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role;
