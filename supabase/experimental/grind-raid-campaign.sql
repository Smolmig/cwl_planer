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
