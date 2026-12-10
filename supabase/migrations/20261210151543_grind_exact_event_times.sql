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

-- EXPERIMENTAL, not applied. Requires grind-exact-time-evidence.sql.
-- Existing RPC and internal trusted refresh signatures retained. New time input
-- is accepted only from authenticated owner RPC; no caller-supplied actor.
CREATE OR REPLACE FUNCTION private.cwl_activity_manage_internal_timed(p_actor uuid, p_clan uuid, p_action text, p_id uuid DEFAULT NULL::uuid, p_revision bigint DEFAULT NULL::bigint, p_title text DEFAULT NULL::text, p_start date DEFAULT NULL::date, p_end date DEFAULT NULL::date, p_rules jsonb DEFAULT NULL::jsonb, p_decisions jsonb DEFAULT NULL::jsonb, p_witness text DEFAULT NULL::text, p_player text DEFAULT NULL::text, p_discord boolean DEFAULT NULL::boolean, p_start_at timestamptz DEFAULT NULL, p_end_at timestamptz DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 actor uuid:=p_actor; own text; c public.cwl_activity_campaigns%rowtype;
 today date:=(now() at time zone 'Europe/Vienna')::date;
 started boolean; ended boolean; draw_allowed boolean; timing jsonb:='{}'::jsonb;
 rule jsonb; k text; v jsonb; players jsonb; player jsonb; decision jsonb; checks jsonb;
 rows jsonb:='[]'::jsonb; pool jsonb:='[]'::jsonb; state text; met boolean; metric_value bigint;
 raid_context jsonb; flexible jsonb; goals jsonb; qualification jsonb; qualified_count int; pending_bonus int:=0; unknown_count int:=0; witness text; total int; rnd bigint; lim bigint; bytes bytea; winner jsonb; one_per_person boolean; group_key text; group_organizer boolean;
begin
 select clash_tag into own from public.cwl_clans where id=p_clan and owner_user_id=actor for share;
 if actor is null or not found or coalesce(own,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' then
 raise exception 'activity_owner_only' using errcode='42501';end if;
 if p_action='capabilities' then
 return jsonb_build_object('raidAvailable',private.cwl_grind_raid_ready(),
 'battleAvailable',private.cwl_grind_source_ready('rankedAttacks'),'gamesAvailable',private.cwl_grind_source_ready('clanGamesPoints'),'timedAvailable',true);
 end if;
 if p_action='list' then
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'start',start_date,'end',end_date,'revision',revision,'drawn',official is not null)||CASE WHEN start_at IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('startAt',start_at,'endAt',end_at) END order by start_date desc,created_at desc),'[]'::jsonb)
 from public.cwl_activity_campaigns where clan_id=p_clan and clan_tag=own);
 end if;
 if p_action='discord' then
  if coalesce(p_player,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' or not exists(select 1 from public.cwl_clan_member_tenure
   where clan_id=p_clan and source_clash_tag=own and player_tag=p_player) then raise exception 'invalid_player';end if;
  if p_discord is null then delete from public.cwl_activity_member_marks where clan_id=p_clan and clan_tag=own and player_tag=p_player;
  else insert into public.cwl_activity_member_marks(clan_id,clan_tag,player_tag,discord) values(p_clan,own,p_player,p_discord)
   on conflict(clan_id,clan_tag,player_tag) do update set discord=excluded.discord,updated_at=now();end if;
  return jsonb_build_object('ok',true);
 end if;
 if p_action not in ('create','read','save','draw') or p_action is null then raise exception 'invalid_activity_action';end if;
 if p_action='create' then
  if p_id is null or p_start is null or p_end is null or p_start<today or p_end<p_start or p_end-p_start>=366
  or length(trim(coalesce(p_title,''))) not between 1 and 80 then raise exception 'invalid_activity_period';end if;
 else
  select * into c from public.cwl_activity_campaigns where id=p_id and clan_id=p_clan and clan_tag=own for update;
  if not found then raise exception 'activity_not_found' using errcode='42501';end if;
  if c.official is not null then
   if p_action='save' then raise exception 'activity_already_drawn';end if;
   return jsonb_build_object('id',c.id,'title',c.title,'start',c.start_date,'end',c.end_date,'revision',c.revision,'rules',c.rules,'decisions',c.decisions,'official',c.official)||CASE WHEN c.start_at IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('startAt',c.start_at,'endAt',c.end_at,'started',true,'ended',true) END;
  end if;
  if p_action in ('save','draw') and p_revision is distinct from c.revision then raise exception 'activity_revision_conflict' using errcode='40001';end if;
 end if;
 if p_action in ('create','save') then
  IF (p_start_at IS NULL)<>(p_end_at IS NULL) THEN RAISE EXCEPTION 'invalid_activity_time';END IF;
  IF p_action='save' THEN
   IF c.start_at IS NULL AND p_start_at IS NOT NULL THEN RAISE EXCEPTION 'legacy_activity_period'; END IF;
   IF c.start_at IS NOT NULL AND p_start_at IS NULL THEN p_start_at:=c.start_at;p_end_at:=c.end_at;END IF;
  END IF;
  IF p_start_at IS NOT NULL THEN
   IF NOT isfinite(p_start_at) OR NOT isfinite(p_end_at) OR p_end_at<=p_start_at OR p_end_at-p_start_at>interval '366 days'
     OR (p_start_at AT TIME ZONE 'Europe/Vienna')::date IS DISTINCT FROM p_start
     OR (p_end_at AT TIME ZONE 'Europe/Vienna')::date IS DISTINCT FROM p_end
     OR ((p_action='create' OR (now()<c.start_at AND p_start_at IS DISTINCT FROM c.start_at)) AND p_start_at<date_trunc('minute',now()))
   THEN RAISE EXCEPTION 'invalid_activity_time';END IF;
   IF (p_action='create' OR p_rules IS DISTINCT FROM c.rules) AND EXISTS(SELECT 1 FROM jsonb_array_elements(p_rules) r WHERE r->>'metric' IN ('discord','voted'))
   THEN RAISE EXCEPTION 'legacy_manual_goal';END IF;
  END IF;
  if jsonb_typeof(p_rules) is distinct from 'array' or jsonb_array_length(p_rules) not between 1 and 11 or
   (jsonb_array_length(p_rules)>10 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_rules) r WHERE r->>'metric'='qualificationPolicy')) or
   not exists(select 1 from jsonb_array_elements(p_rules) r where r->>'metric'<>'onePerPerson') or
   (select count(distinct value->>'metric') from jsonb_array_elements(p_rules))<>jsonb_array_length(p_rules) or
   jsonb_typeof(p_decisions) is distinct from 'object' or octet_length(p_decisions::text)>131072 then raise exception 'invalid_activity_rules';end if;
  -- New or edited Grind conditions may not include CWL metrics. Old
  -- campaigns may still be read, drawn, or have decisions saved unchanged.
  if (p_action='create' or p_rules is distinct from c.rules) and exists(
   select 1 from jsonb_array_elements(p_rules) r where left(r->>'metric',3)='cwl'
  ) then raise exception 'cwl_separate_raffle';end if;
  if (p_action='create' or p_rules is distinct from c.rules) and exists(
   select 1 from jsonb_array_elements(p_rules) r where r->>'metric' in ('raidAttacks','capitalGold')
  ) then raise exception 'legacy_raid_goal';end if;
  select value->'minimum' into flexible from jsonb_array_elements(p_rules) where value->>'metric'='qualificationPolicy';
  if exists(select 1 from jsonb_array_elements(p_rules) where value->>'metric'='qualificationPolicy') then
   if jsonb_typeof(flexible) is distinct from 'object' then raise exception 'invalid_grind_policy';end if;
   select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) into goals from jsonb_array_elements(p_rules) with ordinality t(value,ord)
    where value->>'metric' not in ('qualificationPolicy','onePerPerson');
   perform private.cwl_grind_flexible_qualification(goals,'{}','{}',flexible);
  end if;
  for rule in select value from jsonb_array_elements(p_rules) loop
   k:=rule->>'metric';
   if k='qualificationPolicy' then
    if rule-ARRAY['metric','minimum']<>'{}'::jsonb then raise exception 'invalid_grind_policy';end if;
   elsif k in ('discord','voted','onePerPerson') then
    if rule->'minimum' is distinct from 'true'::jsonb then raise exception 'invalid_activity_rule';end if;
   elsif k in ('rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples','clanGamesPoints') then
    if (p_action='create' or p_rules is distinct from c.rules) and not private.cwl_grind_source_ready(k) then raise exception 'activity_metric_not_available';end if;
    if jsonb_typeof(rule->'minimum') is distinct from 'number' or coalesce(rule->>'minimum','') !~ '^[0-9]{1,8}$' then raise exception 'invalid_activity_rule';end if;
   elsif k in ('donations','cwStars','cwAttacks','cwTriples','cwlStars','cwlAttacks','cwlTriples','raidAttacks','capitalGold','raidCompletedWeekends') then
    if jsonb_typeof(rule->'minimum') is distinct from 'number' or coalesce(rule->>'minimum','') !~ '^[0-9]{1,8}$' then raise exception 'invalid_activity_rule';end if;
   else raise exception 'activity_metric_not_available';end if;
  end loop;
  if (p_action='create' or p_rules is distinct from c.rules) and exists(select 1 from jsonb_array_elements(p_rules) r
   where r->>'metric' in ('raidAttacks','raidCompletedWeekends','capitalGold')) and not private.cwl_grind_raid_ready()
  then raise exception 'raid_capture_not_ready';end if;
  for k,v in select key,value from jsonb_each(p_decisions) loop
   if k !~ '^#[0289PYLQGRJCUV]{3,15}$' or jsonb_typeof(v) is distinct from 'object' or
    exists(select 1 from jsonb_each(v) e where e.key not in ('voted','excluded','organizer','resolution','note','bonusConfirmedOnly')) or
    (v ? 'bonusConfirmedOnly' and (flexible is null or v->'bonusConfirmedOnly' is distinct from 'true'::jsonb or length(trim(coalesce(v->>'note','')))<3)) or
    exists(select 1 from jsonb_each(v) e where e.key in ('voted','excluded','organizer') and jsonb_typeof(e.value)<>'boolean') or
    (v ? 'resolution' and coalesce(v->>'resolution','') not in ('qualify','exclude')) or
    (v ? 'note' and (jsonb_typeof(v->'note')<>'string' or length(v->>'note')>240)) or
    (v ? 'resolution' and length(trim(coalesce(v->>'note','')))<3)
   then raise exception 'invalid_activity_decision';end if;
  end loop;
  if p_action='create' then
   insert into public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules,decisions,start_at,end_at)
   values(p_id,p_clan,own,trim(p_title),p_start,p_end,p_rules,p_decisions,p_start_at,p_end_at) returning * into c;
  else
   -- Dates and conditions fixed after the event starts; decisions can still
   -- be marked and reviewed. Future events remain editable.
   if (CASE WHEN c.start_at IS NULL THEN today>=c.start_date ELSE now()>=c.start_at END) and (p_rules is distinct from c.rules or p_start is distinct from c.start_date or p_end is distinct from c.end_date or p_start_at is distinct from c.start_at or p_end_at is distinct from c.end_at)
    then raise exception 'activity_started_rules_locked';end if;
   if p_start is null or p_end is null or p_end<p_start or p_end-p_start>=366 or length(trim(coalesce(p_title,''))) not between 1 and 80
    or ((CASE WHEN c.start_at IS NULL THEN today<c.start_date ELSE now()<c.start_at END) and p_start<today) then raise exception 'invalid_activity_period';end if;
   update public.cwl_activity_campaigns set title=trim(p_title),start_date=p_start,end_date=p_end,rules=p_rules,decisions=p_decisions,start_at=p_start_at,end_at=p_end_at,
    revision=revision+1,updated_at=now() where id=c.id returning * into c;
  end if;
 end if;
 started:=CASE WHEN c.start_at IS NULL THEN today>=c.start_date ELSE now()>=c.start_at END;
 ended:=CASE WHEN c.end_at IS NULL THEN today>c.end_date ELSE now()>=c.end_at END;
 -- Sampling grace only affects drawing, never extends scoring.
 draw_allowed:=CASE WHEN c.end_at IS NULL THEN ended ELSE now()>=c.end_at+interval '30 minutes' END;
 IF c.start_at IS NOT NULL THEN timing:=jsonb_build_object('startAt',c.start_at,'endAt',c.end_at,'started',started,'ended',ended,'drawReadyAfter',c.end_at+interval '30 minutes');END IF;
 one_per_person:=c.rules @> '[{"metric":"onePerPerson","minimum":true}]'::jsonb;
 select value->'minimum' into flexible from jsonb_array_elements(c.rules) where value->>'metric'='qualificationPolicy';
 if flexible is not null then
  select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) into goals from jsonb_array_elements(c.rules) with ordinality t(value,ord)
   where value->>'metric' not in ('qualificationPolicy','onePerPerson');
 end if;
 IF c.start_at IS NULL THEN
  players:=private.cwl_activity_evidence(p_clan,own,c.start_date,least(c.end_date,today));
 ELSE
  players:=private.cwl_activity_evidence_timed(p_clan,own,c.start_at,least(c.end_at,now()));
 END IF;
 if exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric' in ('raidAttacks','capitalGold','raidCompletedWeekends')) then
  IF c.start_at IS NULL THEN raid_context:=private.cwl_activity_raid_context(p_clan,own,c.start_date,least(c.end_date,today),players);
  ELSE raid_context:=private.cwl_activity_raid_context_timed(p_clan,own,c.start_at,least(c.end_at,now()),players);END IF;
  players:=raid_context->'players';
 end if;
 if exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric' in
 ('rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples','clanGamesPoints')) then
  IF c.start_at IS NULL THEN
  players:=private.cwl_activity_new_sources_context(p_clan,own,c.start_date,least(c.end_date,today),players,
   exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric' in ('rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples')),
   exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric'='clanGamesPoints'));
  ELSE
  players:=private.cwl_activity_new_sources_context_timed(p_clan,own,c.start_at,least(c.end_at,now()),players,
   exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric' in ('rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples')),
   exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric'='clanGamesPoints'));
  END IF;
 end if;
 for player in select value from jsonb_array_elements(players) loop
  decision:=coalesce(c.decisions->(player->>'tag'),'{}'::jsonb);checks:='[]'::jsonb;state:='qualified';
  group_key:=player->>'tag';group_organizer:=false;
  if one_per_person then
   select coalesce((select primary_tag from public.cwl_activity_account_links where clan_id=p_clan and clan_tag=own and player_tag=player->>'tag'),player->>'tag') into group_key;
   select exists(select 1 from jsonb_each(c.decisions) d where d.value->>'organizer'='true' and
    (d.key=group_key or exists(select 1 from public.cwl_activity_account_links l where l.clan_id=p_clan and l.clan_tag=own and l.player_tag=d.key and l.primary_tag=group_key))) into group_organizer;
   player:=player||jsonb_build_object('groupKey',group_key);
  end if;
  if flexible is not null then
   qualification:=private.cwl_grind_flexible_qualification(goals,player->'evidence',
    jsonb_build_object('discord',player->'discord','voted',decision->'voted','excluded',decision->'excluded','organizer',group_organizer or coalesce(decision->>'organizer'='true',false)),flexible);
   state:=qualification->>'status';
   select coalesce(jsonb_agg(x.value||jsonb_build_object('minimum',g.value->'minimum') order by x.ord),'[]'::jsonb) into checks
   from jsonb_array_elements(qualification->'results') with ordinality x(value,ord)
   join jsonb_array_elements(goals) g(value) on g.value->>'metric'=x.value->>'metric';
  else
  for rule in select value from jsonb_array_elements(c.rules) loop
   k:=rule->>'metric';metric_value:=null;met:=null;
   if k='onePerPerson' then continue;end if;
   if k='discord' then met:=(player->>'discord')::boolean;
   elsif k='voted' then met:=(decision->>'voted')::boolean;
   else metric_value:=(player->'evidence'->k->>'value')::bigint;
    if metric_value>=(rule->>'minimum')::bigint then met:=true;end if;
   end if;
   checks:=checks||jsonb_build_array(jsonb_build_object('metric',k,'minimum',rule->'minimum','value',metric_value,
    'status',case when met then 'met' when met=false then 'unmet' else 'unknown' end));
   if met=false then state:='unmet';elsif met is null and state='qualified' then state:='unknown';end if;
  end loop;
  end if;
  if group_organizer or decision->>'organizer'='true' or decision->>'excluded'='true' then state:='excluded';
  elsif state='unknown' and ended and decision->>'resolution'='qualify' then state:='qualified';
  elsif state='unknown' and ended and decision->>'resolution'='exclude' then state:='excluded';end if;
  if flexible is not null then
   -- Explicit post-end qualification override grants base tickets only; no
   -- unproved performance tickets. Explicit bonus review retains confirmed tickets.
   if state='qualified' and qualification->>'status'='unknown' then
    qualification:=qualification||jsonb_build_object('status',state,'baseTickets',coalesce((flexible#>>'{bonus,baseTickets}')::int,1),
     'tickets',coalesce((flexible#>>'{bonus,baseTickets}')::int,1),'bonusTickets',0,'bonusReasons','[]'::jsonb,'bonusPending',false,'reviewedQualification',true);
   elsif state='qualified' and ended and decision->'bonusConfirmedOnly'='true'::jsonb then
    qualification:=qualification||jsonb_build_object('bonusPending',false,'reviewedBonus',true);
   elsif state<>'qualified' then
    qualification:=qualification||jsonb_build_object('status',state,'baseTickets',0,'tickets',0,'bonusTickets',0,'bonusReasons','[]'::jsonb,'bonusPending',false);
   end if;
   player:=player||jsonb_build_object('qualification',qualification);
  end if;
  if state='unknown' then unknown_count:=unknown_count+1;end if;
  if flexible is null and state='qualified' and not one_per_person then pool:=pool||jsonb_build_array(jsonb_build_object('tag',player->>'tag','name',player->>'name'));end if;
  rows:=rows||jsonb_build_array(player||jsonb_build_object('decision',decision,'checks',checks,'status',state));
 end loop;
 if flexible is not null then
  pool:=private.cwl_grind_weighted_pool(rows,one_per_person);
 elsif one_per_person then
  -- Individually qualified accounts only: no merging of activity totals.
  -- Choose a qualified primary account if possible, otherwise lowest tag.
  with qualified as (select value p from jsonb_array_elements(rows) where value->>'status'='qualified'),
  grouped as (select p->>'groupKey' g, (array_agg(p order by (p->>'tag'=p->>'groupKey') desc,p->>'tag'))[1] rep,
    jsonb_agg(p->>'tag' order by p->>'tag') accounts from qualified group by p->>'groupKey')
  select coalesce(jsonb_agg(jsonb_build_object('tag',rep->>'tag','name',rep->>'name','groupKey',g,'accounts',accounts) order by g),'[]'::jsonb) into pool from grouped;
 end if;
 qualified_count:=jsonb_array_length(pool);
 if flexible is null then total:=qualified_count;
 else
  select coalesce(sum((value->>'tickets')::int),0),count(*) filter(where value->'bonusPending'='true'::jsonb)
   into total,pending_bonus from jsonb_array_elements(pool);
 end if;
 witness:=encode(extensions.digest((jsonb_build_object('id',c.id,'revision',c.revision,'rules',c.rules,'rows',rows,'pool',pool)
 ||CASE WHEN c.start_at IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('startAt',c.start_at,'endAt',c.end_at) END
 ||case when raid_context is null then '{}'::jsonb else jsonb_build_object('raidCoverage',raid_context->'coverage') end)::text,'sha256'),'hex');
 if p_action='draw' then
  if NOT draw_allowed or total=0 or unknown_count>0 or pending_bonus>0 then raise exception 'activity_draw_not_ready';end if;
  if p_witness is distinct from witness then raise exception 'activity_evidence_changed' using errcode='40001';end if;
  lim:=(4294967296::bigint/total)*total;
  loop
   bytes:=extensions.gen_random_bytes(4);
   rnd:=get_byte(bytes,0)::bigint*16777216+get_byte(bytes,1)::bigint*65536+get_byte(bytes,2)::bigint*256+get_byte(bytes,3);
   exit when rnd<lim;
  end loop;
  winner:=case when flexible is null then pool->((rnd%total)::int) else private.cwl_grind_ticket_owner(pool,rnd%total) end;
  update public.cwl_activity_campaigns set official=jsonb_build_object('winner',winner,'drawnAt',now(),'drawnBy',actor,'witness',witness,
   'pool',pool,'ticket',rnd%total,'rows',rows,'rules',c.rules,'decisions',c.decisions,'start',c.start_date,'end',c.end_date)
 ||CASE WHEN c.start_at IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('startAt',c.start_at,'endAt',c.end_at) END
 ||case when raid_context is null then '{}'::jsonb else jsonb_build_object('raidCoverage',raid_context->'coverage') end,
   revision=revision+1,updated_at=now() where id=c.id returning * into c;
 end if;
 return jsonb_build_object('id',c.id,'title',c.title,'start',c.start_date,'end',c.end_date,'revision',c.revision,'rules',c.rules,'decisions',c.decisions,
 'rows',rows,'pool',pool,'onePerPerson',one_per_person,'qualified',qualified_count,'unknown',unknown_count,'witness',witness,'today',today,'official',c.official,
 'ready',draw_allowed and total>0 and unknown_count=0 and pending_bonus=0,'coverage','lower_bound') ||timing
 ||case when flexible is null then '{}'::jsonb else jsonb_build_object('qualificationPolicy',flexible,'totalTickets',total,'pendingBonus',pending_bonus) end
 ||case when raid_context is null then '{}'::jsonb else jsonb_build_object('raidCoverage',raid_context->'coverage') end;
end
$function$;
REVOKE ALL ON FUNCTION private.cwl_activity_manage_internal_timed(uuid,uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.cwl_activity_manage_internal(p_actor uuid, p_clan uuid, p_action text, p_id uuid DEFAULT NULL::uuid, p_revision bigint DEFAULT NULL::bigint, p_title text DEFAULT NULL::text, p_start date DEFAULT NULL::date, p_end date DEFAULT NULL::date, p_rules jsonb DEFAULT NULL::jsonb, p_decisions jsonb DEFAULT NULL::jsonb, p_witness text DEFAULT NULL::text, p_player text DEFAULT NULL::text, p_discord boolean DEFAULT NULL::boolean)

 RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrap$
 SELECT private.cwl_activity_manage_internal_timed(p_actor,p_clan,p_action,p_id,p_revision,p_title,p_start,p_end,p_rules,p_decisions,p_witness,p_player,p_discord,NULL,NULL)
$wrap$;
REVOKE ALL ON FUNCTION private.cwl_activity_manage_internal(uuid,uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.cwl_activity_manage_timed(
 p_clan uuid,p_action text,p_id uuid,p_revision bigint,p_title text,p_start date,p_end date,p_rules jsonb,p_decisions jsonb,
 p_start_local timestamp,p_end_local timestamp
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $owner$
DECLARE lo timestamptz;hi timestamptz;
BEGIN
 IF p_action NOT IN ('create','save') OR p_action IS NULL OR auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.cwl_clans WHERE id=p_clan AND owner_user_id=auth.uid()) THEN RAISE EXCEPTION 'activity_owner_only' USING ERRCODE='42501';END IF;
 lo:=private.cwl_grind_vienna_minute(p_start_local);hi:=private.cwl_grind_vienna_minute(p_end_local);
 RETURN private.cwl_activity_manage_internal_timed(auth.uid(),p_clan,p_action,p_id,p_revision,p_title,p_start,p_end,p_rules,p_decisions,NULL,NULL,NULL,lo,hi);
END $owner$;
CREATE FUNCTION public.cwl_activity_manage_timed(
 p_clan uuid,p_action text,p_id uuid,p_revision bigint,p_title text,p_start date,p_end date,p_rules jsonb,p_decisions jsonb,
 p_start_local timestamp,p_end_local timestamp
) RETURNS jsonb LANGUAGE sql SET search_path='' AS $owner$
 SELECT private.cwl_activity_manage_timed(p_clan,p_action,p_id,p_revision,p_title,p_start,p_end,p_rules,p_decisions,p_start_local,p_end_local)
$owner$;
REVOKE ALL ON FUNCTION private.cwl_activity_manage_timed(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,timestamp,timestamp),public.cwl_activity_manage_timed(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,timestamp,timestamp) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_activity_manage_timed(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,timestamp,timestamp),public.cwl_activity_manage_timed(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,timestamp,timestamp) TO authenticated;

CREATE OR REPLACE FUNCTION private.cwl_grind_public_payload(p_public uuid, p_clan uuid, p_tag text, p_result jsonb, p_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 WITH source AS (
  SELECT coalesce(p_result->'official'->'rows',p_result->'rows','[]'::jsonb) rows,
   coalesce(p_result->'official'->'pool',p_result->'pool','[]'::jsonb) pool,
   p_result->'official' official
 ), allowed AS (
  SELECT ARRAY['donations','cwStars','cwAttacks','cwTriples','raidCompletedWeekends',
  'rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples','clanGamesPoints','discord','voted'] keys
 ), players AS (
  SELECT r,private.cwl_grind_public_player_ref(p_public,r->>'tag') ref,
   CASE WHEN coalesce(r->>'name','')='' OR r->>'name'=r->>'tag' THEN
    'Spieler '||right(private.cwl_grind_public_player_ref(p_public,r->>'tag'),6)
    ELSE left(r->>'name',80) END display_name
  FROM source CROSS JOIN LATERAL jsonb_array_elements(rows) r
 ), public_rows AS (
  SELECT jsonb_build_object('id',p.ref,'name',p.display_name,'status',p.r->>'status',
   'checks',coalesce((SELECT jsonb_agg(jsonb_build_object('metric',c->>'metric','minimum',c->'minimum',
    'value',c->'value','status',c->>'status','coverage',coalesce(c->>'coverage',p.r->'evidence'->(c->>'metric')->>'coverage','unknown')) ORDER BY ord)
    FROM jsonb_array_elements(coalesce(p.r->'checks','[]'::jsonb)) WITH ORDINALITY x(c,ord),allowed a WHERE c->>'metric'=ANY(a.keys)),'[]'::jsonb),
   'qualification',CASE WHEN p.r ? 'qualification' THEN jsonb_build_object(
    'optionalMet',p.r#>'{qualification,optionalMet}','minimumOptionalCategories',p.r#>'{qualification,minimumOptionalCategories}',
    'baseTickets',p.r#>'{qualification,baseTickets}','bonusTickets',p.r#>'{qualification,bonusTickets}',
    'bonusPending',p.r#>'{qualification,bonusPending}') ELSE NULL END,
   'tickets',coalesce((SELECT coalesce((x->>'tickets')::int,1) FROM source CROSS JOIN LATERAL jsonb_array_elements(pool) x WHERE x->>'tag'=p.r->>'tag'),0),
   'sources',jsonb_build_object(
    'donations',jsonb_build_object('lastObservedAt',t.last_donations_at,'kind','counter_observation'),
    'wars',jsonb_build_object('lastObservedAt',NULL,'kind','unknown'),
    'raid',jsonb_build_object('lastObservedAt',raid.observed_at,'kind','ended_raid_evidence'),
    'battle',jsonb_build_object('lastObservedAt',bt.last_poll_at,'lastCleanAt',bt.last_clean_at,'quality',bt.last_quality,'kind','poll'),
    'games',jsonb_build_object('lastObservedAt',g.observed_at,'kind','counter_observation')
   )) row,p.ref,p.display_name
  FROM players p
  LEFT JOIN public.cwl_clan_member_tenure t ON t.clan_id=p_clan AND t.source_clash_tag=p_tag AND t.player_tag=p.r->>'tag'
  LEFT JOIN private.cwl_grind_battle_poll_status bt ON bt.clan_id=p_clan AND bt.source_clash_tag=p_tag AND bt.player_tag=p.r->>'tag'
  LEFT JOIN private.cwl_grind_games_baseline g ON g.clan_id=p_clan AND g.source_clash_tag=p_tag AND g.player_tag=p.r->>'tag'
  LEFT JOIN LATERAL (SELECT max(o.observed_at) observed_at FROM private.cwl_grind_raid_observations o
   WHERE o.clan_id=p_clan AND o.source_clash_tag=p_tag AND EXISTS(SELECT 1 FROM jsonb_array_elements(o.members) m WHERE m->>'tag'=p.r->>'tag')) raid ON true
 ), public_pool AS (
  SELECT jsonb_build_object('id',p.ref,'name',p.display_name,'tickets',coalesce((x->>'tickets')::int,1)) row,ord
  FROM source CROSS JOIN LATERAL jsonb_array_elements(pool) WITH ORDINALITY q(x,ord)
  JOIN players p ON p.r->>'tag'=x->>'tag'
 )
 SELECT jsonb_build_object('schemaVersion',1,'title',p_result->>'title','start',p_result->>'start','end',p_result->>'end','refreshedAt',p_at,
  'rules',coalesce((SELECT jsonb_agg(jsonb_build_object('metric',x->>'metric','minimum',x->'minimum') ORDER BY ord)
    FROM jsonb_array_elements(p_result->'rules') WITH ORDINALITY q(x,ord),allowed a WHERE x->>'metric'=ANY(a.keys)),'[]'::jsonb),
  'qualificationPolicy',(SELECT x->'minimum' FROM jsonb_array_elements(p_result->'rules') x WHERE x->>'metric'='qualificationPolicy'),
  'onePerPerson',p_result->'rules' @> '[{"metric":"onePerPerson","minimum":true}]'::jsonb,
  'participants',coalesce((SELECT jsonb_agg(row ORDER BY display_name,ref) FROM public_rows),'[]'::jsonb),
  'totalTickets',coalesce((SELECT sum((row->>'tickets')::int) FROM public_pool),0),
  'official',CASE WHEN source.official IS NOT NULL AND source.official<>'null'::jsonb THEN jsonb_build_object(
   'drawnAt',source.official->'drawnAt','winnerId',private.cwl_grind_public_player_ref(p_public,source.official#>>'{winner,tag}'),
   'ticket',source.official->'ticket','pool',coalesce((SELECT jsonb_agg(row ORDER BY ord) FROM public_pool),'[]'::jsonb)) ELSE NULL END)
 ||CASE WHEN p_result->>'startAt' IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('startAt',p_result->'startAt','endAt',p_result->'endAt','drawReadyAfter',p_result->'drawReadyAfter') END
 FROM source
$function$;

-- Preserve collector ACLs with CREATE OR REPLACE. Raw capture scope follows exact bounds.
CREATE OR REPLACE FUNCTION private.cwl_grind_battle_capture_scopes()
 RETURNS TABLE(clan_id uuid, source_clash_tag text, player_tag text, start text, "end" text, modes text[])
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 WITH candidates AS (
 SELECT a.clan_id,a.clan_tag,t.player_tag,
 greatest(coalesce(a.start_at,a.start_date::timestamp AT TIME ZONE 'Europe/Vienna'),t.first_observed_at) lo,
 coalesce(a.end_at,(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna') hi,
 ARRAY['HOME_VILLAGE','LEGEND','RANKED']::text[] modes
 FROM public.cwl_activity_campaigns a
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 JOIN public.cwl_clan_member_tenure t ON t.clan_id=a.clan_id AND t.source_clash_tag=a.clan_tag
 WHERE current_user='service_role' AND a.official IS NULL
 AND coalesce(a.start_at,a.start_date::timestamp AT TIME ZONE 'Europe/Vienna')<=statement_timestamp()
 AND statement_timestamp()<coalesce(a.end_at,(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna')+interval '3 hours'
 AND t.is_present AND t.last_present_at>=statement_timestamp()-interval '3 hours'
 AND t.last_present_at<=statement_timestamp()
 )
 SELECT DISTINCT c.clan_id,c.clan_tag,c.player_tag,
 to_char(c.lo AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 to_char(c.hi AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),c.modes
 FROM candidates c WHERE c.lo<c.hi
$function$;

CREATE OR REPLACE FUNCTION private.cwl_capture_grind_battle_roster_point()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
 IF current_user<>'service_role' THEN RETURN NEW;END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.last_observed_at<=OLD.last_observed_at THEN RETURN NEW;END IF;
 END IF;
 IF NEW.last_observed_at>clock_timestamp() OR NOT EXISTS(
  SELECT 1 FROM private.cwl_grind_battle_control WHERE singleton AND enabled
 ) THEN RETURN NEW;END IF;
 IF NOT EXISTS(
  SELECT 1 FROM public.cwl_activity_campaigns a JOIN public.cwl_clans c
  ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
  WHERE a.clan_id=NEW.clan_id AND a.clan_tag=NEW.source_clash_tag AND a.official IS NULL
  AND NEW.last_observed_at>=coalesce(a.start_at,a.start_date::timestamp AT TIME ZONE 'Europe/Vienna')-CASE WHEN a.start_at IS NULL THEN interval '0' ELSE interval '30 minutes' END
  -- Allow one closing observation, but never extend the scoring window.
  AND NEW.last_observed_at<coalesce(a.end_at,(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna')+interval '3 hours'
 ) THEN RETURN NEW;END IF;
 INSERT INTO private.cwl_grind_battle_roster_points(clan_id,source_clash_tag,player_tag,observed_at,is_present,visit_number)
 VALUES(NEW.clan_id,NEW.source_clash_tag,NEW.player_tag,NEW.last_observed_at,NEW.is_present,NEW.observed_visits)
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION private.cwl_record_grind_games_counter(p_clan uuid, p_tag text, p_player text, p_at timestamp with time zone, p_value bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE previous private.cwl_grind_games_baseline%ROWTYPE; visit int; delta bigint:=0; reason text:='baseline'; had_previous boolean;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 IF p_at IS NULL OR p_at>clock_timestamp() OR p_at<clock_timestamp()-interval '3 hours'
 OR p_value IS NULL OR p_value NOT BETWEEN 0 AND 9007199254740991
 OR coalesce(p_tag,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' OR coalesce(p_player,'') !~ '^#[0289PYLQGRJCUV]{3,15}$'
 THEN RAISE EXCEPTION 'invalid games counter' USING ERRCODE='22023';END IF;
 PERFORM 1 FROM public.cwl_clans WHERE id=p_clan AND clash_tag=p_tag FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','no_scope','delta',0);END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('grind-games|'||p_clan::text||'|'||p_tag||'|'||p_player,0));
 SELECT t.observed_visits INTO visit FROM public.cwl_clan_member_tenure t
 WHERE t.clan_id=p_clan AND t.source_clash_tag=p_tag AND t.player_tag=p_player AND t.is_present
 AND t.last_present_at BETWEEN p_at-interval '3 hours' AND clock_timestamp()
 AND t.state_changed_at<=p_at FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','no_scope','delta',0);END IF;
 PERFORM 1 FROM public.cwl_activity_campaigns a
 WHERE a.clan_id=p_clan AND a.clan_tag=p_tag AND a.official IS NULL
 AND p_at>=coalesce(a.start_at,a.start_date::timestamp AT TIME ZONE 'Europe/Vienna')
 AND p_at<coalesce(a.end_at,(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna') ORDER BY a.id FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','no_scope','delta',0);END IF;
 SELECT * INTO previous FROM private.cwl_grind_games_baseline b
 WHERE b.clan_id=p_clan AND b.source_clash_tag=p_tag AND b.player_tag=p_player FOR UPDATE;
 had_previous:=FOUND;
 IF had_previous THEN
  IF p_at<=previous.observed_at THEN
   RETURN jsonb_build_object('status',CASE WHEN p_at=previous.observed_at AND p_value<>previous.counter_value THEN 'conflict' ELSE 'duplicate_or_old' END,'delta',0);
  END IF;
  IF visit<>previous.visit_number THEN reason:='new_visit';
  ELSIF p_at-previous.observed_at>interval '3 hours' THEN reason:='gap';
  ELSIF p_value<previous.counter_value THEN reason:='reset';
  ELSIF NOT EXISTS(SELECT 1 FROM public.cwl_activity_campaigns a
   WHERE a.clan_id=p_clan AND a.clan_tag=p_tag AND a.official IS NULL
   AND previous.observed_at>=coalesce(a.start_at,a.start_date::timestamp AT TIME ZONE 'Europe/Vienna')
   AND p_at<coalesce(a.end_at,(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna')) THEN reason:='boundary';
  ELSE
   delta:=p_value-previous.counter_value;reason:=CASE WHEN delta=0 THEN 'unchanged' ELSE 'increase' END;
   IF delta>0 THEN
    INSERT INTO private.cwl_grind_games_deltas VALUES(p_clan,p_tag,p_player,previous.observed_at,p_at,delta,visit);
   END IF;
  END IF;
 END IF;
 INSERT INTO private.cwl_grind_games_baseline AS b VALUES(p_clan,p_tag,p_player,p_at,p_value,visit)
 ON CONFLICT(clan_id,source_clash_tag,player_tag) DO UPDATE SET observed_at=excluded.observed_at,counter_value=excluded.counter_value,visit_number=excluded.visit_number;
 RETURN jsonb_build_object('status',reason,'delta',delta);
END
$function$;

CREATE OR REPLACE FUNCTION public.cwl_grind_raid_capture_scopes()
 RETURNS TABLE(clan_id uuid, source_clash_tag text, start_date date, end_date date)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT DISTINCT a.clan_id,a.clan_tag,a.start_date,a.end_date
 FROM public.cwl_activity_campaigns a
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE current_user='service_role' AND EXISTS(SELECT 1 FROM private.cwl_grind_raid_control WHERE singleton AND enabled) AND a.official IS NULL
  AND coalesce(a.start_at,a.start_date::timestamp AT TIME ZONE 'Europe/Vienna')<=statement_timestamp()
  AND (CASE WHEN a.end_at IS NULL THEN a.end_date>=(statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date-7 ELSE a.end_at>=statement_timestamp()-interval '7 days' END)
  
 ORDER BY a.clan_id,a.clan_tag,a.start_date,a.end_date
$function$;

CREATE OR REPLACE FUNCTION public.cwl_record_grind_raid_campaign_evidence(p_clan uuid, p_tag text, p_seasons jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
 FOR a IN SELECT coalesce(c.start_at,c.start_date::timestamp AT TIME ZONE 'Europe/Vienna') AS lo,coalesce(c.end_at,(c.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna') AS hi FROM public.cwl_activity_campaigns c
  WHERE c.clan_id=p_clan AND c.clan_tag=p_tag AND c.official IS NULL
    AND coalesce(c.start_at,c.start_date::timestamp AT TIME ZONE 'Europe/Vienna')<=statement_timestamp()
    AND (CASE WHEN c.end_at IS NULL THEN c.end_date>=(statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date-7 ELSE c.end_at>=statement_timestamp()-interval '7 days' END)
    
  ORDER BY c.id FOR SHARE
 LOOP
  windows:=array_append(windows,tstzrange(a.lo,a.hi,'[)'));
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
$function$;
