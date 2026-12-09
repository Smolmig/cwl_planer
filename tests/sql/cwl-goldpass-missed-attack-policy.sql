begin;
do $test$
declare
 rules jsonb:='{"minimumType":"triples","minimum":3,"base":0,"one":0,"two":0,"three":3,"perStar":0,"requireDiscord":false,"perAttack":1,"highBonus":0,"perfectBonus":0,"excludeMissed":true}';
 e jsonb:='{"complete":false,"warCount":7,"players":[{"tag":"#G9QL","name":"A","appearances":5,"attacks":4,"stars":12,"one":0,"two":0,"three":4,"missed":1},{"tag":"#J9QL","name":"B","appearances":5,"attacks":4,"stars":10,"one":0,"two":2,"three":2,"missed":0,"unknown":1},{"tag":"#P9QL","name":"C","appearances":7,"attacks":7,"stars":18,"one":0,"two":3,"three":4,"missed":0}]}';
 p jsonb;
begin
 perform private.cwl_goldpass_validate(rules,'{"#G9QL":{"missedException":true}}');
 p:=private.cwl_goldpass_preview(e,rules,'{}');
 if p->>'total'<>'19' or p#>>'{rows,0,reason}'<>'missed_attack' or p#>>'{rows,1,reason}'<>'minimum_not_met' then raise exception 'default eligibility mismatch %',p;end if;
 p:=private.cwl_goldpass_preview(e,rules,'{"#G9QL":{"missedException":true},"#J9QL":{"missedException":true}}');
 if p->>'total'<>'35' or p#>>'{rows,0,tickets}'<>'16' or p#>>'{rows,1,tickets}'<>'0' then raise exception 'exception waived other requirements %',p;end if;
 p:=private.cwl_goldpass_preview(e,rules||'{"requireDiscord":true}', '{"#G9QL":{"missedException":true}}');
 if p->>'total'<>'0' then raise exception 'Discord bypass';end if;
 p:=private.cwl_goldpass_preview(e,rules-'excludeMissed','{}');
 if p->>'total'<>'35' then raise exception 'legacy rules changed';end if;
 begin
  perform private.cwl_goldpass_validate(rules||'{"excludeMissed":"true"}','{}');
  raise exception 'invalid flag accepted';
 exception when invalid_parameter_value then null;end;
 begin
  perform private.cwl_goldpass_validate(rules,'{"#G9QL":{"missedException":"true"}}');
  raise exception 'invalid exception accepted';
 exception when invalid_parameter_value then null;end;
end;
$test$;
rollback;

-- End-to-end owner RPC with the new rule; only synthetic clan in rollback.
begin;
insert into auth.users(id,email) values ('f1380000-0000-4000-8000-000000000011','missed-raffle@example.invalid');
select set_config('request.jwt.claims','{"role":"authenticated","sub":"f1380000-0000-4000-8000-000000000011"}',true);
insert into public.cwl_clans(id,name,clash_tag,owner_user_id)
values('f1380000-0000-4000-8000-000000000012','Missed raffle fixture','#2PYL','f1380000-0000-4000-8000-000000000011');
insert into public.cwl_group_archives(clan_id,season,clan_tag,group_json)
select 'f1380000-0000-4000-8000-000000000012','2026-12','#2PYL',
 jsonb_build_object('season','2026-12','clanTag','#2PYL',
 'clans',(select jsonb_agg(jsonb_build_object('tag',tag)) from unnest(array['#2PYL','#8PYL','#Q9QL','#R9QL','#P9QL','#Y9QL']) tag),
 'rounds',jsonb_agg(jsonb_build_object('day',d,'matches',jsonb_build_array(jsonb_build_object(
 'available',true,'state','warEnded','warTag','#2PY'||substr('0289P',d,1),'teamSize',2,
 'clan',jsonb_build_object('tag','#2PYL','attacks',case when d=5 then 1 else 2 end),'opponent',jsonb_build_object('tag','#8PYL')))) order by d))
 from generate_series(1,5) d;
insert into public.cwl_own_lineup_archives(clan_id,season,day,war_tag,state,team_size,lineup_json)
select 'f1380000-0000-4000-8000-000000000012','2026-12',d,'#2PY'||substr('0289P',d,1),'warEnded',2,
 jsonb_build_object('members',jsonb_build_array(
  jsonb_build_object('tag','#G9QL','name','A','attacks',jsonb_build_array(jsonb_build_object('stars',3,'destructionPercentage',100))),
  jsonb_build_object('tag','#J9QL','name','B','attacks',jsonb_build_array(jsonb_build_object('stars',case when d<=3 then 3 else 2 end,'destructionPercentage',case when d<=3 then 100 else 80 end)))))
 from generate_series(1,4) d;
set local role authenticated;
do $test$
declare c uuid:='f1380000-0000-4000-8000-000000000012';r jsonb;
 rules jsonb:='{"minimumType":"triples","minimum":3,"base":0,"one":0,"two":0,"three":3,"perStar":0,"requireDiscord":false,"perAttack":1,"highBonus":0,"perfectBonus":0,"excludeMissed":true}';
begin
 r:=public.cwl_goldpass_manage(c,'2026-12','save',0,rules,'{}',true);
 if r->'evidence'->>'complete'<>'false' or r->'preview'->>'total'<>'29' or r->>'revision'<>'1' then raise exception 'partial preparation wrong %',r;end if;
 begin
  perform public.cwl_goldpass_manage(c,'2026-12','draw',1,p_expected_witness=>r->>'witness');
  raise exception 'partial draw accepted';
 exception when invalid_parameter_value then null;end;
end;
$test$;
reset role;
insert into public.cwl_own_lineup_archives(clan_id,season,day,war_tag,state,team_size,lineup_json)
values('f1380000-0000-4000-8000-000000000012','2026-12',5,'#2PYP','warEnded',2,
 '{"members":[{"tag":"#G9QL","name":"A","attacks":[]},{"tag":"#J9QL","name":"B","attacks":[{"stars":2,"destructionPercentage":80}]}]}'::jsonb);
set local role authenticated;
do $test$
declare c uuid:='f1380000-0000-4000-8000-000000000012';r jsonb;s jsonb;official jsonb;
begin
 r:=public.cwl_goldpass_manage(c,'2026-12','read');
 if r->'evidence'->>'complete'<>'true' or r->'preview'->>'total'<>'14' or r->'preview'#>>'{rows,0,reason}'<>'missed_attack' then raise exception 'final exclusion wrong %',r;end if;
 s:=public.cwl_goldpass_manage(c,'2026-12','save',1,r->'rules','{"#G9QL":{"missedException":true}}',true);
 if s->'preview'->>'total'<>'30' or s->'preview'#>>'{rows,0,tickets}'<>'16' then raise exception 'saved exception wrong %',s;end if;
 r:=public.cwl_goldpass_manage(c,'2026-12','save',2,r->'rules','{}',true);
 s:=public.cwl_goldpass_manage(c,'2026-12','draw',3,p_expected_witness=>r->>'witness');
 if s->'official'->>'winnerTag'<>'#J9QL' or s->'official'->'preview'->>'total'<>'14' then raise exception 'excluded player won %',s;end if;
 official:=s->'official';
 s:=public.cwl_goldpass_manage(c,'2026-12','draw',3,p_expected_witness=>r->>'witness');
 if s->'official' is distinct from official then raise exception 'second draw changed official';end if;
end;
$test$;
reset role;
rollback;
