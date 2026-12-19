-- Disposable fixture only. A historical import must change NOTHING except its own imported cp:* wars/evidence:
-- not other clans, not API (collector/live) wars, not any other clan-scoped table (planning, grind, profiles, ...).
begin;
create temp table iso_before(t text primary key,d text);
create temp table iso_after(t text primary key,d text);
create function pg_temp.iso_snapshot(into_table text) returns void language plpgsql as $$
declare r record; q text; v text;
begin
 for r in select c.table_schema,c.table_name from information_schema.columns c
   join information_schema.tables t using(table_schema,table_name)
   where c.table_schema in('public','private') and c.column_name='clan_id' and t.table_type='BASE TABLE' order by 1,2 loop
  q:=format('select coalesce(md5(string_agg(x::text,%L order by x::text)),%L) from %I.%I x',E'\n','-',r.table_schema,r.table_name);
  -- The importer legitimately writes only these rows of the target clan.
  if r.table_name in('cwl_stat_wars','cwl_stat_attacks','cwl_stat_missed') then
   q:=q||format(' where not (x.clan_id=%L and x.war_key like %L)','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cp:%');
  elsif r.table_name like 'cwl_clashperk%' then
   q:=q||format(' where x.clan_id<>%L','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  end if;
  execute q into v;
  execute format('insert into %I values(%L,%L)',into_table,r.table_schema||'.'||r.table_name,v);
 end loop;
end $$;
-- Pre-existing real API (collector) war of the target clan and a war of the foreign clan.
insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,opponent_tag,source,source_clash_tag,finalized)
 select id,'api:iso1','normal',now()-interval '20 days',15,'#QQQ','api',upper(clash_tag),true from public.cwl_clans where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select pg_temp.iso_snapshot('iso_before');
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$
declare c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; ct text:=(select upper(clash_tag) from public.cwl_clans where id=c);
 p jsonb; r jsonb;
begin
 -- A real import through the public RPC: one CWL war with its own attack, both attack-log hits (evidence).
 p:='{"wars":[{"war_key":"cp:990002","war_type":"cwl","started_at":"2024-03-03T10:00:00Z","team_size":1,"opponent_tag":"#QQL","opponent_name":"Synthetic"}],
 "attacks":[{"war_key":"cp:990002","attacker_tag":"#QGL","defender_tag":"#GGL","attack_order":1,"stars":2,"destruction":80}],"missed":[],
 "facts":[{"kind":"hit","scope":"cp:990002","subject":"1","data":{"attacker":"#QGL","defender":"#GGL","home":true,"stars":2,"gained":2,"destruction":80}},
 {"kind":"hit","scope":"cp:990002","subject":"2","data":{"attacker":"#GGL","defender":"#QGL","home":false,"stars":2,"gained":2,"destruction":70}}]}'::jsonb
  ||jsonb_build_object('clanTag',ct);
 r:=public.cwl_clashperk_batch(c,p);
 perform public.cwl_clashperk_batch(c,p,r->>'revision');
end $$;
reset role;
do $$ begin
 if not exists(select from public.cwl_stat_wars where war_key='cp:990002') or not exists(select from public.cwl_stat_wars where war_key='api:iso1')
  then raise exception 'Import did not run or API war lost';end if;
end $$;
select pg_temp.iso_snapshot('iso_after');
do $$ begin
 if exists(select from iso_before b full join iso_after a using(t) where b.d is distinct from a.d) then
  raise exception 'Import changed foreign data: %',(select string_agg(t,', ') from iso_before b full join iso_after a using(t) where b.d is distinct from a.d);
 end if;
 if (select count(*) from iso_before)<5 then raise exception 'Isolation snapshot covers too few tables';end if;
end $$;
rollback;
select 'import isolation: other clans, API wars and unrelated clan tables unchanged' as result;
