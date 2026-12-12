-- Only the campaign's raid evaluator may move its lower bound. Never change
-- the campaign timestamps, official receipts, or any other evidence window.
alter table public.cwl_activity_campaigns add column raid_by_end boolean not null default false;
update public.cwl_activity_campaigns a set raid_by_end=true
from private.cwl_grind_publications p
where p.campaign_id=a.id and p.public_id='3a1e7f19-a6c1-4e3c-9094-8b08a412c814'
 and a.official is null and a.start_at='2026-12-11 11:00Z' and a.end_at='2026-12-28 19:00Z'
 and a.rules @> '[{"metric":"raidCompletedWeekends","minimum":3}]'::jsonb;

-- A completed season straddling the start is the only additional candidate.
-- Feed its start to both existing window and coverage queries via the shared
-- context. Their variant/overlap, roster, personal limit and upper bound
-- checks still apply. The private evidence table accepts ended raids only.
create function private.cwl_activity_raid_context_timed(
 p_clan uuid,p_tag text,p_lo timestamptz,p_hi timestamptz,p_players jsonb,p_by_end boolean
) returns jsonb language plpgsql stable set search_path='' as $$
declare lo timestamptz:=p_lo; result jsonb;
begin
 if p_by_end then
  select coalesce(min(start_at),p_lo) into lo from private.cwl_grind_raid_observations
   where clan_id=p_clan and source_clash_tag=p_tag and start_at<p_lo
    and end_at>p_lo and end_at<p_hi;
 end if;
 result:=private.cwl_activity_raid_context_timed(p_clan,p_tag,lo,p_hi,p_players);
 -- Only completed weekends use the extended window. Keep raw attacks
 -- and gold on their original window even for mixed legacy rule sets.
 if lo<p_lo then
  select jsonb_set(result,'{players}',coalesce(jsonb_agg(
    jsonb_set(x,'{evidence}',(x->'evidence')||jsonb_build_object(
     'raidAttacks',jsonb_build_object('value',r.raid_attacks,'coverage',case when r.player_tag is null then 'unknown' else 'lower_bound' end),
     'capitalGold',jsonb_build_object('value',r.capital_gold,'coverage',case when r.player_tag is null then 'unknown' else 'lower_bound' end)
    )) order by ord),'[]')) into result
  from jsonb_array_elements(result->'players') with ordinality as p(x,ord)
  left join private.cwl_grind_raid_window_timed(p_clan,p_tag,p_lo,p_hi) r on r.player_tag=x->>'tag';
 end if;
 if p_by_end then result:=jsonb_set(result,'{coverage,byEnd}','true'); end if;
 return result;
end $$;
revoke all on function private.cwl_activity_raid_context_timed(uuid,text,timestamptz,timestamptz,jsonb,boolean)
 from public,anon,authenticated,service_role;

-- Preserve existing draw, membership, public pseudonyms and all permissions.
-- Abort on drift instead of silently installing only part of the change.
do $patch$
declare
 manager text:=pg_get_functiondef('private.cwl_activity_manage_internal_timed(uuid,uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean,timestamptz,timestamptz)'::regprocedure);
 cache text:=pg_get_functiondef('public.cwl_cache_live_progress(uuid,text,jsonb,timestamptz)'::regprocedure);
 reader text:=pg_get_functiondef('public.cwl_grind_public_read(uuid)'::regprocedure);
 call_site text:='private.cwl_activity_raid_context_timed(p_clan,own,c.start_at,least(c.end_at,now()),players)';
 live_site text:=$s$(p_raid->>'start')::timestamptz>=e.start_at$s$;
begin
 if position(call_site in manager)=0 or position(live_site in cache)=0
  or position('a.end_at,a.rules' in cache)=0 or position('SELECT p.payload||' in reader)=0 then
  raise exception 'Unexpected campaign evaluator or public projection';
 end if;
 execute replace(manager,call_site,replace(call_site,'players)','players,c.raid_by_end)'));
 cache:=replace(cache,'a.end_at,a.rules','a.end_at,a.rules,a.raid_by_end');
 execute replace(cache,live_site,$s$(case when e.raid_by_end then (p_raid->>'end')::timestamptz>e.start_at
    else (p_raid->>'start')::timestamptz>=e.start_at end)$s$);
 execute replace(reader,'SELECT p.payload||',$s$SELECT p.payload||case when a.raid_by_end then
   jsonb_build_object('raidByEnd',true) else '{}'::jsonb end||$s$);
end
$patch$;

-- Discard only the obsolete preview. The scheduled job refreshes it with
-- real data. Qualified tickets and the published base snapshot stay intact.
update private.cwl_grind_publications p set live_progress='{}'
 from public.cwl_activity_campaigns a where a.id=p.campaign_id and a.raid_by_end;
