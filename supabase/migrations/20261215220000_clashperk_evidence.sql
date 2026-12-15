-- #269/#468. Supplemental source observations only. Never feed event/plan counters.
begin;
create table private.cwl_clashperk_evidence (
 clan_id uuid not null references public.cwl_clans(id) on delete cascade,
 source_clash_tag text not null,
 kind text not null, scope text not null, subject text not null,
 data jsonb not null, recorded_at timestamptz not null default transaction_timestamp(),
 primary key (clan_id,source_clash_tag,kind,scope,subject)
);
alter table private.cwl_clashperk_evidence enable row level security;
revoke all on private.cwl_clashperk_evidence from public,anon,authenticated;
grant select on private.cwl_clashperk_evidence to authenticated;
create policy cp_editor_read on private.cwl_clashperk_evidence for select to authenticated
 using (private.cwl_can_edit(clan_id) and exists(select from public.cwl_clans c
   where c.id=clan_id and upper(c.clash_tag)=source_clash_tag));

-- Strict source-specific keys. A missing measurement is absent, never coerced to zero.
create function private.cwl_cp_validate(k text,s text,t text,d jsonb,ct text)
returns void language plpgsql set search_path='' as $$
declare
 fields text; required text; f text; v jsonb; x text; n numeric;
 tag constant text:='^#[0289PYLQGRJCUV]{3,15}$';
 cp constant text:='^cp:[1-9][0-9]{0,14}$';
 dates text[]:=string_to_array(s,'/');
begin
 if k is null or s is null or t is null or jsonb_typeof(d) is distinct from 'object' or d='{}'
   or length(s)>32 or length(t)>16 or octet_length(d::text)>16000
   or (case when k='hit' then t!~'^[1-9][0-9]{0,2}$' or t::int>200 else t!~tag end)
 then raise exception 'Invalid evidence key'; end if;
 if k in ('hit','league','round','ranking','defense') then
   if s!~cp then raise exception 'Invalid source war'; end if;
 else
   if dates[1]!~'^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' or dates[1]::date>current_date then
    raise exception 'Invalid observation date'; end if;
   if k in ('war','last','season') then
    if s!~'^20[0-9]{2}-[0-9]{2}-[0-9]{2}/20[0-9]{2}-[0-9]{2}-[0-9]{2}$' and k='season'
      or k<>'season' and s!~'^20[0-9]{2}-[0-9]{2}-[0-9]{2}/20[0-9]{2}-[0-9]{2}-[0-9]{2}/(cw|alle)$'
      or dates[2]::date not between dates[1]::date and current_date
      or k='season' and dates[2]::date-dates[1]::date not between 1 and 42
     then raise exception 'Invalid period'; end if;
   elsif k='raid' and d->>'weekends'<>'1' then
    if s<>dates[1]||'/'||(d->>'weekends') then raise exception 'Invalid observation'; end if;
   elsif s<>dates[1] or k in ('capital','raid') and
     (extract(isodow from s::date)<>5 or s::date+4>current_date)
    then raise exception 'Invalid snapshot or weekend'; end if;
 end if;
 case k
 when 'hit' then
  required:='home attacker defender stars destruction';
  fields:='th targetTh position target gained league enemyLeague';
  if d->'attacker'=d->'defender' or (d->>'gained')::numeric>(d->>'stars')::numeric then raise exception 'Invalid attack'; end if;
 when 'capital' then
  required:='loot attacks'; fields:='tier raids offense defense change';
  if t<>ct then raise exception 'Wrong clan'; end if;
 when 'raid' then
  required:='loot limit bonus attacks missed participation weekends';
  if (d->>'limit')::numeric+(d->>'bonus')::numeric<>(d->>'attacks')::numeric+(d->>'missed')::numeric
    or (d->>'participation')::numeric>(d->>'weekends')::numeric
    or (d->>'limit')::numeric>5*(d->>'participation')::numeric
    or (d->>'bonus')::numeric>(d->>'participation')::numeric then raise exception 'Invalid raid totals'; end if;
 when 'member' then required:='th'; fields:='trophies role preference tier';
 when 'season' then fields:='th donated received versusAttacks trophies endTrophies versus warStars cwlStars gold elixir dark games loot contributed';
 when 'last' then required:='wars'; fields:='lastDay';
 when 'round' then
  required:='anchor round attacks stars destruction enemyAttacks enemyStars enemyDestruction';
  if t<>ct then raise exception 'Wrong clan'; end if;
 when 'ranking' then required:='rank attacks bonusInclusiveStars damage';
 when 'defense' then fields:='trueStars defStars defDamage';
 when 'war','league' then
  required:='attacks stars three two one zero';
  fields:='th wars trueStars damage missed defenses defStars defDamage dips reaches';
  if (d->>'attacks')::numeric<>(d->>'three')::numeric+(d->>'two')::numeric+(d->>'one')::numeric+(d->>'zero')::numeric
   or (d->>'stars')::numeric<>3*(d->>'three')::numeric+2*(d->>'two')::numeric+(d->>'one')::numeric
   then raise exception 'Invalid aggregate'; end if;
 else raise exception 'Unknown source';
 end case;
 if required is not null and not (d ?& string_to_array(required,' ')) then raise exception 'Missing fields'; end if;
 for f,v in select * from jsonb_each(d) loop
  x:=v#>>'{}';
  if k='member' and f~'^(level|achievement):[A-Za-z][A-Za-z0-9 .’''()-]{0,59}$' and f!~*'discord|username|:id$' then null;
  elsif not f=any(string_to_array(concat_ws(' ',required,fields),' ')) then raise exception 'Unknown metric'; end if;
  if x is null then raise exception 'Missing value'; end if;
  if f='home' then
   if jsonb_typeof(v)<>'boolean' then raise exception 'Invalid side'; end if;
  elsif f in ('attacker','defender','anchor','lastDay','tier','role','preference') or
        f in ('league','enemyLeague') and jsonb_typeof(v)='string' then
   if jsonb_typeof(v)<>'string' or not (case
    when f in ('attacker','defender') then x~tag
    when f='anchor' then x~cp
    when f='role' then x in ('Co','Lead','Mem','Eld')
    when f='preference' then x in ('in','out')
    when f='lastDay' then x~'^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' and x::date between dates[1]::date and dates[2]::date and (d->>'wars')::int>0
    else x~'^[A-Za-z][A-Za-z0-9 ]{0,47}$' end)
   then raise exception 'Invalid metadata'; end if;
  else
   if jsonb_typeof(v)<>'number' then raise exception 'Expected numeric metric'; end if;
   n:=x::numeric;
   if n>1e12 or n<(case when f='change' or k='season' and f in ('trophies','versus') then -1000000 else 0 end)
    or (f not in ('destruction','enemyDestruction') and n<>trunc(n))
    or f in ('th','targetTh') and n not between 1 and 30
    or f in ('position','target') and n not between 1 and 50
    or f like 'level:%' and n>300
    or f='round' and n not between 1 and 7 or f='rank' and n not between 1 and 8
    or f='weekends' and n not between 1 and 52
    or f in ('destruction','enemyDestruction') and n>100
    or k='hit' and (f in ('gained','stars') and n>3 or f in ('league','enemyLeague') and n>100)
    or k='defense' and (f in ('trueStars','defStars') and n>3 or f='defDamage' and n>100)
   then raise exception 'Metric outside domain'; end if;
  end if;
 end loop;
end $$;
revoke all on function private.cwl_cp_validate(text,text,text,jsonb,text) from public,anon,authenticated;

-- Kept outside PostgREST. Recheck the tenant even on a direct SQL call.
create function private.cwl_cp_store(c uuid,ct text,items jsonb,expected text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 rev text; item jsonb; k text; s text; t text; d jsonb; old jsonb;
 added int:=0; enriched int:=0; same int:=0; clashes int:=0;
begin
 if auth.uid() is null or not coalesce(private.cwl_can_edit(c),false) or ct!~'^#[0289PYLQGRJCUV]{3,15}$'
   or not exists(select from public.cwl_clans where id=c and upper(clash_tag)=ct for share)
 then raise exception 'Clan access denied' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(c::text,424242));
 if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)>20000 or octet_length(items::text)>9000000
  or exists(select from jsonb_to_recordset(items) r(kind text,scope text,subject text) group by 1+0,kind,scope,subject having count(*)>1)
 then raise exception 'Invalid batch'; end if;
 select encode(sha256(convert_to(coalesce(string_agg(md5(row(kind,scope,subject,data)::text),'' order by kind,scope,subject),''),'UTF8')),'hex')
 into rev from private.cwl_clashperk_evidence where clan_id=c and source_clash_tag=ct;
 if expected is not null and rev<>expected then raise exception 'Stale preview' using errcode='40001'; end if;
 for item in select value from jsonb_array_elements(items) loop
  if item-array['kind','scope','subject','data']<>'{}' or jsonb_typeof(item->'subject') is distinct from 'string' then raise exception 'Invalid keys'; end if;
  k:=item->>'kind';s:=item->>'scope';t:=item->>'subject';d:=item->'data';
  perform private.cwl_cp_validate(k,s,t,d,ct);
  select data into old from private.cwl_clashperk_evidence
   where clan_id=c and source_clash_tag=ct and kind=k and scope=s and subject=t;
  if old is null then added:=added+1;
  elsif old @> d then same:=same+1;continue;
  elsif old||d=d||old then enriched:=enriched+1;
  else clashes:=clashes+1;continue;end if;
  if expected is not null then
   insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data)
    values(c,ct,k,s,t,d) on conflict(clan_id,source_clash_tag,kind,scope,subject)
    do update set data=old||excluded.data;
  end if;
 end loop;
 if expected is not null then
  if clashes>0 then raise exception 'Conflicting evidence'; end if;
  -- Validate the combined state, including pre-existing evidence, before commit.
  if exists(
   with touched as (select distinct scope from jsonb_to_recordset(items) i(kind text,scope text)
     where kind in ('hit','round','ranking','defense','league')),
   facts as materialized (select e.*,w.team_size,w.war_type from private.cwl_clashperk_evidence e
    join touched using(scope) left join public.cwl_stat_wars w on w.clan_id=c and w.source='import'
     and w.war_key=e.scope and (w.source_clash_tag is null or w.source_clash_tag=ct)
     and w.started_at<=now()-interval '3 days'
    where e.clan_id=c and e.source_clash_tag=ct),
   hits as materialized (select scope,team_size,war_type,subject::int ord,(data->>'home')::boolean home,
    data->>'attacker' a,data->>'defender' b,(data->>'stars')::int stars,(data->>'destruction')::numeric dmg,
    (data->>'gained')::int gained,(data->>'position')::int pos,(data->>'target')::int target,
    (data->>'th')::int th,(data->>'targetTh')::int target_th
    from facts where kind='hit'),
   ranked as (select *,row_number() over(partition by scope,home,b order by stars desc,dmg desc,ord) idx from hits),
   scores as (select scope,home,count(*) attacks,sum(stars) filter(where idx=1) stars,
     round(sum(dmg) filter(where idx=1)/max(team_size),2) damage,sum(gained) gained,count(gained) reported
     from ranked group by scope,home),
   rounds as (select scope,data from facts where kind='round')
   select from facts where team_size is null or kind<>'hit' and war_type<>'cwl'
   union all select from hits where pos>team_size or target>team_size or ord>team_size*(case war_type when 'cwl' then 2 else 4 end)
   union all select from hits group by scope,home,a having count(*)>case max(war_type) when 'cwl' then 1 else 2 end
   union all select from hits group by scope,home having count(distinct b)>max(team_size) or count(distinct a)>max(team_size)
   union all select from (
     select scope,a,b,stars,round(dmg) from hits where home
     except all select war_key,attacker_tag,defender_tag,stars,destruction from public.cwl_stat_attacks where clan_id=c
   ) absent
   union all select from facts f where kind='defense' and not exists(select from hits where home and scope=f.scope and a=f.subject)
   union all select from rounds r cross join (values(true),(false)) side(own)
    left join scores z on z.scope=r.scope and z.home=own
    where z.attacks is null or z.reported<>z.attacks or z.stars<>z.gained
     or z.attacks<>(r.data->>case when own then 'attacks' else 'enemyAttacks' end)::int
     or z.stars<>(r.data->>case when own then 'stars' else 'enemyStars' end)::int
     or z.damage<>(r.data->>case when own then 'destruction' else 'enemyDestruction' end)::numeric
   union all select from facts f where f.kind in ('ranking','league','round','defense') and not exists(
     select from private.cwl_clashperk_evidence r where r.clan_id=c and r.source_clash_tag=ct and r.kind='round'
     and r.data->>'anchor'=case when f.kind in ('ranking','league') then f.scope else
      (select data->>'anchor' from rounds where scope=f.scope) end
     group by r.data->>'anchor' having count(*)=7 and count(distinct r.data->>'round')=7
       and bool_or(r.data->>'round'='1' and r.scope=r.data->>'anchor'))
  ) then raise exception 'Unverified war evidence'; end if;
  if exists(
   with totals as (select scope,sum((data->>'loot')::numeric) loot,sum((data->>'attacks')::numeric) attacks
    from private.cwl_clashperk_evidence where clan_id=c and source_clash_tag=ct and kind='raid' and data->>'weekends'='1' group by scope)
   select from totals t1 left join private.cwl_clashperk_evidence e on e.clan_id=c and e.source_clash_tag=ct
     and e.kind='capital' and (e.data->>'loot')::numeric=t1.loot and (e.data->>'attacks')::numeric=t1.attacks
    group by t1.scope having count(e.scope)<>1 or min(e.scope)<>t1.scope
  ) then raise exception 'Ambiguous weekend'; end if;
 end if;
 return jsonb_build_object('revision',rev,'added',added,'enriched',enriched,'identical',same,'conflicts',clashes);
end $$;
revoke all on function private.cwl_cp_store(uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function private.cwl_cp_store(uuid,text,jsonb,text) to authenticated;

-- One write transaction. The canonical importer still runs as the actual authenticated caller.
create function public.cwl_clashperk_batch(p_clan uuid,p_payload jsonb,p_revision text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 ct text:=p_payload->>'clanTag'; result jsonb; review jsonb; state text;
begin
 if auth.uid() is null or not coalesce(private.cwl_can_edit(p_clan),false)
  or not exists(select from public.cwl_clans where id=p_clan and upper(clash_tag)=ct)
 then raise exception 'Not authorized' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_clan::text,424242));
 if p_payload-array['clanTag','wars','attacks','missed','facts']<>'{}' or octet_length(p_payload::text)>9000000
  or jsonb_typeof(p_payload->'wars') is distinct from 'array'
  or jsonb_typeof(p_payload->'attacks') is distinct from 'array'
  or jsonb_typeof(p_payload->'missed') is distinct from 'array'
 then raise exception 'Invalid import'; end if;
 select md5(coalesce(string_agg(h,'' order by h),'')) into state from (
  select md5(w::text) h from public.cwl_stat_wars w where clan_id=p_clan
  union all select md5(a::text) from public.cwl_stat_attacks a where clan_id=p_clan
  union all select md5(m::text) from public.cwl_stat_missed m where clan_id=p_clan
 ) hashes;
 if p_revision is null then
  review:=private.cwl_cp_store(p_clan,ct,p_payload->'facts',null);
  return review||jsonb_build_object('revision',state||(review->>'revision'));
 end if;
 if left(p_revision,32)<>state then raise exception 'Stale preview' using errcode='40001'; end if;
 if jsonb_array_length(p_payload->'wars')>0 then
  result:=public.cwl_import_clashperk_enriched_atomic(p_clan,p_payload-'facts');
 elsif p_payload->'attacks'='[]' and p_payload->'missed'='[]' then
  result:='{"inserted":0,"extended":0,"attacks":0,"missed":0,"skippedApi":0}'::jsonb;
 else raise exception 'War identity missing'; end if;
 review:=private.cwl_cp_store(p_clan,ct,p_payload->'facts',substr(p_revision,33));
 return result||jsonb_build_object('evidence',review);
end $$;
revoke all on function public.cwl_clashperk_batch(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.cwl_clashperk_batch(uuid,jsonb,text) to authenticated;
commit;
