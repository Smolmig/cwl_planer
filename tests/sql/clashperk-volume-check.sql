-- Disposable fixture only. Runtime of the validators at the volume of the real inventory (15.12.2026: ~200 war IDs,
-- ~8,000 attack-log keys, 100 CWL wars = 14 complete groups): a replayed import batch must stay far below request limits.
-- Synthetic data. The threshold is generous on purpose (CI runners vary) and the measured time is printed.
begin;
do $$
declare c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; ct text:=(select upper(clash_tag) from public.cwl_clans where id=c);
 g int; i int; opp text[]:=array['#GGP','#GGY','#GGL','#GGQ','#GGG','#GGR','#GGJ'];
begin
 for g in 1..14 loop
  for i in 1..7 loop
   insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,opponent_tag,source,source_clash_tag,finalized)
    values(c,'cp:'||(70000+g*100+i),'cwl',now()-interval '400 days'+((g*10+i)||' days')::interval,1,opp[i],'import',ct,true);
   insert into public.cwl_stat_attacks(clan_id,war_key,attacker_tag,attack_order,attacker_name,attacker_th,defender_tag,defender_th,stars,destruction)
    values(c,'cp:'||(70000+g*100+i),'#QGL',1,'A',15,'#LYQ',15,3,50+g);
   insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data) values
    (c,ct,'hit','cp:'||(70000+g*100+i),'1',jsonb_build_object('home',true,'attacker','#QGL','defender','#LYQ','th',15,'targetTh',15,'position',1,'target',1,'gained',3,'stars',3,'destruction',50+g)),
    (c,ct,'hit','cp:'||(70000+g*100+i),'2','{"home":false,"attacker":"#LYQ","defender":"#QGL","th":15,"targetTh":15,"position":1,"target":1,"gained":2,"stars":2,"destruction":40}'),
    (c,ct,'round','cp:'||(70000+g*100+i),ct,jsonb_build_object('anchor','cp:'||(70000+g*100+1),'round',i,'attacks',1,'stars',3,'destruction',50+g,'enemyAttacks',1,'enemyStars',2,'enemyDestruction',40));
  end loop;
  insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data)
   values(c,ct,'ranking','cp:'||(70000+g*100+1),ct,'{"rank":1,"attacks":7,"bonusInclusiveStars":91,"damage":700}');
 end loop;
 -- Regular wars with full attack logs (4,000 more evidence rows), only stored, not touched by the replay below.
 for g in 1..100 loop
  insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,opponent_tag,source,source_clash_tag,finalized)
   values(c,'cp:'||(80000+g),'normal',now()-interval '300 days'+(g||' days')::interval,15,'#QQQ','import',ct,true);
  insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data)
   select c,ct,'hit','cp:'||(80000+g),n::text,jsonb_build_object('home',n%2=1,'attacker','#P'||n,'defender','#Q'||n,'stars',1,'gained',1,'destruction',40)
   from generate_series(1,40) n;
 end loop;
end $$;
analyze;
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$
declare c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; ct text:=(select upper(clash_tag) from public.cwl_clans where id=c);
 q jsonb; rev text; t0 timestamptz; ms numeric;
begin
 -- Replay of a stored round plus its ranking: forces the stored-round ambiguity scan over all 14 groups.
 q:=jsonb_build_object('clanTag',ct,'wars','[]'::jsonb,'attacks','[]'::jsonb,'missed','[]'::jsonb,
  'facts',jsonb_build_array(jsonb_build_object('kind','round','scope','cp:70101','subject',ct,
   'data','{"anchor":"cp:70101","round":1,"attacks":1,"stars":3,"destruction":51,"enemyAttacks":1,"enemyStars":2,"enemyDestruction":40}'::jsonb)));
 t0:=clock_timestamp();
 rev:=public.cwl_clashperk_batch(c,q)->>'revision';
 perform public.cwl_clashperk_batch(c,q,rev);
 ms:=extract(epoch from clock_timestamp()-t0)*1000;
 raise notice 'volume: preview+commit of a replayed round over 14 stored CWL groups and ~4,000 other evidence rows: % ms',round(ms);
 if ms>15000 then raise exception 'Validators too slow at inventory volume: % ms',round(ms);end if;
end $$;
rollback;
select 'import validators stay fast at the real inventory volume' as result;
