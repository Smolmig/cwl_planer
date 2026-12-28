-- Disposable RPC load probe, 100 synthetic wars. No fixture changes survive.
begin;
set local statement_timeout='8s';
do $$ begin
 if to_regprocedure('cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()') is null then raise exception 'Wrong project';end if;
 perform set_config('request.jwt.claim.sub',(select id::text from auth.users where email='vize@cwl.example.invalid'),true);
end $$;
set local role authenticated;
do $$
declare c uuid:='00000000-0000-4000-8000-000000000001'; p jsonb; rev text;
begin
 with wars as (select 'cp:'||(800000+i) k, i from generate_series(1,100) i),
 hits as (select k,n,'#Q'||translate(lpad(n::text,3,'0'),'0123456789','0289PYLQGR') a from wars cross join generate_series(1,25) n)
 select jsonb_build_object('clanTag','#000002','missed','[]'::jsonb,
 'wars',(select jsonb_agg(jsonb_build_object('war_key',k,'war_type','normal','started_at',to_char(date '2024-01-01'+2*i,'YYYY-MM-DD')||'T10:00:00Z','team_size',25,'opponent_tag','#QQL','opponent_name','Test') order by k) from wars),
 'attacks',(select jsonb_agg(jsonb_build_object('war_key',k,'attacker_tag',a,'defender_tag','#GGL','attack_order',1,'stars',2,'destruction',80) order by k,n) from hits),
 'facts',(select jsonb_agg(jsonb_build_object('kind','hit','scope',k,'subject',n::text,'data',jsonb_build_object('attacker',a,'defender','#GGL','home',true,'stars',2,'destruction',80)) order by k,n) from hits))
 into p;
 rev:=public.cwl_clashperk_batch(c,p)->>'revision';
 perform public.cwl_clashperk_batch(c,p,rev);
 if (select count(*) from private.cwl_clashperk_evidence where clan_id=c and kind='hit')<>2500 then raise exception 'Unexpected totals';end if;
end $$;
select count(*) as hits,clock_timestamp()-transaction_timestamp() as elapsed from private.cwl_clashperk_evidence where kind='hit';
rollback;
