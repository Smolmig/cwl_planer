-- Disposable fixture only. Stored-context read: editor only, tenant isolated, minimal fields, read-only.
begin;
insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,opponent_tag,source,source_clash_tag,finalized)
 select id,'cp:880001','cwl',now()-interval '20 days',15,'#PYLQ','import',upper(clash_tag),true from public.cwl_clans where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data)
 select id,upper(clash_tag),'hit','cp:880001','1','{"home":true,"attacker":"#QGL","defender":"#GGL","th":13,"targetTh":13,"position":1,"target":1,"gained":2,"stars":2,"destruction":80,"league":"Gold","enemyLeague":"Gold"}'::jsonb
 from public.cwl_clans where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data)
 select id,upper(clash_tag),'capital','2024-01-05',upper(clash_tag),'{"loot":1000,"attacks":30,"tier":"Gold","raids":3}'::jsonb
 from public.cwl_clans where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
-- a non-CWL hit must never be returned
insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,opponent_tag,source,source_clash_tag,finalized)
 select id,'cp:880002','normal',now()-interval '20 days',15,'#PYLR','import',upper(clash_tag),true from public.cwl_clans where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data)
 select id,upper(clash_tag),'hit','cp:880002','1','{"home":true,"attacker":"#QGL","defender":"#GGL","stars":1,"destruction":50}'::jsonb
 from public.cwl_clans where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$
declare c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; r jsonb; before bigint;
begin
 r:=public.cwl_clashperk_stored_context(c);
 if jsonb_array_length(r->'hits')<>1 or r->'hits'->0->>'war_key'<>'cp:880001' then raise exception 'Owner must see exactly the CWL hit: %',r;end if;
 if r->'hits'->0->'data' ?| array['league','enemyLeague'] then raise exception 'Unneeded fields exposed';end if;
 if jsonb_array_length(r->'capital')<>1 or (r->'capital'->0->'data') ?| array['tier','raids'] then raise exception 'Capital minimization failed: %',r;end if;
 select count(*) into before from private.cwl_clashperk_evidence;
 perform public.cwl_clashperk_stored_context(c);
 if (select count(*) from private.cwl_clashperk_evidence)<>before then raise exception 'Read changed data';end if;
 perform set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
 begin perform public.cwl_clashperk_stored_context(c);raise exception 'Viewer read';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
 begin perform public.cwl_clashperk_stored_context(c);raise exception 'Foreign tenant read';exception when insufficient_privilege then null;end;
 begin perform public.cwl_clashperk_stored_context(null);raise exception 'Unknown clan';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform public.cwl_clashperk_stored_context('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');raise exception 'Anon executed';
 exception when insufficient_privilege then null;end;
end $$;
rollback;
select 'stored context: owner-only, tenant-isolated, minimal, read-only: verified' as result;
