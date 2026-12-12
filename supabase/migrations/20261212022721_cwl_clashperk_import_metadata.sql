-- Preserve the existing authorized, atomic import and enrich only missing
-- town hall fields on independently matched ClashPerk attack rows.
create function public.cwl_import_clashperk_enriched_atomic(p_clan uuid, p_payload jsonb)
returns jsonb language plpgsql security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
  v_enriched integer;
begin
  -- This call verifies clan membership, matches old attack keys and holds
  -- the clan import transaction lock until the metadata update also commits.
  v_result := public.cwl_import_clashperk_canonical_atomic(p_clan, p_payload);

  update public.cwl_stat_attacks as saved
    set attacker_th = coalesce(saved.attacker_th, incoming.attacker_th),
        defender_th = coalesce(saved.defender_th, incoming.defender_th)
  from pg_catalog.jsonb_to_recordset(p_payload->'attacks') as incoming(
    war_key text, attacker_tag text, attack_order integer, defender_tag text,
    stars integer, destruction integer, attacker_th integer, defender_th integer
  )
  join public.cwl_stat_wars as war on war.clan_id=p_clan
    and war.war_key=incoming.war_key and war.source='import'
  where saved.clan_id=p_clan and saved.war_key=incoming.war_key
    and saved.attacker_tag=upper(incoming.attacker_tag)
    and saved.attack_order=incoming.attack_order
    and upper(saved.defender_tag)=upper(incoming.defender_tag)
    and saved.stars=incoming.stars and saved.destruction=incoming.destruction
    and (saved.attacker_th is null and incoming.attacker_th is not null
      or saved.defender_th is null and incoming.defender_th is not null);
  get diagnostics v_enriched = row_count;
  return v_result || pg_catalog.jsonb_build_object('enrichedAttacks',v_enriched);
end
$$;

revoke all on function public.cwl_import_clashperk_enriched_atomic(uuid,jsonb)
  from public, anon, authenticated;
grant execute on function public.cwl_import_clashperk_enriched_atomic(uuid,jsonb)
  to authenticated;

-- The two autonomous schedule lanes share an atomic, tenant-scoped writer.
-- The service compares a new official ending with rows observed earlier.
create function public.cwl_record_api_stat_war(
  p_clan uuid, p_war jsonb, p_attacks jsonb, p_missed jsonb
) returns text language plpgsql security invoker
set search_path = ''
as $$
declare
  prior public.cwl_stat_wars%rowtype;
  incoming public.cwl_stat_wars%rowtype;
  linked_tag text;
  cap integer;
begin
  incoming := pg_catalog.jsonb_populate_record(null::public.cwl_stat_wars, p_war);
  cap := case incoming.war_type when 'cwl' then 1 when 'normal' then 2 end;
  if cap is null or incoming.source is distinct from 'api' or
     incoming.source_clash_tag is null or incoming.war_key is null or
     incoming.team_size not between 1 and 50 or
     pg_catalog.jsonb_typeof(incoming.roster_tags) is distinct from 'array' or
     pg_catalog.jsonb_typeof(p_attacks) is distinct from 'array' or
     pg_catalog.jsonb_typeof(p_missed) is distinct from 'array' then
    raise exception 'Invalid official war snapshot' using errcode='22023';
  end if;
  if pg_catalog.jsonb_array_length(incoming.roster_tags) is distinct from incoming.team_size::integer or
     pg_catalog.jsonb_array_length(p_attacks)>incoming.team_size*cap or
     pg_catalog.jsonb_array_length(p_missed)>incoming.team_size then
    raise exception 'Invalid official war roster or attack count' using errcode='22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_clan::text,424242));
  select c.clash_tag into linked_tag from public.cwl_clans c where c.id=p_clan for share;
  if upper(linked_tag) is distinct from incoming.source_clash_tag then return 'out_of_scope'; end if;
  select * into prior from public.cwl_stat_wars
    where clan_id=p_clan and war_key=incoming.war_key for update;
  if found then
    if prior.source is distinct from 'api' or prior.war_type is distinct from incoming.war_type or
       prior.started_at is distinct from incoming.started_at or
       prior.opponent_tag is distinct from incoming.opponent_tag or
       prior.team_size is distinct from incoming.team_size or
       (prior.source_clash_tag is not null and prior.source_clash_tag is distinct from upper(linked_tag)) then
      return 'out_of_scope';
    end if;
    if prior.finalized and (prior.missed_log_complete or not coalesce(incoming.missed_log_complete,false)) then
      return 'already_final';
    end if;
  end if;

  if incoming.finalized and exists (
    select a.attacker_tag,a.attack_order,a.defender_tag,a.stars,a.destruction
    from public.cwl_stat_attacks a where a.clan_id=p_clan and a.war_key=incoming.war_key
    except
    select a.attacker_tag,a.attack_order,a.defender_tag,a.stars,a.destruction
    from pg_catalog.jsonb_to_recordset(p_attacks) as a(
      attacker_tag text, attack_order smallint, defender_tag text, stars smallint, destruction smallint
    )
  ) then return 'conflicting_attacks'; end if;

  if coalesce(incoming.missed_log_complete,false) then
    if incoming.finalized is distinct from true or exists (
      select 1 from (
        select player_tag,sum(slots) as total from (
          select a.attacker_tag as player_tag,1 as slots
            from pg_catalog.jsonb_to_recordset(p_attacks) as a(attacker_tag text)
          union all
          select m.player_tag,m.missed_count as slots
            from pg_catalog.jsonb_to_recordset(p_missed) as m(player_tag text,missed_count integer)
        ) rows group by player_tag
      ) balance full join pg_catalog.jsonb_array_elements_text(incoming.roster_tags) roster(player_tag)
        on balance.player_tag=roster.player_tag
      where balance.total is distinct from cap or roster.player_tag is null
    ) then return 'conflicting_attacks'; end if;
    if exists (
      select m.player_tag,m.missed_count from public.cwl_stat_missed m
      where m.clan_id=p_clan and m.war_key=incoming.war_key
      except
      select m.player_tag,m.missed_count from pg_catalog.jsonb_to_recordset(p_missed)
        as m(player_tag text,missed_count smallint)
    ) then return 'conflicting_attacks'; end if;
  end if;

  insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,opponent_tag,
      opponent_name,source,source_clash_tag,roster_tags,finalized,missed_log_complete)
    values(p_clan,incoming.war_key,incoming.war_type,incoming.started_at,incoming.team_size,
      incoming.opponent_tag,incoming.opponent_name,'api',incoming.source_clash_tag,
      incoming.roster_tags,false,false)
    on conflict(clan_id,war_key) do nothing;

  insert into public.cwl_stat_attacks as saved(clan_id,war_key,attacker_tag,attack_order,attacker_name,attacker_th,
      defender_tag,defender_name,defender_th,stars,destruction)
    select p_clan,incoming.war_key,a.attacker_tag,a.attack_order,a.attacker_name,a.attacker_th,
      a.defender_tag,a.defender_name,a.defender_th,a.stars,a.destruction
    from pg_catalog.jsonb_populate_recordset(null::public.cwl_stat_attacks,p_attacks) a
    on conflict(clan_id,war_key,attacker_tag,attack_order) do update
      set attacker_th=coalesce(saved.attacker_th,excluded.attacker_th),
          defender_th=coalesce(saved.defender_th,excluded.defender_th)
      where incoming.finalized
        and (saved.attacker_th is null and excluded.attacker_th is not null
          or saved.defender_th is null and excluded.defender_th is not null);

  if incoming.finalized then
    if incoming.missed_log_complete then
      insert into public.cwl_stat_missed(clan_id,war_key,player_tag,player_name,missed_count)
        select p_clan,incoming.war_key,m.player_tag,m.player_name,m.missed_count
        from pg_catalog.jsonb_populate_recordset(null::public.cwl_stat_missed,p_missed) m
        on conflict(clan_id,war_key,player_tag) do nothing;
    end if;
    update public.cwl_stat_wars w set finalized=true,missed_log_complete=incoming.missed_log_complete,
        roster_tags=incoming.roster_tags,source_clash_tag=incoming.source_clash_tag
      where w.clan_id=p_clan and w.war_key=incoming.war_key and w.source='api';
  end if;
  return 'saved';
end
$$;

revoke all on function public.cwl_record_api_stat_war(uuid,jsonb,jsonb,jsonb)
  from public, anon, authenticated;
grant execute on function public.cwl_record_api_stat_war(uuid,jsonb,jsonb,jsonb) to service_role;
