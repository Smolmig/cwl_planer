begin;
insert into auth.users(id,email) values
 ('f4030000-0000-4000-8000-000000000011','ranked-owner@example.invalid'),
 ('f4030000-0000-4000-8000-000000000012','ranked-other@example.invalid'),
 ('f4030000-0000-4000-8000-000000000013','ranked-viewer@example.invalid');
insert into public.cwl_clans(id,name,clash_tag,owner_user_id) values
 ('f4030000-0000-4000-8000-000000000021','Ranked test','#2PYL','f4030000-0000-4000-8000-000000000011'),
 ('f4030000-0000-4000-8000-000000000022','Other','#8PYL','f4030000-0000-4000-8000-000000000012');
insert into public.cwl_clan_memberships(clan_id,user_id,role) values
 ('f4030000-0000-4000-8000-000000000021','f4030000-0000-4000-8000-000000000013','viewer');
insert into public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,
 last_present_at,last_observed_at,state_changed_at,is_present,observed_visits)
values ('f4030000-0000-4000-8000-000000000021','#2PYL','#G9QL',now(),now(),now(),now(),true,1);

set local role service_role;
do $$ begin
  if public.cwl_ranked_claim(12) is not null then raise exception 'pre-activation collection';end if;
end $$;
reset role;
update private.cwl_ranked_collector_control set enabled=true;

set local role service_role;
do $$
declare
  c constant uuid:='f4030000-0000-4000-8000-000000000021';
  foreign_clan constant uuid:='f4030000-0000-4000-8000-000000000022';
  run uuid;
  claimed jsonb;
  current_group constant jsonb:='{"groupTag":"#Q9QL","seasonId":"1796619600"}';
  previous_group constant jsonb:='{"groupTag":"#P9QL","seasonId":"1796014800"}';
  current_snapshot jsonb:='{"groupTag":"#Q9QL","seasonId":"1796619600","phase":"active","source":"leaguegroup","totalTrophies":80,"attack":{"complete":true},"defense":{"complete":false},"attackRows":[{"stars":3,"trophies":40},{"stars":3,"trophies":40}],"defenseRows":null}';
  previous_snapshot constant jsonb:='{"groupTag":"#P9QL","seasonId":"1796014800","phase":"finished","source":"leaguegroup","totalTrophies":1014,"attack":{"complete":true},"defense":{"complete":true},"attackRows":[],"defenseRows":[]}';
  imported_snapshot constant jsonb:='{"groupTag":"","seasonId":"1796014800","phase":"finished","source":"history","totalTrophies":1014,"attackRows":null,"defenseRows":null}';
begin
  claimed:=public.cwl_ranked_claim(12);
  run:=(claimed->>'lease')::uuid;
  if run is null or jsonb_array_length(claimed->'targets')<>1 then raise exception 'roster not claimed';end if;
  if public.cwl_ranked_claim(12) is not null then raise exception 'overlapping lease';end if;
  if public.cwl_ranked_record(run,foreign_clan,'#2PYL','#G9QL',1,'ok',current_group,null,false,jsonb_build_array(current_snapshot)) then
    raise exception 'foreign clan accepted';
  end if;
  if public.cwl_ranked_record(run,c,'#2PYL','#G9QL',2,'ok',current_group,null,false,jsonb_build_array(current_snapshot)) then
    raise exception 'wrong membership visit accepted';
  end if;
  begin
    perform public.cwl_ranked_record(run,c,'#2PYL','#G9QL',1,'ok',current_group,null,false,jsonb_build_array(previous_snapshot));
    raise exception 'unverified group accepted';
  exception when sqlstate '22023' then null;
  end;
  if not public.cwl_ranked_record(run,c,'#2PYL','#G9QL',1,'ok',current_group,previous_group,true,
    jsonb_build_array(current_snapshot,previous_snapshot,imported_snapshot)) then raise exception 'record not stored';end if;
  if not public.cwl_ranked_record(run,c,'#2PYL','#G9QL',1,'ok',current_group,previous_group,true,
    jsonb_build_array(current_snapshot,previous_snapshot,imported_snapshot)) then raise exception 'replay not accepted';end if;
  if (select count(*) from private.cwl_ranked_tournament_facts)<>3
    or (select jsonb_array_length(attack_rows) from private.cwl_ranked_tournament_facts where group_tag='#Q9QL')<>2 then
    raise exception 'snapshot multiplicity not preserved';
  end if;
  if not public.cwl_ranked_release(run,false) then raise exception 'lease not released';end if;
  if public.cwl_ranked_record(run,c,'#2PYL','#G9QL',1,'unavailable',null,null,false,'[]') then
    raise exception 'expired lease accepted';
  end if;
  update private.cwl_ranked_player_status set last_attempt_at=now()-interval '45 minutes' where clan_id=c;
  claimed:=public.cwl_ranked_claim(12);
  run:=(claimed->>'lease')::uuid;
  current_snapshot:=current_snapshot||'{"attack":{"complete":false},"attackRows":[]}'::jsonb;
  if not public.cwl_ranked_record(run,c,'#2PYL','#G9QL',1,'ok',current_group,previous_group,true,
    jsonb_build_array(current_snapshot)) then raise exception 'partial response mishandled';end if;
  if (select jsonb_array_length(attack_rows) from private.cwl_ranked_tournament_facts where group_tag='#Q9QL')<>2 then
    raise exception 'partial response overwrote complete attack log';
  end if;
  perform public.cwl_ranked_release(run,true);
  if public.cwl_ranked_claim(12) is not null then raise exception 'rate limit backoff lost';end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','f4030000-0000-4000-8000-000000000013',true);
do $$
declare
  c constant uuid:='f4030000-0000-4000-8000-000000000021';
  foreign_clan constant uuid:='f4030000-0000-4000-8000-000000000022';
  data jsonb;
begin
  data:=public.cwl_ranked_overview(c,null);
  if jsonb_array_length(data->'rows') is distinct from 1 or data#>>'{rows,0,active}' is distinct from 'true'
    or data#>>'{rows,0,summary,totalTrophies}' is distinct from '80' then raise exception 'viewer overview incorrect';end if;
  data:=public.cwl_ranked_overview(c,'1796014800');
  if data#>>'{rows,0,summary,groupTag}' is distinct from '#P9QL' then raise exception 'import wins over verified detailed group';end if;
  data:=public.cwl_ranked_player(c,'#G9QL','1796619600','#Q9QL');
  if (select count(*) from jsonb_array_elements(data#>'{detail,attack_rows}'))<>2
    or jsonb_array_length(data->'history') is distinct from 2 then raise exception 'player projection incorrect';end if;
  if public.cwl_ranked_overview(foreign_clan,null) is not null
    or public.cwl_ranked_player(foreign_clan,'#G9QL','1796619600','#Q9QL') is not null then
    raise exception 'foreign clan observable';
  end if;
  if has_function_privilege('authenticated','public.cwl_ranked_claim(integer)','execute')
    or has_function_privilege('anon','public.cwl_ranked_overview(uuid,text)','execute')
    or has_table_privilege('authenticated','private.cwl_ranked_tournament_facts','insert')
    or has_column_privilege('service_role','private.cwl_ranked_collector_control','enabled','update') then
    raise exception 'unsafe privileges';
  end if;
end $$;
select set_config('request.jwt.claim.sub','f4030000-0000-4000-8000-000000000012',true);
do $$ begin
  if exists(select from private.cwl_ranked_tournament_facts) or
    public.cwl_ranked_overview('f4030000-0000-4000-8000-000000000021',null) is not null then
    raise exception 'foreign rows visible via RLS';
  end if;
end $$;
reset role;
rollback;
