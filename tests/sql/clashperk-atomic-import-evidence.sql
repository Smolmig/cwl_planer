-- Only on the disposable ClashPerk tenant fixture. Roll back even positive cases.
begin;
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$
declare
 c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 tag text:=(select clash_tag from public.cwl_clans where id=c);
 p jsonb:=jsonb_build_object('clanTag',tag,'wars','[]'::jsonb,'attacks','[]'::jsonb,'missed','[]'::jsonb,
 'facts','[{"kind":"season","scope":"2024-01-01/2024-02-01","subject":"#QGL","data":{"games":0}}]'::jsonb);
 q jsonb; r jsonb; rev text; bad jsonb;
begin
 if has_table_privilege('authenticated','private.cwl_clashperk_evidence','INSERT')
 or has_function_privilege('anon','public.cwl_clashperk_batch(uuid,jsonb,text)','execute')
 or not (select relrowsecurity from pg_class where oid='private.cwl_clashperk_evidence'::regclass)
 then raise exception 'Unsafe grants'; end if;
 r:=public.cwl_clashperk_batch(c,p);rev:=r->>'revision';
 if r->>'added'<>'1' or exists(select from private.cwl_clashperk_evidence) then raise exception 'Preview wrote data';end if;
 begin
  perform public.cwl_clashperk_batch(c,jsonb_set(p,'{facts,0,data,games}','42'),rev);
  raise exception 'Changed valid fact accepted';
 exception when serialization_failure then null;end;
 if exists(select from private.cwl_clashperk_evidence) then raise exception 'Changed preview wrote';end if;
 perform public.cwl_clashperk_batch(c,p,rev);
 begin
  perform public.cwl_clashperk_batch(c,p,rev); raise exception 'Stale write';
 exception when serialization_failure then null;end;
 r:=public.cwl_clashperk_batch(c,p);
 if r->>'identical'<>'1' then raise exception 'Retry'; end if;
 q:=jsonb_set(p,'{facts,0,data,loot}','12');
 if public.cwl_clashperk_batch(c,q)->>'enriched'<>'1' then raise exception 'Sparse metadata'; end if;
 perform public.cwl_clashperk_batch(c,q,public.cwl_clashperk_batch(c,q)->>'revision');
 rev:=public.cwl_clashperk_batch(c,p)->>'revision';
 foreach bad in array array[
  jsonb_set(p,'{clanTag}','"#GGP"'),
  jsonb_set(p,'{facts,0,data,games}','1'),
  jsonb_set(p,'{facts,0,data,games}','null'),
  jsonb_set(p,'{facts,0,data,discord}','123'),
  jsonb_set(p,'{facts,0,kind}','"unknown"'),
  jsonb_set(p,'{facts,0,scope}','"2099-01-01/2099-02-01"'),
  jsonb_set(p,'{facts,1}',p->'facts'->0),
  jsonb_set(p,'{facts}','[{"kind":"raid","scope":"2024-01-05","subject":"#QGL","data":{"limit":5,"bonus":1,"attacks":6,"missed":0,"weekends":1,"loot":12,"participation":1}}]')
 ] loop
  begin
   perform public.cwl_clashperk_batch(c,bad,public.cwl_clashperk_batch(c,bad)->>'revision');
   raise exception 'Invalid input accepted' using errcode='ZX001';
  exception when others then if sqlstate='ZX001' then raise;end if;end;
 end loop;
 q:=p||'{"wars":[{"war_key":"cp:990001","war_type":"normal","started_at":"2024-01-01T10:00:00Z","team_size":5,"opponent_tag":"#QQL","opponent_name":"Synthetic"}],
 "attacks":[{"war_key":"cp:990001","attacker_tag":"#QGL","defender_tag":"#GGL","attack_order":1,"stars":2,"destruction":80}],
 "facts":[{"kind":"hit","scope":"cp:990001","subject":"1","data":{"attacker":"#QGL","defender":"#GGL","home":true,"stars":2,"destruction":80}}]}'::jsonb;
 rev:=public.cwl_clashperk_batch(c,q)->>'revision';
 foreach bad in array array[
  jsonb_set(q,'{wars,0,opponent_name}','"Changed"'),
  jsonb_set(q,'{attacks,0,attacker_name}','"Changed"'),
  jsonb_set(q,'{missed}','[{"war_key":"cp:990001","player_tag":"#GGY","missed_count":1}]')
 ] loop
  begin
   perform public.cwl_clashperk_batch(c,bad,rev);
   raise exception 'Batch substitution';
  exception when serialization_failure then null;end;
 end loop;
 bad:=jsonb_set(q,'{facts,0,data,stars}','1');
 begin
  perform public.cwl_clashperk_batch(c,bad,public.cwl_clashperk_batch(c,bad)->>'revision');
  raise exception 'Forged own hit accepted' using errcode='ZX001';
 exception when raise_exception then if sqlerrm<>'Unverified war evidence' then raise; end if;end;
 if exists(select from public.cwl_stat_wars where war_key='cp:990001') then raise exception 'Partial write';end if;
 perform public.cwl_clashperk_batch(c,q,rev);
 if not exists(select from private.cwl_clashperk_war_observations where scope='cp:990001'
     and enemy_attacks is null and enemy_stars is null and source_result is null and damage=16)
 then raise exception 'Missing enemy treated as zero';end if;
 -- Add only the opposing attack without touching the saved own attack.
 q:=jsonb_set(p,'{facts}','[{"kind":"hit","scope":"cp:990001","subject":"2","data":{"attacker":"#GGL","defender":"#QGL","home":false,"stars":3,"destruction":100}}]');
 perform public.cwl_clashperk_batch(c,q,public.cwl_clashperk_batch(c,q)->>'revision');
 if (select count(*) from public.cwl_stat_attacks where war_key='cp:990001')<>1
  or (select count(*) from private.cwl_clashperk_evidence where scope='cp:990001')<>2 then raise exception 'Direction';end if;
 if not exists(select from private.cwl_clashperk_war_observations where scope='cp:990001'
    and enemy_attacks=1 and enemy_stars=3 and source_result is null and enemy_damage=20)
 then raise exception 'Incomplete war treated as final';end if;
 perform set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
 if exists(select from private.cwl_clashperk_evidence) then raise exception 'Viewer read';end if;
 begin perform public.cwl_clashperk_batch(c,p);raise exception 'Viewer preview';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
 begin perform public.cwl_clashperk_batch(c,p,rev);raise exception 'Foreign tenant';exception when insufficient_privilege then null;end;
end $$;
rollback;

-- Complete synthetic CWL capacity on both sides, best destruction breaks the tie.
begin;
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';p jsonb;
begin
 p:='{"wars":[{"war_key":"cp:990002","war_type":"cwl","started_at":"2024-03-03T10:00:00Z","team_size":1,"opponent_tag":"#QQL","opponent_name":"Synthetic"}],
 "attacks":[{"war_key":"cp:990002","attacker_tag":"#QGL","defender_tag":"#GGL","attack_order":1,"stars":2,"destruction":80}],"missed":[],
 "facts":[{"kind":"hit","scope":"cp:990002","subject":"1","data":{"attacker":"#QGL","defender":"#GGL","home":true,"stars":2,"gained":2,"destruction":80}},
 {"kind":"hit","scope":"cp:990002","subject":"2","data":{"attacker":"#GGL","defender":"#QGL","home":false,"stars":2,"gained":2,"destruction":70}}]}'::jsonb
  ||jsonb_build_object('clanTag',(select clash_tag from public.cwl_clans where id=c));
 perform public.cwl_clashperk_batch(c,p,public.cwl_clashperk_batch(c,p)->>'revision');
 if not exists(select from private.cwl_clashperk_war_observations where scope='cp:990002'
   and source_result='win' and basis='reconstructed' and complete_slots)
 then raise exception 'Unverified tiebreaker';end if;
end $$;
rollback;
