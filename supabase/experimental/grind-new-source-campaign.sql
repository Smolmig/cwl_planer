-- EXPERIMENTAL: connect observed activity to the existing owner evaluation.
-- Goal readiness is a separate administrator decision, default false.
-- Existing saved rules and official receipts are not rewritten.
ALTER TABLE private.cwl_grind_battle_control
 ADD COLUMN battle_goals_enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN games_goals_enabled boolean NOT NULL DEFAULT false;
CREATE FUNCTION private.cwl_grind_source_ready(p_metric text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $ready$
 SELECT coalesce((SELECT enabled AND CASE
  WHEN p_metric='clanGamesPoints' THEN games_goals_enabled
  WHEN p_metric IN ('rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples') THEN battle_goals_enabled
  ELSE false END FROM private.cwl_grind_battle_control WHERE singleton),false)
$ready$;
REVOKE ALL ON FUNCTION private.cwl_grind_source_ready(text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.cwl_activity_new_sources_context(p_clan uuid,p_tag text,p_start date,p_end date,p_players jsonb,p_battle boolean,p_games boolean)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $context$
 WITH base AS (SELECT value AS p FROM jsonb_array_elements(p_players)),
 bounds AS (SELECT p_start::timestamp AT TIME ZONE 'Europe/Vienna' lo,(p_end+1)::timestamp AT TIME ZONE 'Europe/Vienna' hi),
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
  LEFT JOIN LATERAL (SELECT private.cwl_grind_battle_progress(p_clan,p_tag,t.tag,p_start,p_end) e WHERE p_battle) bt ON true
  LEFT JOIN LATERAL (SELECT private.cwl_grind_games_progress(p_clan,p_tag,t.tag,p_start,p_end) e WHERE p_games) g ON true
 )
 SELECT coalesce(jsonb_agg(row ORDER BY tag),'[]'::jsonb) FROM enriched
$context$;
REVOKE ALL ON FUNCTION private.cwl_activity_new_sources_context(uuid,text,date,date,jsonb,boolean,boolean) FROM PUBLIC,anon,authenticated;

DO $patch$
DECLARE f regprocedure:='private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean)'::regprocedure;
 d text:=pg_get_functiondef(f);a text;b text;
BEGIN
 a:=$old$return jsonb_build_object('raidAvailable',private.cwl_grind_raid_ready());$old$;
 b:=$new$return jsonb_build_object('raidAvailable',private.cwl_grind_raid_ready(),
 'battleAvailable',private.cwl_grind_source_ready('rankedAttacks'),'gamesAvailable',private.cwl_grind_source_ready('clanGamesPoints'));$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'capabilities changed';END IF; d:=replace(d,a,b);
 a:=$old$elsif k in ('donations','cwStars','cwAttacks','cwTriples','cwlStars','cwlAttacks','cwlTriples','raidAttacks','capitalGold','raidCompletedWeekends') then$old$;
 b:=$new$elsif k in ('rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples','clanGamesPoints') then
    if (p_action='create' or p_rules is distinct from c.rules) and not private.cwl_grind_source_ready(k) then raise exception 'activity_metric_not_available';end if;
    if jsonb_typeof(rule->'minimum') is distinct from 'number' or coalesce(rule->>'minimum','') !~ '^[0-9]{1,8}$' then raise exception 'invalid_activity_rule';end if;
   elsif k in ('donations','cwStars','cwAttacks','cwTriples','cwlStars','cwlAttacks','cwlTriples','raidAttacks','capitalGold','raidCompletedWeekends') then$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'metric validator changed';END IF; d:=replace(d,a,b);
 a:=$old$  players:=raid_context->'players';
 end if;$old$;
 b:=$new$  players:=raid_context->'players';
 end if;
 if exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric' in
 ('rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples','clanGamesPoints')) then
  players:=private.cwl_activity_new_sources_context(p_clan,own,c.start_date,least(c.end_date,today),players,
   exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric' in ('rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples')),
   exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric'='clanGamesPoints'));
 end if;$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'source dispatch changed';END IF;
 EXECUTE replace(d,a,b);
 IF has_function_privilege('anon',f,'execute') THEN RAISE EXCEPTION 'unexpected activity ACL';END IF;
END
$patch$;
