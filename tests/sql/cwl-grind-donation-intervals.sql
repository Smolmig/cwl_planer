-- Full collector RPC/trigger replay, synthetic disposable database only.
begin;
insert into auth.users(id,email) values ('f1660000-0000-4000-8000-000000000001','grind-interval@example.invalid');
insert into public.cwl_clans(id,name,clash_tag,owner_user_id)
values('f1660000-0000-4000-8000-000000000002','Interval fixture','#2PYL','f1660000-0000-4000-8000-000000000001');
set local role service_role;
do $test$
declare c uuid:='f1660000-0000-4000-8000-000000000002'; baseline timestamptz; n int; s bigint;
begin
 perform public.cwl_observe_clan_roster_evidence(c,'#2PYL','[{"tag":"#G9QL","donations":4500},{"tag":"#J9QL","donations":0}]');
 select last_donations_at into baseline from public.cwl_clan_member_tenure where clan_id=c and player_tag='#G9QL';
 perform pg_sleep(.005);
 perform public.cwl_observe_clan_roster_evidence(c,'#2PYL','[{"tag":"#G9QL","donations":5300},{"tag":"#J9QL","donations":0}]');
 if not exists(select 1 from public.cwl_clan_donation_observations where clan_id=c and player_tag='#G9QL' and positive_delta=800 and interval_start=baseline) then raise exception 'exact start not captured';end if;
 perform public.cwl_observe_clan_roster_evidence(c,'#2PYL','[{"tag":"#J9QL","donations":0}]');
 perform public.cwl_observe_clan_roster_evidence(c,'#2PYL','[{"tag":"#G9QL","donations":0},{"tag":"#J9QL","donations":0}]');
 perform pg_sleep(.005);
 perform public.cwl_observe_clan_roster_evidence(c,'#2PYL','[{"tag":"#G9QL","donations":400},{"tag":"#J9QL","donations":0}]');
 perform public.cwl_observe_clan_roster_evidence(c,'#2PYL','[{"tag":"#G9QL","donations":0},{"tag":"#J9QL","donations":0}]');
 perform pg_sleep(.005);
 perform public.cwl_observe_clan_roster_evidence(c,'#2PYL','[{"tag":"#G9QL","donations":1800},{"tag":"#J9QL","donations":0}]');
 perform public.cwl_observe_clan_roster_evidence(c,'#2PYL','[{"tag":"#G9QL","donations":1800},{"tag":"#J9QL","donations":0}]');
 select count(*),sum(positive_delta) into n,s from public.cwl_clan_donation_observations where clan_id=c;
 if n<>3 or s<>3000 then raise exception 'reset/retry total wrong % %',n,s;end if;
 if exists(select 1 from public.cwl_clan_donation_observations where clan_id=c and interval_start is null) then raise exception 'new interval unavailable';end if;
 if not exists(select 1 from public.cwl_clan_absence_observations where clan_id=c and player_tag='#G9QL' and return_observed_at is not null) then raise exception 'absence tracking changed';end if;
 -- Late new member with nonzero existing counter: no retroactive credit.
 perform public.cwl_observe_clan_roster_evidence(c,'#2PYL','[{"tag":"#G9QL","donations":1800},{"tag":"#J9QL","donations":0},{"tag":"#P9QL","donations":9000}]');
 if exists(select 1 from public.cwl_clan_donation_observations where clan_id=c and player_tag='#P9QL') then raise exception 'new member old donations counted';end if;
 perform pg_sleep(.005);
 perform public.cwl_observe_clan_roster_evidence(c,'#2PYL','[{"tag":"#G9QL","donations":1800},{"tag":"#J9QL","donations":0},{"tag":"#P9QL","donations":9200}]');
 if (select sum(positive_delta) from public.cwl_clan_donation_observations where clan_id=c and player_tag='#P9QL')<>200 then raise exception 'late join progress wrong';end if;
end
$test$;
reset role;
-- Explicit boundary cases: Vienna summer/winter shifts; legacy envelopes
-- overlap but are independent archived increments.
insert into public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
values
 ('f1660000-0000-4000-8000-000000000002','#2PYL','#J9QL','2026-03-29 00:00+00',100,'2026-03-28 22:30+00'),
 ('f1660000-0000-4000-8000-000000000002','#2PYL','#J9QL','2026-03-29 01:00+00',200,'2026-03-29 00:00+00'),
 ('f1660000-0000-4000-8000-000000000002','#2PYL','#J9QL','2026-03-29 04:00+00',300,null),
 ('f1660000-0000-4000-8000-000000000002','#2PYL','#J9QL','2026-03-29 05:00+00',400,null),
 ('f1660000-0000-4000-8000-000000000002','#2PYL','#J9QL','2026-03-29 22:30+00',500,'2026-03-29 21:00+00');
do $test$
declare r record;
begin
 select * into r from private.cwl_grind_donation_window('f1660000-0000-4000-8000-000000000002','#2PYL','2026-03-29','2026-03-29') where player_tag='#J9QL';
 if r.amount<>900 or r.ambiguous<>2 then raise exception 'DST/boundary result wrong %',r;end if;
 if has_function_privilege('authenticated','private.cwl_grind_donation_window(uuid,text,date,date)','execute') or has_function_privilege('anon','private.cwl_grind_donation_window(uuid,text,date,date)','execute') then raise exception 'private shadow exposed';end if;
 if has_table_privilege('authenticated','public.cwl_clan_donation_observations','UPDATE') then raise exception 'direct update exposed';end if;
end
$test$;
rollback;
