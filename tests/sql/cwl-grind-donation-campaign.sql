-- Actual owner RPC; no production writes. Vienna midnight starts and ends.
begin;
insert into auth.users(id,email) values
 ('f1660000-0000-4000-8000-000000000011','grind-campaign-owner@example.invalid'),
 ('f1660000-0000-4000-8000-000000000013','grind-campaign-outsider@example.invalid');
select set_config('request.jwt.claims','{"role":"authenticated","sub":"f1660000-0000-4000-8000-000000000011"}',true);
insert into public.cwl_clans(id,name,clash_tag,owner_user_id) values
 ('f1660000-0000-4000-8000-000000000012','Grind window fixture','#2PYL','f1660000-0000-4000-8000-000000000011');
insert into public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
values
 ('f1660000-0000-4000-8000-000000000012','#2PYL','#G9QL','2026-03-28 20:00+00','2026-03-30 01:00+00','2026-03-30 01:00+00','2026-03-28 20:00+00',true),
 ('f1660000-0000-4000-8000-000000000012','#2PYL','#J9QL','2026-03-29 12:00+00','2026-03-30 01:00+00','2026-03-30 01:00+00','2026-03-29 12:00+00',true),
 ('f1660000-0000-4000-8000-000000000012','#2PYL','#P9QL','2026-03-30 00:00+00','2026-03-30 01:00+00','2026-03-30 01:00+00','2026-03-30 00:00+00',true);
insert into public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
values
 ('f1660000-0000-4000-8000-000000000012','#2PYL','#G9QL','2026-03-29 00:00+00',5000,'2026-03-28 22:30+00'),
 ('f1660000-0000-4000-8000-000000000012','#2PYL','#G9QL','2026-03-29 01:00+00',800,'2026-03-29 00:00+00'),
 ('f1660000-0000-4000-8000-000000000012','#2PYL','#G9QL','2026-03-29 04:00+00',400,null),
 ('f1660000-0000-4000-8000-000000000012','#2PYL','#G9QL','2026-03-29 22:30+00',1800,'2026-03-29 21:00+00'),
 ('f1660000-0000-4000-8000-000000000012','#2PYL','#J9QL','2026-03-29 13:00+00',200,'2026-03-29 12:00+00'),
 ('f1660000-0000-4000-8000-000000000012','#2PYL','#P9QL','2026-03-30 01:00+00',9000,'2026-03-30 00:00+00');
insert into public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules)
values('f1660000-0000-4000-8000-000000000014','f1660000-0000-4000-8000-000000000012','#2PYL','Window fixture','2026-03-29','2026-03-29','[{"metric":"donations","minimum":3000}]');
set local role authenticated;
do $test$
declare c uuid:='f1660000-0000-4000-8000-000000000012';id uuid:='f1660000-0000-4000-8000-000000000014';r jsonb;p jsonb;s jsonb;blocked boolean:=false;
begin
 r:=public.cwl_activity_manage(c,'read',id);
 if jsonb_array_length(r->'rows')<>2 or r->>'unknown'<>'2' or r->>'qualified'<>'0' or r->>'ready'<>'false' then raise exception 'campaign incorrectly qualified %',r;end if;
 select value into p from jsonb_array_elements(r->'rows') where value->>'tag'='#G9QL';
 if p#>>'{evidence,donations,value}'<>'1200' or p#>>'{evidence,donations,ambiguousIntervals}'<>'2' then raise exception 'window evidence mismatch %',p;end if;
 select value into p from jsonb_array_elements(r->'rows') where value->>'tag'='#J9QL';
 if p#>>'{evidence,donations,value}'<>'200' then raise exception 'late join credit wrong %',p;end if;
 begin perform public.cwl_activity_manage(c,'draw',id,1,p_witness=>r->>'witness');exception when others then blocked:=true;end;
 if not blocked then raise exception 'draw with incomplete evidence allowed';end if;
 s:=public.cwl_activity_manage(c,'save',id,1,'Window fixture','2026-03-29','2026-03-29',r->'rules','{"#G9QL":{"resolution":"qualify","note":"Reviewed uncertain boundaries"},"#J9QL":{"resolution":"exclude","note":"Reviewed evidence"}}');
 if s->>'ready'<>'true' then raise exception 'owner review failed %',s;end if;
 r:=public.cwl_activity_manage(c,'draw',id,2,p_witness=>s->>'witness');
 if r#>>'{official,winner,tag}'<>'#G9QL' then raise exception 'wrong eligible winner %',r;end if;
end
$test$;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"f1660000-0000-4000-8000-000000000013"}',true);
do $test$
begin
 begin perform public.cwl_activity_manage('f1660000-0000-4000-8000-000000000012','read','f1660000-0000-4000-8000-000000000014');
 raise exception 'outsider allowed';exception when insufficient_privilege then null;end;
end
$test$;
reset role;
rollback;
