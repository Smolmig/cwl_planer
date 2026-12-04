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
declare s jsonb; candidate jsonb; c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; o uuid:='11111111-1111-4111-8111-111111111111'; cy uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'; a public.cwl_strategic_assignments; b public.cwl_strategic_assignments; t timestamptz; valid timestamptz; phase text;
begin
 t:=date_trunc('milliseconds',clock_timestamp()-interval '30 seconds');
 valid:=clock_timestamp()+interval '1 minute';
 s:=jsonb_build_object('source','collector','version',1,'clanId',c,'clanTag','#P02','season',to_char(now(),'YYYY-MM'),'observedAt',floor(extract(epoch from t)*1000),
 'plan',(select jsonb_agg(jsonb_build_object('day',d,'lineup',(select jsonb_agg('p'||i order by i) from generate_series(1,15) i)) order by d) from generate_series(1,5) d),
 'observedRounds',(select jsonb_agg(case when d=1 then jsonb_build_object('day',d,'available',true,'warTag','#PQQ','state','inWar','lineup',(select jsonb_agg('p'||i order by i desc) from generate_series(1,15) i)) when d=2 then jsonb_build_object('day',d,'available',true,'warTag','#PQR','state','preparation') else jsonb_build_object('day',d,'available',false) end order by d) from generate_series(1,5) d),
 'registeredTags',(select jsonb_agg('#P'||substr('0289PYLQGRJCUV',1+(i/13),1)||substr('0289PYLQGRJCUV',1+(i%13),1)) from generate_series(0,15) i),'anchorWarTag','#PQR','ruleKey','fixture');
 if not public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,s) then raise exception 'started war with reordered same roster rejected';end if;
 select * into a from public.cwl_strategic_assignments where clan_id=c;
 foreach phase in array array['inWar','warEnded'] loop
  candidate:=jsonb_set(jsonb_set(s,'{observedAt}',to_jsonb(floor(extract(epoch from t+interval '2 seconds')*1000))),'{observedRounds,0,state}',to_jsonb(phase));
  if public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,jsonb_set(candidate,'{observedRounds,0,lineup,0}','"p16"')) then raise exception 'different actual roster accepted: %',phase;end if;
  if public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,jsonb_set(candidate,'{observedRounds,0,lineup,0}','"p14"')) then raise exception 'duplicate actual roster accepted: %',phase;end if;
  if public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,jsonb_set(candidate,'{observedRounds,0,lineup}','null')) then raise exception 'missing actual roster accepted: %',phase;end if;
  if public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,jsonb_set(candidate,'{plan,0,lineup,0}','"p16"')) then raise exception 'modified planned roster accepted: %',phase;end if;
 end loop;
 select * into b from public.cwl_strategic_assignments where clan_id=c;
 if b.snapshot is distinct from a.snapshot or b.last_calculated_at is distinct from a.last_calculated_at then raise exception 'rejected publication modified stored assignment';end if;
 if not public.cwl_publish_strategic_assignment(c,o,'#P02',cy,1,valid,candidate) then raise exception 'completed war with matching roster rejected';end if;
 if (select revision from public.cwl_cloud_profiles where clan_id=c)<>1 then raise exception 'profile revision changed';end if;
end;$test$;
reset role;
rollback;
