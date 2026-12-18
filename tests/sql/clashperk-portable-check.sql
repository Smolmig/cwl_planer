-- Simulate damaged source storage in a disposable transaction. Even these
-- snapshots receive genuine owner receipts. Never edit the signed envelope.
begin;
do $$ begin
 if not exists(select from public.cwl_clans where id='abababab-abab-4bab-8bab-abababababab')
 or exists(select from private.cwl_clashperk_evidence) then raise exception 'Disposable empty fixture required';end if;
end $$;
alter table private.cwl_clashperk_evidence drop constraint cwl_clashperk_evidence_pkey;
set local request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
do $$
declare
 src uuid:='11111111-1111-4111-8111-111111111111';
 dst uuid:='88888888-8888-4888-8888-888888888888';
 x record; receipt uuid; payload jsonb; preview jsonb; witness jsonb;
begin
 if has_function_privilege('authenticated','private.cwl_cp_check_links(uuid,text,jsonb)','execute')
 or has_function_privilege('authenticated','private.cwl_cp_validate(text,text,text,jsonb,text)','execute')
 or has_function_privilege('authenticated','private.cwl_restore_witnessed_multi_member_worker(uuid,jsonb,integer,uuid[],uuid,bigint,text,boolean,text)','execute')
 then raise exception 'Direct validation or restore worker exposed';end if;
 for x in select * from (values
  ('hit','cp:999','1','{"home":false,"attacker":"#QGL","defender":"#GGY","stars":4,"destruction":80}','Metric outside domain'),
  ('hit','cp:999','1','{"home":false,"attacker":"#QGL","defender":"#GGY","stars":2,"destruction":80}','Unverified war evidence'),
  ('raid','2024-01-05','#QGL','{"limit":5,"bonus":1,"attacks":5,"missed":0,"weekends":1,"loot":12,"participation":1}','Invalid raid totals'),
  ('raid','2024-01-05','#QGL','{"limit":5,"bonus":1,"attacks":6,"missed":0,"weekends":1,"loot":12,"participation":1}','Ambiguous weekend'),
  ('war','u:0000000000000000000000000000000000000000000000000000000000000000','#GQL','{"attacks":1,"stars":3,"three":1,"two":0,"one":0,"zero":0}','Invalid undated snapshot digest'),
  ('season','2024-01-01/2024-02-01','#QGL','{"games":0}','duplicate')
 ) f(k,s,t,d,reason) loop
  insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data)
    values(src,'#P8Y2',x.k,x.s,x.t,x.d::jsonb);
  if x.reason='duplicate' then
   insert into private.cwl_clashperk_evidence select * from private.cwl_clashperk_evidence where clan_id=src;
  end if;
  set local role authenticated;
  witness:=public.cwl_issue_owned_backup_witness(array[src]);
  receipt:=(witness#>>'{server_receipt,id}')::uuid;
  payload:=witness->'snapshot';
  preview:=public.cwl_restore_witnessed_pristine_clan(receipt,payload,dst,1,null,false,null);
  begin
   perform public.cwl_restore_witnessed_pristine_clan(receipt,payload,dst,1,preview->>'target_fingerprint',true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN');
   raise exception 'Invalid signed evidence accepted';
  exception when raise_exception then if sqlerrm<>x.reason then raise;end if;
  end;
  reset role;
  if exists(select from private.cwl_clashperk_evidence where clan_id=dst)
    or exists(select from public.cwl_stat_wars where clan_id=dst)
    or exists(select from private.cwl_portable_fresh_clan_recovery_checkpoints)
    or (select revision from public.cwl_cloud_profiles where clan_id=dst)<>1
  then raise exception 'Partial restore';end if;
  delete from private.cwl_clashperk_evidence where clan_id=src;
 end loop;
end $$;
-- End-to-end CWL ambiguity: a complete, individually valid 7-round group PLUS an indistinguishable imported twin
-- war (same opponent, size and own attacks) can only exist in damaged/legacy storage, because the public import RPC
-- refuses to create it (tests/sql/clashperk-cwl-ambiguity-check.sql). The signed restore replays every stored
-- round and must refuse it atomically. The unique group alone passes the same check (sanity below).
do $$
declare
 src uuid:='11111111-1111-4111-8111-111111111111';
 dst uuid:='88888888-8888-4888-8888-888888888888';
 ct text:='#P8Y2'; i int; opp text[]:=array['#GGP','#GGY','#GGL','#GGQ','#GGG','#GGR','#GGJ'];
 witness jsonb; receipt uuid; payload jsonb; preview jsonb;
begin
 reset role;
 for i in 1..7 loop
  insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,opponent_tag,source,source_clash_tag,finalized)
   values(src,'cp:'||(9000+i),'cwl',now()-interval '30 days'+(i||' days')::interval,1,opp[i],'import',ct,true);
  insert into public.cwl_stat_attacks(clan_id,war_key,attacker_tag,attack_order,attacker_name,attacker_th,defender_tag,defender_th,stars,destruction)
   values(src,'cp:'||(9000+i),'#QGL',1,'A',15,'#LYQ',15,3,100);
  insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data) values
   (src,ct,'hit','cp:'||(9000+i),'1','{"home":true,"attacker":"#QGL","defender":"#LYQ","th":15,"targetTh":15,"position":1,"target":1,"gained":3,"stars":3,"destruction":100}'),
   (src,ct,'hit','cp:'||(9000+i),'2','{"home":false,"attacker":"#LYQ","defender":"#QGL","th":15,"targetTh":15,"position":1,"target":1,"gained":2,"stars":2,"destruction":80}'),
   (src,ct,'round','cp:'||(9000+i),ct,jsonb_build_object('anchor','cp:9001','round',i,'attacks',1,'stars',3,'destruction',100,'enemyAttacks',1,'enemyStars',2,'enemyDestruction',80));
 end loop;
 insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data)
  values(src,ct,'ranking','cp:9001',ct,'{"rank":1,"attacks":7,"bonusInclusiveStars":91,"damage":700}');
 -- Sanity: the unique group alone is a valid, restorable signed snapshot of the evidence rules.
 perform private.cwl_cp_check_links(src,ct,(select jsonb_agg(jsonb_build_object('kind',kind,'scope',scope)) from private.cwl_clashperk_evidence where clan_id=src));
 insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,opponent_tag,source,source_clash_tag,finalized)
  values(src,'cp:9101','cwl',now()-interval '60 days',1,'#GGP','import',ct,true);
 insert into public.cwl_stat_attacks(clan_id,war_key,attacker_tag,attack_order,attacker_name,attacker_th,defender_tag,defender_th,stars,destruction)
  values(src,'cp:9101','#QGL',1,'A',15,'#LYQ',15,3,100);
 insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data)
  values(src,ct,'hit','cp:9101','1','{"home":true,"attacker":"#QGL","defender":"#LYQ","th":15,"targetTh":15,"position":1,"target":1,"gained":3,"stars":3,"destruction":100}');
 set local role authenticated;
 witness:=public.cwl_issue_owned_backup_witness(array[src]);
 receipt:=(witness#>>'{server_receipt,id}')::uuid; payload:=witness->'snapshot';
 preview:=public.cwl_restore_witnessed_pristine_clan(receipt,payload,dst,1,null,false,null);
 begin
  perform public.cwl_restore_witnessed_pristine_clan(receipt,payload,dst,1,preview->>'target_fingerprint',true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN');
  raise exception 'Ambiguous CWL group restored';
 exception when raise_exception then if sqlerrm<>'Ambiguous CWL match' then raise;end if;
 end;
 reset role;
 if exists(select from private.cwl_clashperk_evidence where clan_id=dst) or exists(select from public.cwl_stat_wars where clan_id=dst)
  or exists(select from private.cwl_portable_fresh_clan_recovery_checkpoints)
 then raise exception 'Partial restore of ambiguous CWL group';end if;
end $$;
rollback;
-- Only for disposable portable restore fixtures. One extended and one legacy clan.
insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data)
values('11111111-1111-4111-8111-111111111111','#P8Y2','season','2024-01-01/2024-02-01','#QGL','{"games":0}');
insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data)
values('11111111-1111-4111-8111-111111111111','#P8Y2','raid','u:1e4f483d0d1abca71b1d8527660f7a1c4989d61c076d26e0a8cc8d6da2aafac0','#GQL',
 '{"attacks":6,"bonus":1,"limit":5,"loot":1200,"missed":0,"participation":1,"weekends":52}');
\i tests/sql/portable-multi-clan-restore-check.sql
reset role;
do $$
begin
 if not exists(select from private.cwl_clashperk_evidence where clan_id='88888888-8888-4888-8888-888888888888'
    and source_clash_tag='#P8Y2' and data='{"games":0}')
 or not exists(select from private.cwl_clashperk_evidence where clan_id='88888888-8888-4888-8888-888888888888'
    and source_clash_tag='#P8Y2' and kind='raid' and scope='u:1e4f483d0d1abca71b1d8527660f7a1c4989d61c076d26e0a8cc8d6da2aafac0'
    and data->>'weekends'='52')
 or exists(select from private.cwl_clashperk_evidence where clan_id='abababab-abab-4bab-8bab-abababababab') then
  raise exception 'Missing or misplaced evidence';
 end if;
end $$;
