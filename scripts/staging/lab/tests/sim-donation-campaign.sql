-- Fachprobe (P2-2): Spenden-Kampagne im Simulationsclan. Die vom regulären Roster-Pfad abgeleiteten Spenden-Samples müssen auf der Simulationszeitachse liegen.
begin;
do $$
declare l uuid; sc uuid; tg text; b timestamptz:=date_trunc('hour',now())-interval '10 days'; n int; x record; d date:=(now() at time zone 'Europe/Vienna')::date;
begin
 select id into strict l from auth.users where email='labci@cwl.example.invalid';
 perform set_config('request.jwt.claim.sub',l::text,true); set local role authenticated;
 sc:=(public.cwl_lab_sim_create_clan('Spenden')->>'id')::uuid; select clash_tag into tg from public.cwl_clans where id=sc;
 reset role;
 insert into public.cwl_activity_campaigns(clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules,official) values(sc,tg,'SIM Spenden',d-1,d+1,now()-interval '1 day',now()+interval '1 day','[{"metric":"donations","minimum":500}]'::jsonb,null);
 perform set_config('request.jwt.claim.sub',l::text,true); set local role authenticated;
 perform public.cwl_lab_sim_roster(sc,b,'[{"tag":"#2PPPQ0","role":"member","donations":100}]'::jsonb);
 perform public.cwl_lab_sim_roster(sc,b+interval '2 hours','[{"tag":"#2PPPQ0","role":"member","donations":130}]'::jsonb);
 reset role;
 select count(*) into n from private.cwl_grind_donation_samples where clan_id=sc;
 if n<>2 then raise exception 'FAIL Samples % (soll 2)',n; end if;
 select * into x from private.cwl_grind_donation_samples where clan_id=sc order by read_started limit 1;
 if x.counter<>100 or abs(extract(epoch from x.read_started-b))>2 or abs(extract(epoch from x.recorded_at-b))>2 then raise exception 'FAIL Sample 1 auf falscher Zeitachse: read=% rec=% (soll %)',x.read_started,x.recorded_at,b; end if;
 select * into x from private.cwl_grind_donation_samples where clan_id=sc order by read_started desc limit 1;
 if x.counter<>130 or abs(extract(epoch from x.read_started-(b+interval '2 hours')))>2 then raise exception 'FAIL Sample 2 auf falscher Zeitachse: read=% (soll %)',x.read_started,b+interval '2 hours'; end if;
end $$;
select 'sim donation campaign probe passed' as result;
rollback;
