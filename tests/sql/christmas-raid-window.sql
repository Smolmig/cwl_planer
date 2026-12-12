-- Disposable Supabase SQL fixture only.
BEGIN;
INSERT INTO auth.users(id,email) VALUES('f3510000-0000-4000-8000-000000000001','raid-fixture@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
 ('f3510000-0000-4000-8000-000000000002','Raid one','#2PYL','f3510000-0000-4000-8000-000000000001'),
 ('f3510000-0000-4000-8000-000000000003','Raid two','#8PYL','f3510000-0000-4000-8000-000000000001');
do $$
declare
 c uuid:='f3510000-0000-4000-8000-000000000002';
 lo timestamptz:='2026-12-11 11:00Z'; hi timestamptz:='2026-12-28 19:00Z';
 ctx jsonb; i int;
begin
 for i in 1..2 loop
  insert into private.cwl_grind_raid_observations(clan_id,source_clash_tag,start_at,end_at,payload_hash,total_attacks,members)
  select c,'#2PYL',s,s+interval '3 days',repeat('a',64),11,
   '[{"tag":"#G9QL","attacks":6,"limit":6,"capitalGold":200},{"tag":"#J9QL","attacks":5,"limit":6,"capitalGold":100}]'::jsonb
  from generate_series('2026-12-04 07:00Z'::timestamptz,'2027-01-01 07:00Z',interval '7 days') s
  on conflict do nothing;
  ctx:=private.cwl_activity_raid_context_timed(c,'#2PYL',lo,hi,'[]',false);
  if ctx#>>'{players,0,evidence,raidCompletedWeekends,value}' is distinct from '2' then raise exception 'standard %',ctx; end if;
  ctx:=private.cwl_activity_raid_context_timed(c,'#2PYL',lo,'2026-12-12 15:00Z','[]',true);
  if ctx->'players' is distinct from '[]'::jsonb then raise exception 'early credit %',ctx; end if;
  ctx:=private.cwl_activity_raid_context_timed(c,'#2PYL',lo,hi,'[]',true);
  if ctx#>>'{players,0,evidence,raidCompletedWeekends,value}' is distinct from '3'
   or ctx#>>'{players,1,evidence,raidCompletedWeekends,value}' is distinct from '0'
   or ctx#>>'{players,0,evidence,raidAttacks,value}' is distinct from '12'
   or ctx#>>'{players,0,evidence,capitalGold,value}' is distinct from '400'
   or ctx#>>'{coverage,verifiedWeekends}' is distinct from '3'
   or ctx#>>'{coverage,boundaryStarts}' is distinct from '0' then raise exception 'by end %',ctx; end if;
 end loop;
end $$;
rollback;

BEGIN;
\ir ../../supabase/migrations/20261212220000_raid_feasibility.sql
create temporary table raid_test as select * from public.cwl_activity_campaigns with no data;
create trigger check_raid_target before insert or update on raid_test for each row execute function private.check_raid_target();
do $$
declare r raid_test;
begin
 r.start_date:='2026-03-29';r.end_date:='2026-03-30';r.start_at:='2026-03-29 12:00Z';r.end_at:='2026-03-30 07:00Z';
 r.rules:='[{"metric":"raidCompletedWeekends","minimum":1}]';r.raid_by_end:=true;
 begin insert into raid_test select r.*; raise exception 'accepted exact reset';
 exception when raise_exception then if sqlerrm<>'raid_target_unreachable' then raise; end if;end;
 r.end_at:=r.end_at+interval '1 minute';
 begin insert into raid_test select r.*; raise exception 'accepted late';
 exception when raise_exception then if sqlerrm<>'raid_confirmation_required' then raise; end if;end;
 perform set_config('cwl.confirm_late_raid','true',true);
 insert into raid_test select r.*;
 begin update raid_test set rules=rules||'[{"metric":"qualificationPolicy","minimum":{"bonus":{"performance":[{"metric":"raidCompletedWeekends","minimum":2}]}}}]'::jsonb;
 raise exception 'accepted bonus';
 exception when raise_exception then if sqlerrm<>'raid_target_unreachable' then raise;end if;end;
end $$;
rollback;
