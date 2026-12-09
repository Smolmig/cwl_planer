begin;
insert into auth.users(id,email) values
 ('11111111-1111-4111-8111-111111111111','owner@synthetic.invalid'),
 ('22222222-2222-4222-8222-222222222222','editor@synthetic.invalid'),
 ('33333333-3333-4333-8333-333333333333','viewer@synthetic.invalid'),
 ('44444444-4444-4444-8444-444444444444','outsider@synthetic.invalid');
insert into public.cwl_clans(id,name,owner_user_id,clash_tag) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Synthetic','11111111-1111-4111-8111-111111111111','#P02');
insert into public.cwl_clan_memberships(clan_id,user_id,role) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','editor'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','33333333-3333-4333-8333-333333333333','viewer');
insert into public.cwl_plan_review_state(clan_id,cycle_id,season,locked) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',to_char(now(),'YYYY-MM'),true);
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into public.cwl_cloud_profiles(clan_id,profile_json,updated_by) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 jsonb_build_object('config',jsonb_build_object('strategicAuto',true,'strategicMode','balanced','days',5,'slots',15),'cwlLive',jsonb_build_object('season',to_char(now(),'YYYY-MM'),'clanTag','#P02'),'members',(select jsonb_agg(jsonb_build_object('id','p'||i)) from generate_series(1,16) i)),'11111111-1111-4111-8111-111111111111');
insert into public.cwl_plan_suggestions(clan_id,cycle_id,author_id,base_revision,suggested_profile) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222',1,'{"draft":true}');
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $test$
declare s jsonb; candidate jsonb; c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; o uuid:='11111111-1111-4111-8111-111111111111'; cy uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'; a public.cwl_strategic_assignments; b public.cwl_strategic_assignments; t timestamptz; valid timestamptz;
begin
 t:=date_trunc('milliseconds',clock_timestamp()-interval '30 seconds');
 valid:=clock_timestamp()+interval '1 minute';
 s:=jsonb_build_object('source','collector','version',1,'clanId',c,'clanTag','#P02','season',to_char(now(),'YYYY-MM'),'observedAt',floor(extract(epoch from t)*1000),'plan',(select jsonb_agg(jsonb_build_object('day',d,'lineup',(select jsonb_agg('p'||i) from generate_series(1,15) i)) order by d) from generate_series(1,5) d),'observedRounds',(select jsonb_agg(case when d=1 then jsonb_build_object('day',d,'available',true,'warTag','#PQQ','state','preparation') else jsonb_build_object('day',d,'available',false) end order by d) from generate_series(1,5) d),'registeredTags',(select jsonb_agg('#P'||substr('0289PYLQGRJCUV',1+(i/13),1)||substr('0289PYLQGRJCUV',1+(i%13),1)) from generate_series(0,15) i),'anchorWarTag','#PQQ','ruleKey','fixture');
 if not public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,s) then raise exception 'first publish rejected';end if;
 select * into a from public.cwl_strategic_assignments where clan_id=c;
 if a.last_calculated_at is null or a.lineup_changed_at is null or a.calculation_observed_at is distinct from t then raise exception 'initial timestamps missing';end if;
 if not public.cwl_record_strategic_unchanged(c,o,'#P02',cy,1,t,t+interval '4 seconds',valid) then raise exception 'unchanged calculation rejected';end if;
 select * into b from public.cwl_strategic_assignments where clan_id=c;
 if b.snapshot is distinct from a.snapshot or b.updated_at is distinct from a.updated_at or b.lineup_changed_at is distinct from a.lineup_changed_at
 or b.calculation_observed_at is distinct from t+interval '4 seconds' or b.last_calculated_at<a.last_calculated_at then raise exception 'unchanged timestamps not isolated';end if;
 if public.cwl_record_strategic_unchanged(c,o,'#P02',cy,1,t,t+interval '3 seconds',valid) then raise exception 'older receipt accepted';end if;
 if public.cwl_record_strategic_unchanged(c,o,'#P02',cy,2,t,t+interval '5 seconds',valid) then raise exception 'wrong revision accepted';end if;
 if public.cwl_record_strategic_unchanged(c,o,'#P08',cy,1,t,t+interval '5 seconds',valid) then raise exception 'wrong tag accepted';end if;
 if public.cwl_record_strategic_unchanged(c,o,'#P02',cy,1,t,t+interval '5 seconds',clock_timestamp()-interval '1 second') then raise exception 'expired receipt accepted';end if;
 candidate:=jsonb_set(s,'{observedAt}',to_jsonb(floor(extract(epoch from t+interval '2 seconds')*1000)));
 if public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,candidate) then raise exception 'older publication overtook unchanged receipt';end if;
 candidate:=jsonb_set(s,'{observedAt}',to_jsonb(floor(extract(epoch from t+interval '6 seconds')*1000)));
 candidate:=jsonb_set(candidate,'{plan,0,lineup}',(select jsonb_agg('p'||i order by i desc) from generate_series(1,15) i));
 if not public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,candidate) then raise exception 'reordered publication rejected';end if;
 select * into b from public.cwl_strategic_assignments where clan_id=c;
 if b.lineup_changed_at is distinct from a.lineup_changed_at or b.calculation_observed_at is distinct from t+interval '6 seconds' then raise exception 'order-only change counted as changed lineup';end if;
 if public.cwl_record_strategic_unchanged(c,o,'#P02',cy,1,t,t+interval '7 seconds',valid) then raise exception 'obsolete snapshot witness accepted';end if;
 candidate:=jsonb_set(candidate,'{observedAt}',to_jsonb(floor(extract(epoch from t+interval '8 seconds')*1000)));
 candidate:=jsonb_set(candidate,'{plan,0,lineup,0}','"p16"');
 -- The repair marker travels with the existing derived snapshot. No new
 -- tables, privileges or writes to the approved profile are required.
 candidate:=candidate||jsonb_build_object('urgentRepair',jsonb_build_object(
   'version',1,'cycleId',cy,'day',1,'warTag','#PQQ','startAt',floor(extract(epoch from valid)*1000),
   'ruleKey',candidate->>'ruleKey','referenceRevision',1,'referenceObservedAt',candidate->'observedAt',
   'lineup',candidate#>'{plan,0,lineup}','lastChange',jsonb_build_object('observedAt',candidate->'observedAt',
   'added',jsonb_build_array('p16'),'removed',jsonb_build_array('p15'),
   'explanation',jsonb_build_object('minimumSwaps',1,'requiredRemovals',jsonb_build_array(jsonb_build_object('id','p15','reason','out')),
   'requiredAdditions','[]'::jsonb,'otherNecessarySwaps',0))));
 candidate:=candidate||jsonb_build_object('_repairReference',jsonb_build_object('cycleId',cy,'revision',1,'observedAt',b.snapshot->'observedAt'));
 if not public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,candidate) then raise exception 'changed lineup rejected';end if;
 -- A later observation with a stale reference must not undo the repair.
 if public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,jsonb_set(candidate,'{observedAt}',to_jsonb(floor(extract(epoch from t+interval '12 seconds')*1000)))) then raise exception 'stale reference accepted';end if;
 if public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,jsonb_set(s,'{observedAt}',to_jsonb(floor(extract(epoch from t+interval '13 seconds')*1000)))) then raise exception 'unguarded ordinary overwrite accepted';end if;
 candidate:=candidate-'_repairReference';
 select * into b from public.cwl_strategic_assignments where clan_id=c;
 if b.lineup_changed_at<=a.lineup_changed_at or b.calculation_observed_at is distinct from t+interval '8 seconds' then raise exception 'real lineup change not stamped';end if;
 if b.snapshot->'urgentRepair' is distinct from candidate->'urgentRepair' then raise exception 'repair marker lost';end if;
 if not public.cwl_record_strategic_unchanged(c,o,'#P02',cy,1,t+interval '8 seconds',t+interval '10 seconds',valid) then raise exception 'repair unchanged receipt rejected';end if;
 select * into b from public.cwl_strategic_assignments where clan_id=c;
 if b.snapshot is distinct from candidate or b.calculation_observed_at is distinct from t+interval '10 seconds' then raise exception 'repair marker changed during no-op';end if;
 if public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,jsonb_set(s,'{observedAt}',to_jsonb(floor(extract(epoch from t+interval '9 seconds')*1000)))) then raise exception 'older ordinary publication overwrote repair';end if;
 -- A fresh witness can explicitly retire protection; a stale witness cannot.
 s:=jsonb_set(s,'{observedAt}',to_jsonb(floor(extract(epoch from t+interval '14 seconds')*1000)));
 if public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,s) then raise exception 'legacy writer cleared marker';end if;
 s:=s||jsonb_build_object('_repairReference',jsonb_build_object('cycleId',cy,'revision',1,'observedAt',candidate->'observedAt'));
 if not public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,s) then raise exception 'fresh guarded retirement rejected';end if;
 if exists(select 1 from public.cwl_strategic_assignments where clan_id=c and (snapshot ? 'urgentRepair' or snapshot ? '_repairReference')) then raise exception 'retired or transport marker persisted';end if;
 -- Restore a fresh protected row for the existing viewer/outsider checks.
 candidate:=jsonb_set(candidate,'{observedAt}',to_jsonb(floor(extract(epoch from t+interval '16 seconds')*1000)));
 candidate:=jsonb_set(candidate,'{urgentRepair,referenceObservedAt}',candidate->'observedAt');
 candidate:=candidate||jsonb_build_object('_repairReference',jsonb_build_object('cycleId',cy,'revision',1,'observedAt',s->'observedAt'));
 if not public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,candidate) then raise exception 'fresh guarded repair rejected';end if;
 if (select revision from public.cwl_cloud_profiles where clan_id=c)<>1 or not exists(select 1 from public.cwl_plan_suggestions where clan_id=c and status='pending') then raise exception 'profile or suggestion changed';end if;
end;$test$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $test$ begin
 if (select count(*) from public.cwl_strategic_assignments where last_calculated_at is not null and snapshot ? 'urgentRepair')<>1 then raise exception 'viewer cannot read timestamps and derived repair';end if;
 if has_function_privilege(current_user,'public.cwl_record_strategic_unchanged(uuid,uuid,text,uuid,bigint,timestamptz,timestamptz,timestamptz)','execute') then raise exception 'viewer can stamp calculation';end if;
end;$test$;
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
do $test$ begin if exists(select 1 from public.cwl_strategic_assignments) then raise exception 'cross tenant leak';end if;end;$test$;
reset role;
rollback;
