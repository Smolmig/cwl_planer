-- #269: Preserve explicitly clan-bound undated War Stats and multiweek
-- Capital Raids as content-addressed, non-additive source observations.
-- No data rewrite, new grants, canonical history or event/solver changes.
begin;
create or replace function private.cwl_cp_validate(k text,s text,t text,d jsonb,ct text)
returns void language plpgsql set search_path='' as $$
declare
 fields text; required text; f text; v jsonb; x text; n numeric;
 tag constant text:='^#[0289PYLQGRJCUV]{3,15}$';
 cp constant text:='^cp:[1-9][0-9]{0,14}$';
 dates text[]:=string_to_array(s,'/');
begin
 if k is null or s is null or t is null or jsonb_typeof(d) is distinct from 'object' or d='{}'
   or length(s)>66 or (s!~'^u:[0-9a-f]{64}$' and length(s)>32) or length(t)>16 or octet_length(d::text)>16000
   or (case when k='hit' then t!~'^[1-9][0-9]{0,2}$' or t::int>200 else t!~tag end)
 then raise exception 'Invalid evidence key'; end if;
 if s~'^u:[0-9a-f]{64}$' then
   if k not in ('war','raid') or k='raid' and (d->>'weekends')::numeric<=1
    then raise exception 'Invalid undated source'; end if;
 elsif k in ('hit','league','round','ranking','defense') then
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
  if ((d->>'stars')::int=3)<>((d->>'destruction')::numeric=100) or d->'attacker'=d->'defender' or (d->>'gained')::numeric>(d->>'stars')::numeric then raise exception 'Invalid attack'; end if;
 when 'capital' then
  required:='loot attacks'; fields:='tier raids offense defense change';
  if t<>ct then raise exception 'Wrong clan'; end if;
 when 'raid' then
  required:='loot limit bonus attacks missed participation weekends';
  if (d->>'limit')::numeric+(d->>'bonus')::numeric<>(d->>'attacks')::numeric+(d->>'missed')::numeric
    or (d->>'participation')::numeric>(d->>'weekends')::numeric
    or (d->>'limit')::numeric>5*(d->>'participation')::numeric
    or (d->>'bonus')::numeric>(d->>'participation')::numeric then raise exception 'Invalid raid totals'; end if;
 when 'member' then required:='th'; fields:='trophies role preference tier labPercent heroPercent';
 when 'season' then fields:='th donated received versusAttacks trophies endTrophies versus warStars cwlStars gold elixir dark games loot contributed';
 when 'last' then required:='wars'; fields:='lastDay';
 when 'round' then
  required:='anchor round attacks stars destruction enemyAttacks enemyStars enemyDestruction';
  if t<>ct then raise exception 'Wrong clan'; end if;
 when 'ranking' then required:='rank attacks bonusInclusiveStars damage';
 when 'defense' then fields:='trueStars defStars defDamage';
 when 'war','league' then
  required:='attacks stars three two one zero';
  fields:='th wars trueStars damage missed defenses defStars defDamage dips reaches avgPosition avgDistance avgThDistance';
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
   if (s like 'u:%' and n<>round(n,6)) or n>1e12 or n<(case when f in ('avgDistance','avgThDistance') then -50 when f='change' or k='season' and f in ('trophies','versus') then -1000000 else 0 end)
    or (f not in ('destruction','enemyDestruction','avgPosition','avgDistance','avgThDistance','labPercent','heroPercent') and n<>trunc(n))
    or f in ('labPercent','heroPercent') and n>100
    or f in ('avgPosition','avgDistance','avgThDistance') and n>50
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
create or replace function private.cwl_cp_check_links(c uuid,ct text,items jsonb)
returns void language plpgsql set search_path='' as $$
begin
  -- Undated exports are complete normalized snapshots. Verify the content
  -- address against the combined persisted state on write AND signed restore.
  if exists(
   with touched as (
    select distinct kind,scope from jsonb_to_recordset(items) i(kind text,scope text)
    where scope like 'u:%'
   ), normalized as (
    select e.kind,e.scope,e.subject,e.data,
      (select jsonb_agg(jsonb_build_array(f.key,trim_scale((f.value#>>'{}')::numeric)::text) order by f.key collate "C")
       from jsonb_each(e.data) f) fields
    from private.cwl_clashperk_evidence e join touched using(kind,scope)
    where e.clan_id=c and e.source_clash_tag=ct
   )
   select from normalized group by kind,scope
    having scope <> 'u:'||encode(sha256(convert_to(
       replace(jsonb_build_array(kind,jsonb_agg(jsonb_build_array(subject,fields) order by subject collate "C"))::text,' ',''),
       'UTF8')),'hex')
    or kind='raid' and count(distinct data->>'weekends')<>1
  ) then raise exception 'Invalid undated snapshot digest'; end if;
  if exists(select from private.cwl_clashperk_evidence e join
   (select distinct scope from jsonb_to_recordset(items) i(scope text) where scope like 'cp:%') i using(scope)
   where e.clan_id=c and e.source_clash_tag<>ct) then raise exception 'Source clan changed';end if;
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
   participants as (
    select scope,home,a player,pos,th,team_size from hits
    union all select scope,not home,b,target,target_th,team_size from hits
   ),
   ranked as (select *,row_number() over(partition by scope,home,b order by stars desc,dmg desc,ord) idx from hits),
   scores as (select scope,home,count(*) attacks,sum(stars) filter(where idx=1) stars,
     round(sum(dmg) filter(where idx=1)/max(team_size),2) damage,sum(gained) gained,count(gained) reported
     from ranked group by scope,home),
   rounds as (select scope,data from facts where kind='round')
   select from facts where team_size is null or kind<>'hit' and war_type<>'cwl'
   union all select from participants group by scope,player having count(distinct home)>1
    or count(distinct pos)>1 or count(distinct th)>1
   union all select from participants where pos is not null group by scope,home,pos having count(distinct player)>1
   union all select from participants group by scope,home having count(distinct player)>max(team_size)
   union all select from hits where pos>team_size or target>team_size or ord>team_size*(case war_type when 'cwl' then 2 else 4 end)
   union all select from hits group by scope,home,a having count(*)>case max(war_type) when 'cwl' then 1 else 2 end
   union all select from (
     select scope,a,b,stars,round(dmg) from hits where home
     except all select war_key,attacker_tag,defender_tag,stars,destruction from public.cwl_stat_attacks where clan_id=c
   ) absent
   union all select from hits h join public.cwl_stat_attacks a on a.clan_id=c and a.war_key=h.scope
    and h.home and a.attacker_tag=h.a and a.defender_tag=h.b
    where a.attacker_th<>h.th or a.defender_th<>h.target_th
   union all select from facts f where kind='defense'  and not exists(select from hits where home and scope=f.scope and a=f.subject)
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
   with linked as (select e.data->>'anchor' anchor, e.data d,w.started_at,w.opponent_tag
    from private.cwl_clashperk_evidence e join public.cwl_stat_wars w on w.clan_id=c and w.war_key=e.scope
    where e.clan_id=c and e.kind='round' and e.source_clash_tag=ct)
   select from linked group by anchor having max(started_at)-min(started_at)>=interval '10 days'
     or count(distinct opponent_tag)<>7 or count(*)<>7
     or not exists(select from private.cwl_clashperk_evidence z where z.clan_id=c and z.source_clash_tag=ct
       and z.kind='ranking' and z.scope=anchor and z.subject=ct
       and (z.data->>'attacks')::int=sum((linked.d->>'attacks')::int)
       and (z.data->>'bonusInclusiveStars')::int=sum((linked.d->>'stars')::int+
         case when row((linked.d->>'stars')::int,(linked.d->>'destruction')::numeric)>
                   row((linked.d->>'enemyStars')::int,(linked.d->>'enemyDestruction')::numeric) then 10 else 0 end))
  ) then raise exception 'Unverified CWL ranking'; end if;
  if exists(
   with totals as (select scope,sum((data->>'loot')::numeric) loot,sum((data->>'attacks')::numeric) attacks
    from private.cwl_clashperk_evidence where clan_id=c and source_clash_tag=ct and kind='raid' and data->>'weekends'='1' group by scope)
   select from totals t1 left join private.cwl_clashperk_evidence e on e.clan_id=c and e.source_clash_tag=ct
     and e.kind='capital' and (e.data->>'loot')::numeric=t1.loot and (e.data->>'attacks')::numeric=t1.attacks
    group by t1.scope having count(e.scope)<>1 or min(e.scope)<>t1.scope
  ) then raise exception 'Ambiguous weekend'; end if;
end $$;
revoke all on function private.cwl_cp_validate(text,text,text,jsonb,text) from public,anon,authenticated;
revoke all on function private.cwl_cp_check_links(uuid,text,jsonb) from public,anon,authenticated;
commit;
