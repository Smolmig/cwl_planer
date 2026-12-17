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
