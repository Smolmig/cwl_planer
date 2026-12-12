-- A publication may be refreshed between two collector polls. Recheck the
-- exact war at read time and expire the raid independently at its end.
create function private.cwl_grind_current_preview(p_live jsonb,p_clan uuid,p_tag text)
returns jsonb language sql stable set search_path='' as $$
 with checked as (
  select x.ref,jsonb_strip_nulls(jsonb_build_object(
   'raidCompletedWeekends',case when (x.v->>'raidEnd')::timestamptz>now() then x.v->'raidCompletedWeekends' end,
   'cwAttacks',case when w.war_key is not null then x.v->'cwAttacks' end,
   'cwStars',case when w.war_key is not null then x.v->'cwStars' end,
   'cwTriples',case when w.war_key is not null then x.v->'cwTriples' end
  )) as val
  from jsonb_each(p_live->'players') as x(ref,v)
  left join public.cwl_stat_wars w on w.clan_id=p_clan and w.source_clash_tag=p_tag
   and w.war_key=x.v->>'warKey' and not w.finalized and w.report->>'state'='inWar'
   and (w.report->>'end')::timestamptz>now()
 )
 select jsonb_build_object('at',p_live->'at','players',coalesce(jsonb_object_agg(ref,val) filter(where val<>'{}'),'{}'))
 from checked
$$;
revoke all on function private.cwl_grind_current_preview(jsonb,uuid,text) from public,anon,authenticated,service_role;

do $patch$
declare
 cache text:=pg_get_functiondef('public.cwl_cache_live_progress(uuid,text,jsonb,timestamptz)'::regprocedure);
 reader text:=pg_get_functiondef('public.cwl_grind_public_read(uuid)'::regprocedure);
begin
 if position('count(*) n,sum(a.stars)' in cache)=0 or position('''raidCompletedWeekends'',r.val' in cache)=0
  or position('jsonb_build_object(''live'',p.live_progress)' in reader)=0 then
  raise exception 'Unexpected live cache or public reader';
 end if;
 cache:=replace(cache,'count(*) n,sum(a.stars)','case when count(distinct w.war_key)=1 then min(w.war_key) end as live_key,count(*) n,sum(a.stars)');
 execute replace(cache,'''raidCompletedWeekends'',r.val',
  $s$'raidCompletedWeekends',r.val,'raidEnd',case when r.val is not null then p_raid->'end' end,'warKey',t.live_key$s$);
 execute replace(reader,'jsonb_build_object(''live'',p.live_progress)',
  'jsonb_build_object(''live'',private.cwl_grind_current_preview(p.live_progress,a.clan_id,a.clan_tag))');
end
$patch$;
