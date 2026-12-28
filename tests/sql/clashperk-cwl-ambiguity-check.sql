-- Disposable fixture only. Full 7-round CWL group stored once; a second indistinguishable imported war
-- makes any further round evidence for the group fail on the SERVER, even from a modified client.
begin;
do $$
declare c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; ct text; i int; opp text[]:=array['#GGP','#GGY','#GGL','#GGQ','#GGG','#GGR','#GGJ'];
begin
 select upper(clash_tag) into ct from public.cwl_clans where id=c;
 for i in 1..7 loop
  insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,opponent_tag,source,source_clash_tag,finalized)
   values(c,'cp:'||(9000+i),'cwl',now()-interval '30 days'+(i||' days')::interval,1,opp[i],'import',ct,true);
  insert into public.cwl_stat_attacks(clan_id,war_key,attacker_tag,attack_order,attacker_name,attacker_th,defender_tag,defender_th,stars,destruction)
   values(c,'cp:'||(9000+i),'#QGL',1,'A',15,'#LYQ',15,3,100);
 end loop;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$
declare c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; ct text:=(select upper(clash_tag) from public.cwl_clans where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
 facts jsonb:='[]'::jsonb; i int; p jsonb; r jsonb;
begin
 for i in 1..7 loop
  facts:=facts||jsonb_build_array(
   jsonb_build_object('kind','hit','scope','cp:'||(9000+i),'subject','1','data','{"home":true,"attacker":"#QGL","defender":"#LYQ","th":15,"targetTh":15,"position":1,"target":1,"gained":3,"stars":3,"destruction":100}'::jsonb),
   jsonb_build_object('kind','hit','scope','cp:'||(9000+i),'subject','2','data','{"home":false,"attacker":"#LYQ","defender":"#QGL","th":15,"targetTh":15,"position":1,"target":1,"gained":2,"stars":2,"destruction":80}'::jsonb),
   jsonb_build_object('kind','round','scope','cp:'||(9000+i),'subject',ct,'data',jsonb_build_object('anchor','cp:9001','round',i,'attacks',1,'stars',3,'destruction',100,'enemyAttacks',1,'enemyStars',2,'enemyDestruction',80)));
 end loop;
 facts:=facts||jsonb_build_array(jsonb_build_object('kind','ranking','scope','cp:9001','subject',ct,'data','{"rank":1,"attacks":7,"bonusInclusiveStars":91,"damage":700}'::jsonb));
 p:=jsonb_build_object('clanTag',ct,'wars','[]'::jsonb,'attacks','[]'::jsonb,'missed','[]'::jsonb,'facts',facts);
 -- 1. A unique, complete group is accepted and repeats identically.
 r:=public.cwl_clashperk_batch(c,p);
 perform public.cwl_clashperk_batch(c,p,r->>'revision');
 if (select count(*) from private.cwl_clashperk_evidence where kind='round')<>7 then raise exception 'Unique CWL group not stored';end if;
 if public.cwl_clashperk_batch(c,p)->>'identical'<>jsonb_array_length(facts)::text then raise exception 'Repeat not identical';end if;
end $$;
reset role;
-- 2. An indistinguishable second imported war (same opponent, size and own attacks) appears afterwards.
insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,opponent_tag,source,source_clash_tag,finalized)
 select id,'cp:9101','cwl',now()-interval '60 days',1,'#GGP','import',upper(clash_tag),true from public.cwl_clans where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
insert into public.cwl_stat_attacks(clan_id,war_key,attacker_tag,attack_order,attacker_name,attacker_th,defender_tag,defender_th,stars,destruction)
 values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cp:9101','#QGL',1,'A',15,'#LYQ',15,3,100);
-- The twin carries its own attack-log evidence with the SAME roster position/target: indistinguishable.
insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data)
 select id,upper(clash_tag),'hit','cp:9101','1','{"home":true,"attacker":"#QGL","defender":"#LYQ","th":15,"targetTh":15,"position":1,"target":1,"gained":3,"stars":3,"destruction":100}'
 from public.cwl_clans where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$
declare c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; ct text:=(select upper(clash_tag) from public.cwl_clans where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); q jsonb; rev text;
begin
 -- The same group evidence, replayed or enriched after the ambiguity arose, is rejected at commit.
 q:=jsonb_build_object('clanTag',ct,'wars','[]'::jsonb,'attacks','[]'::jsonb,'missed','[]'::jsonb,
  'facts',jsonb_build_array(jsonb_build_object('kind','round','scope','cp:9001','subject',ct,
   'data',jsonb_build_object('anchor','cp:9001','round',1,'attacks',1,'stars',3,'destruction',100,'enemyAttacks',1,'enemyStars',2,'enemyDestruction',80,'dummy',1))));
 -- unknown metric is rejected earlier; use a valid sparse enrichment instead: same values, must still hit the rule.
 q:=jsonb_set(q,'{facts,0,data}','{"anchor":"cp:9001","round":1,"attacks":1,"stars":3,"destruction":100,"enemyAttacks":1,"enemyStars":2,"enemyDestruction":80}'::jsonb);
 rev:=public.cwl_clashperk_batch(c,q)->>'revision';
 begin
  perform public.cwl_clashperk_batch(c,q,rev);
  raise exception 'Ambiguous CWL match accepted';
 exception when raise_exception then if sqlerrm<>'Ambiguous CWL match' then raise;end if;end;
 -- 3. Import/restore consistency: a later HITS-ONLY batch (no round fact) must not leave a stored round
 -- ambiguous either, because a full restore re-checks every stored round and would reject that state.
 q:=jsonb_build_object('clanTag',ct,'wars','[]'::jsonb,'attacks','[]'::jsonb,'missed','[]'::jsonb,
  'facts',jsonb_build_array(jsonb_build_object('kind','hit','scope','cp:9002','subject','1',
   'data','{"home":true,"attacker":"#QGL","defender":"#LYQ","th":15,"targetTh":15,"position":1,"target":1,"gained":3,"stars":3,"destruction":100}'::jsonb)));
 rev:=public.cwl_clashperk_batch(c,q)->>'revision';
 begin
  perform public.cwl_clashperk_batch(c,q,rev);
  raise exception 'Hits-only batch accepted with ambiguous stored round';
 exception when raise_exception then if sqlerrm<>'Ambiguous CWL match' then raise;end if;end;
end $$;
reset role;
-- 4. Negative control (no unnecessary lock): the same war with a DIFFERENT roster position in its attack log
-- is distinguishable by the client fingerprint, so the server must accept the unchanged group again.
update private.cwl_clashperk_evidence set data=jsonb_set(data,'{position}','2') where scope='cp:9101' and kind='hit';
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$
declare c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; ct text:=(select upper(clash_tag) from public.cwl_clans where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); q jsonb; rev text;
begin
 q:=jsonb_build_object('clanTag',ct,'wars','[]'::jsonb,'attacks','[]'::jsonb,'missed','[]'::jsonb,
  'facts',jsonb_build_array(jsonb_build_object('kind','round','scope','cp:9001','subject',ct,
   'data','{"anchor":"cp:9001","round":1,"attacks":1,"stars":3,"destruction":100,"enemyAttacks":1,"enemyStars":2,"enemyDestruction":80}'::jsonb)));
 rev:=public.cwl_clashperk_batch(c,q)->>'revision';
 perform public.cwl_clashperk_batch(c,q,rev);
end $$;
rollback;
select 'cwl ambiguity: unique group accepted, ambiguous match rejected server-side' as result;
