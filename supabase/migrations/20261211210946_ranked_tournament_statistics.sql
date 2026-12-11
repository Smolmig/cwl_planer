-- #403: durable Ranked snapshots. No activation or changes to existing collectors.
grant usage on schema private to service_role;
create table private.cwl_ranked_collector_control (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  lease uuid,
  lease_until timestamptz not null default '-infinity',
  paused_until timestamptz not null default '-infinity'
);
insert into private.cwl_ranked_collector_control default values;
create table private.cwl_ranked_player_status (
  clan_id uuid not null references public.cwl_clans(id) on delete cascade,
  source_clash_tag text not null,
  player_tag text not null,
  visit_number integer not null check(visit_number>=1),
  last_attempt_at timestamptz not null,
  claimed_lease uuid not null,
  last_success_at timestamptz,
  history_at timestamptz,
  state text not null check(state in ('pending','ok','inactive','unavailable','rate_limited')),
  active_season text,
  active_group text,
  previous_group text,
  previous_season text,
  primary key(clan_id,source_clash_tag,player_tag)
);
create table private.cwl_ranked_tournament_facts (
  clan_id uuid not null references public.cwl_clans(id) on delete cascade,
  source_clash_tag text not null check(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
  player_tag text not null check(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
  season_id text not null check(season_id ~ '^[0-9]{1,20}(-[0-9]{2}-[0-9]{2})?$' and season_id <> '0'),
  group_tag text not null check(group_tag='' or group_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
  visit_number integer not null check(visit_number>=1),
  observed_at timestamptz not null,
  first_observed_at timestamptz not null check(first_observed_at<=observed_at),
  summary jsonb not null check(jsonb_typeof(summary)='object' and octet_length(summary::text)<=6000),
  attack_rows jsonb check(jsonb_typeof(attack_rows)='array' and jsonb_array_length(attack_rows)<=512),
  defense_rows jsonb check(jsonb_typeof(defense_rows)='array' and jsonb_array_length(defense_rows)<=512),
  primary key(clan_id,source_clash_tag,player_tag,season_id,group_tag,visit_number)
);
create index cwl_ranked_tournament_season on private.cwl_ranked_tournament_facts(clan_id,source_clash_tag,season_id,player_tag);
alter table private.cwl_ranked_collector_control enable row level security;
alter table private.cwl_ranked_player_status enable row level security;
alter table private.cwl_ranked_tournament_facts enable row level security;
revoke all on private.cwl_ranked_collector_control,private.cwl_ranked_player_status,
  private.cwl_ranked_tournament_facts from public,anon,authenticated,service_role;
grant select,update(lease,lease_until,paused_until) on private.cwl_ranked_collector_control to service_role;
grant select,insert,update on private.cwl_ranked_player_status,private.cwl_ranked_tournament_facts to service_role;
grant select on private.cwl_ranked_player_status,private.cwl_ranked_tournament_facts to authenticated;
create policy ranked_status_read on private.cwl_ranked_player_status for select to authenticated
  using(private.cwl_is_member(clan_id));
create policy ranked_facts_read on private.cwl_ranked_tournament_facts for select to authenticated
  using(private.cwl_is_member(clan_id));

-- One lease across scheduled/manual starts. Observed tenure is the queue,
-- and the shortest polling window is independent of the Grind campaigns.
create function public.cwl_ranked_claim(p_limit integer default 12)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  at_time timestamptz:=clock_timestamp();
  run_id uuid:=gen_random_uuid();
  targets jsonb;
begin
  update private.cwl_ranked_collector_control
    set lease=run_id,lease_until=at_time+interval '110 seconds'
    where enabled and lease_until<=at_time and paused_until<=at_time;
  if not found then return null; end if;
  update private.cwl_ranked_player_status s set active_group=null,active_season=null,state='inactive'
  where active_group is not null and not exists(
    select 1 from public.cwl_clan_member_tenure t
    where (t.clan_id,t.source_clash_tag,t.player_tag,t.observed_visits) =
      (s.clan_id,s.source_clash_tag,s.player_tag,s.visit_number) and t.is_present
  );
  with due as (
    select t.clan_id,t.source_clash_tag,t.player_tag,t.observed_visits
    from public.cwl_clan_member_tenure t
    join public.cwl_clans c on c.id=t.clan_id and c.clash_tag=t.source_clash_tag
    left join private.cwl_ranked_player_status s on
      (s.clan_id,s.source_clash_tag,s.player_tag,s.visit_number) =
      (t.clan_id,t.source_clash_tag,t.player_tag,t.observed_visits)
    where t.is_present and t.last_present_at between at_time-interval '3 hours' and at_time
      and (s.last_attempt_at is null or s.last_attempt_at < at_time-
        case when s.state in ('ok','inactive') then interval '40 minutes' else interval '15 minutes' end)
    order by s.last_attempt_at nulls first,t.clan_id,t.player_tag
    limit least(12,greatest(1,p_limit))
  ), claimed as (
    insert into private.cwl_ranked_player_status as old
      (clan_id,source_clash_tag,player_tag,visit_number,last_attempt_at,claimed_lease,state)
    select clan_id,source_clash_tag,player_tag,observed_visits,at_time,run_id,'pending' from due
    on conflict(clan_id,source_clash_tag,player_tag) do update set
      last_attempt_at=excluded.last_attempt_at,claimed_lease=excluded.claimed_lease,visit_number=excluded.visit_number,
      state=case when old.visit_number=excluded.visit_number then old.state else 'pending' end,
      last_success_at=case when old.visit_number=excluded.visit_number then old.last_success_at end,
      history_at=case when old.visit_number=excluded.visit_number then old.history_at end,
      active_season=case when old.visit_number=excluded.visit_number then old.active_season end,
      active_group=case when old.visit_number=excluded.visit_number then old.active_group end,
      previous_group=case when old.visit_number=excluded.visit_number then old.previous_group end,
      previous_season=case when old.visit_number=excluded.visit_number then old.previous_season end
    returning *
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'clanId',clan_id,'clanTag',source_clash_tag,'playerTag',player_tag,'visit',visit_number,
    'activeGroup',active_group,'activeSeason',active_season,'previousGroup',previous_group,
    'previousSeason',previous_season,'historyDue',history_at is null or history_at<at_time-interval '1 day'
  )), '[]'::jsonb) into targets from claimed;
  return jsonb_build_object('lease',run_id,'targets',targets);
end $$;

create function public.cwl_ranked_release(p_lease uuid,p_rate_limited boolean)
returns boolean language sql security invoker set search_path='' as $$
  with released as (
    update private.cwl_ranked_collector_control set lease=null,lease_until='-infinity',
      paused_until=case when p_rate_limited then clock_timestamp()+interval '15 minutes' else paused_until end
    where lease=p_lease returning 1
  ) select exists(select 1 from released)
$$;

-- A new complete tournament snapshot is authoritative for multiplicity and
-- trophies. Keep only previously verified metadata for uniquely matched
-- timestamp/opponent/result keys as the short Battle Log rolls over.
create function private.cwl_ranked_merge_log(p_old jsonb,p_new jsonb)
returns jsonb language sql immutable security invoker set search_path='' as $$
  with previous_battles as (
    select value as battle,
      jsonb_build_array(value->'at',value->'opponentTag',value->'stars',value->'destruction') as key
    from jsonb_array_elements(p_old)
    where value->>'at' is not null and value->>'opponentTag' is not null
      and value->>'stars' is not null and value->>'destruction' is not null
  ), previous_unique as (
    select key,(jsonb_agg(battle)->0) as battle from previous_battles group by key having count(*)=1
  ), incoming as (
    select value as battle,ordinality,
      jsonb_build_array(value->'at',value->'opponentTag',value->'stars',value->'destruction') as key
    from jsonb_array_elements(p_new) with ordinality
  ), counted as (
    select *,count(*) over(partition by key) as key_count from incoming
  )
  select case when p_new is null then null else coalesce(jsonb_agg(
    case when old.key is null then new.battle else new.battle||jsonb_build_object(
      'duration',coalesce(nullif(new.battle->'duration','null'::jsonb),old.battle->'duration'),
      'opponentTownHall',coalesce(nullif(new.battle->'opponentTownHall','null'::jsonb),old.battle->'opponentTownHall')
    ) end order by new.ordinality),'[]'::jsonb) end
  from counted new left join previous_unique old on new.key=old.key and new.key_count=1
$$;
revoke all on function private.cwl_ranked_merge_log(jsonb,jsonb) from public,anon,authenticated;
grant execute on function private.cwl_ranked_merge_log(jsonb,jsonb) to service_role;

create function public.cwl_ranked_record(p_lease uuid,p_clan uuid,p_clash text,p_player text,p_visit integer,
  p_state text,p_active jsonb,p_previous jsonb,p_history_ok boolean,p_snapshots jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  at_time timestamptz:=clock_timestamp();
  observation timestamptz;
  snapshot jsonb;
  s_id text;
  g_tag text;
begin
  if p_state is null or p_state not in ('ok','inactive','unavailable','rate_limited')
    or jsonb_typeof(p_snapshots) is distinct from 'array' or jsonb_array_length(p_snapshots)>54
    or octet_length(p_snapshots::text)>450000 then
    raise exception 'invalid Ranked snapshot batch' using errcode='22023';
  end if;
  perform 1 from private.cwl_ranked_collector_control where enabled and lease=p_lease and lease_until>at_time for share;
  if not found then return false; end if;
  perform 1 from public.cwl_clans where id=p_clan and clash_tag=p_clash for share;
  if not found then return false; end if;
  select s.last_attempt_at into observation
  from public.cwl_clan_member_tenure t
  join private.cwl_ranked_player_status s using(clan_id,source_clash_tag,player_tag)
  where t.clan_id=p_clan and t.source_clash_tag=p_clash and t.player_tag=p_player
    and t.is_present and t.observed_visits=p_visit and s.visit_number=p_visit and s.claimed_lease=p_lease
    and t.last_present_at between at_time-interval '3 hours' and at_time
    and t.state_changed_at<=s.last_attempt_at and s.last_attempt_at>=at_time-interval '110 seconds'
  for share of t for update of s;
  if not found then return false; end if;

  for snapshot in select value from jsonb_array_elements(p_snapshots) loop
    s_id:=snapshot->>'seasonId';
    g_tag:=snapshot->>'groupTag';
    if not coalesce(
      (snapshot->>'source'='history' and g_tag='' and snapshot->>'phase'='finished'
       and snapshot->'attackRows'='null'::jsonb and snapshot->'defenseRows'='null'::jsonb)
      or (snapshot->>'source'='leaguegroup' and (
        (g_tag=p_active->>'groupTag' and s_id=p_active->>'seasonId' and snapshot->>'phase'='active')
        or (g_tag=p_previous->>'groupTag' and s_id=p_previous->>'seasonId'
          and snapshot->>'phase' in ('previous','finished'))
      )),false) then
      raise exception 'mismatched Ranked tournament' using errcode='22023';
    end if;
    insert into private.cwl_ranked_tournament_facts as old
      (clan_id,source_clash_tag,player_tag,season_id,group_tag,visit_number,observed_at,first_observed_at,summary,attack_rows,defense_rows)
    values(p_clan,p_clash,p_player,s_id,g_tag,p_visit,observation,observation,
      snapshot-'{attackRows,defenseRows}'::text[],nullif(snapshot->'attackRows','null'::jsonb),
      nullif(snapshot->'defenseRows','null'::jsonb))
    on conflict(clan_id,source_clash_tag,player_tag,season_id,group_tag,visit_number) do update set
      observed_at=excluded.observed_at,
      summary=excluded.summary||jsonb_build_object('townHallLevel',
        coalesce(nullif(excluded.summary->'townHallLevel','null'::jsonb),old.summary->'townHallLevel')),
      attack_rows=private.cwl_ranked_merge_log(old.attack_rows,excluded.attack_rows),
      defense_rows=private.cwl_ranked_merge_log(old.defense_rows,excluded.defense_rows)
    where excluded.observed_at>old.observed_at
      and (old.summary->>'phase'<>'finished' or excluded.summary->>'phase'='finished')
      and (old.summary#>>'{attack,complete}' is distinct from 'true' or excluded.summary#>>'{attack,complete}'='true')
      and (old.summary#>>'{defense,complete}' is distinct from 'true' or excluded.summary#>>'{defense,complete}'='true');
    if snapshot->>'source'='leaguegroup' then
      update private.cwl_ranked_tournament_facts f set summary=jsonb_set(f.summary,'{attack}',
        f.summary->'attack'||(
          select jsonb_build_object('averageDuration',avg((b.value->>'duration')::numeric),
            'durationSamples',count(b.value->>'duration'))
          from jsonb_array_elements(f.attack_rows) b
          where jsonb_typeof(b.value->'duration')='number'
        ))
      where f.clan_id=p_clan and f.source_clash_tag=p_clash and f.player_tag=p_player
        and f.season_id=s_id and f.group_tag=g_tag and f.visit_number=p_visit and f.observed_at=observation;
    end if;
  end loop;

  update private.cwl_ranked_player_status set state=p_state,
    last_success_at=case when p_state in ('ok','inactive') then observation else last_success_at end,
    history_at=case when p_history_ok then observation else history_at end,
    active_group=case when p_state in ('ok','inactive') then p_active->>'groupTag' else active_group end,
    active_season=case when p_state in ('ok','inactive') then p_active->>'seasonId' else active_season end,
    previous_group=coalesce(p_previous->>'groupTag',previous_group),
    previous_season=coalesce(p_previous->>'seasonId',previous_season)
    where clan_id=p_clan and source_clash_tag=p_clash and player_tag=p_player;
  return true;
end $$;

revoke all on function public.cwl_ranked_claim(integer),public.cwl_ranked_release(uuid,boolean),
  public.cwl_ranked_record(uuid,uuid,text,text,integer,text,jsonb,jsonb,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.cwl_ranked_claim(integer),public.cwl_ranked_release(uuid,boolean),
  public.cwl_ranked_record(uuid,uuid,text,text,integer,text,jsonb,jsonb,boolean,jsonb) to service_role;

-- Tenant membership remains enforced by RLS inside the invoker functions.
-- Move a player between clans without exposing the previous tenant's rows.
create function public.cwl_ranked_overview(p_clan uuid,p_season text default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  with permitted as (
    select id,clash_tag from public.cwl_clans where id=p_clan and private.cwl_is_member(id)
  ), scope as (
    select f.*,s.last_success_at,s.state,
      coalesce(s.active_group=f.group_tag and s.active_season=f.season_id and s.visit_number=f.visit_number,false) as active
    from private.cwl_ranked_tournament_facts f
    join permitted c on c.id=f.clan_id and c.clash_tag=f.source_clash_tag
    left join private.cwl_ranked_player_status s using(clan_id,source_clash_tag,player_tag)
    where p_season is null or f.season_id=p_season
  ), players as (
    select distinct on (player_tag) player_tag,observed_at,first_observed_at,summary,last_success_at,state,active
    from scope
    order by player_tag,active desc,lpad(season_id,20,'0') desc,
      case when summary->>'phase'='finished' and group_tag<>'' then 0 when group_tag='' then 2 else 1 end,
      observed_at desc,visit_number desc
  ), seasons as (
    select distinct f.season_id from private.cwl_ranked_tournament_facts f
    join permitted c on c.id=f.clan_id and c.clash_tag=f.source_clash_tag
    order by f.season_id desc limit 104
  ), sync as (
    select max(last_success_at) as last_success_at,
      count(*) filter(where state in ('unavailable','rate_limited') and last_attempt_at>=now()-interval '2 hours') as errors
    from private.cwl_ranked_player_status s join permitted c on c.id=s.clan_id and c.clash_tag=s.source_clash_tag
  )
  select case when exists(select 1 from permitted) then jsonb_build_object(
    'rows',coalesce((select jsonb_agg(to_jsonb(players)) from players),'[]'::jsonb),
    'seasons',coalesce((select jsonb_agg(season_id) from seasons),'[]'::jsonb),
    'sync',(select to_jsonb(sync) from sync)
  ) else null end
$$;

create function public.cwl_ranked_player(p_clan uuid,p_player text,p_season text,p_group text)
returns jsonb language sql stable security invoker set search_path='' as $$
  with permitted as (
    select id,clash_tag from public.cwl_clans where id=p_clan and private.cwl_is_member(id)
  ), by_group as (
    select distinct on (f.season_id,f.group_tag)
      f.season_id,f.group_tag,f.observed_at,f.first_observed_at,f.summary,f.attack_rows,f.defense_rows,
      coalesce(s.active_group=f.group_tag and s.active_season=f.season_id and s.visit_number=f.visit_number,false) as active
    from private.cwl_ranked_tournament_facts f
    join permitted c on c.id=f.clan_id and c.clash_tag=f.source_clash_tag
    left join private.cwl_ranked_player_status s using(clan_id,source_clash_tag,player_tag)
    where f.player_tag=p_player
    order by f.season_id,f.group_tag,
      (f.summary->>'phase'='finished') desc,f.observed_at desc,f.visit_number desc
  ), history as (
    select h.* from by_group h where h.group_tag<>'' or not exists(
      select 1 from by_group g where g.season_id=h.season_id and g.group_tag<>'' and g.summary->>'phase'='finished'
    )
    order by lpad(season_id,20,'0') desc,active desc,group_tag
    limit 104
  ), detail as (
    select * from by_group where season_id=p_season and group_tag=p_group
  )
  select case when exists(select 1 from permitted) then jsonb_build_object(
    'detail',(select to_jsonb(detail) from detail),
    'history',coalesce((select jsonb_agg(to_jsonb(history)-'{attack_rows,defense_rows}'::text[]) from history),'[]'::jsonb)
  ) else null end
$$;
revoke all on function public.cwl_ranked_overview(uuid,text),public.cwl_ranked_player(uuid,text,text,text) from public,anon,service_role;
grant execute on function public.cwl_ranked_overview(uuid,text),public.cwl_ranked_player(uuid,text,text,text) to authenticated;
