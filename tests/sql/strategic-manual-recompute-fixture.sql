begin;
insert into auth.users(id,email) values
 ('11111111-1111-4111-8111-111111111111','owner@synthetic.invalid'),
 ('22222222-2222-4222-8222-222222222222','editor@synthetic.invalid'),
 ('33333333-3333-4333-8333-333333333333','viewer@synthetic.invalid'),
 ('44444444-4444-4444-8444-444444444444','outsider@synthetic.invalid');
insert into public.cwl_clans(id,name,owner_user_id,clash_tag) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Synthetic','11111111-1111-4111-8111-111111111111','#P02');
insert into public.cwl_clan_memberships(clan_id,user_id,role) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','editor'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','33333333-3333-4333-8333-333333333333','viewer');
insert into public.cwl_plan_review_state(clan_id,cycle_id,season,locked) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM'),true);
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into public.cwl_cloud_profiles(clan_id,profile_json) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',jsonb_build_object('config',jsonb_build_object('strategicAuto',true,'strategicMode','balanced','days',7,'slots',15),
 'cwlLive',jsonb_build_object('season',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM'),'clanTag','#P02'),
 'members',(select jsonb_agg(jsonb_build_object('id','p'||i)) from generate_series(1,15) i)));
-- The real publication RPC is tested by strategic-assignment-fixture. This
-- synthetic row is intentionally only the queue's current-result witness.
set local role authenticated;
do $$declare a jsonb;begin
 a:=public.cwl_request_strategic_recompute('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
 if a->>'status' is distinct from 'automatic_pending' then raise exception 'duplicate automatic job';end if;
 a:=public.cwl_request_strategic_recompute('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',2,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
 if a->>'status' is distinct from 'scope_changed' then raise exception 'stale revision accepted';end if;
 if has_table_privilege(current_user,'public.cwl_strategic_manual_requests','select') or
 has_function_privilege(current_user,'public.cwl_claim_manual_strategic_recompute()','execute') or
 has_function_privilege(current_user,'public.cwl_finish_manual_strategic_recompute(uuid,text)','execute') or
 has_function_privilege(current_user,'public.cwl_publish_manual_strategic_assignment(uuid,uuid,uuid,text,uuid,bigint,timestamptz,jsonb)','execute')
 then raise exception 'client can bypass queue';end if;
end;$$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
insert into public.cwl_strategic_assignments(clan_id,cycle_id,base_revision,observed_at,snapshot)
 values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',1,clock_timestamp()-interval '1 minute',
 jsonb_build_object('clanTag','#P02','season',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM')));
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$begin
 begin perform public.cwl_request_strategic_recompute('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');raise exception 'locked editor allowed';
 exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$begin
 begin perform public.cwl_request_strategic_recompute('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');raise exception 'viewer allowed';
 exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
do $$begin
 begin perform public.cwl_read_strategic_request('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');raise exception 'outsider read allowed';
 exception when insufficient_privilege then null;end;
 begin perform public.cwl_request_strategic_recompute('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');raise exception 'outsider request allowed';
 exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$declare a jsonb;b jsonb;begin
 a:=public.cwl_request_strategic_recompute('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
 b:=public.cwl_request_strategic_recompute('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
 if a->>'status' is distinct from 'queued' or a->>'requestId' is null or a is distinct from b then raise exception 'dedupe failed';end if;
 perform set_config('test.request',a->>'requestId',true);
end;$$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$declare a jsonb;begin
 a:=public.cwl_claim_manual_strategic_recompute();
 if a->>'requestId' is distinct from current_setting('test.request') then raise exception 'claim wrong';end if;
 if public.cwl_claim_manual_strategic_recompute() is not null then raise exception 'double claim';end if;
 if not public.cwl_finish_manual_strategic_recompute(current_setting('test.request')::uuid,'unchanged') then raise exception 'finish wrong';end if;
 if public.cwl_finish_manual_strategic_recompute(current_setting('test.request')::uuid,'published') then raise exception 'late receipt accepted';end if;
end;$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$declare a jsonb;begin
 a:=public.cwl_request_strategic_recompute('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
 if a->>'status' is distinct from 'unchanged' or a->>'cooldown' is distinct from 'true' or a->>'requestId' is distinct from current_setting('test.request') then raise exception 'cooldown wrong';end if;
end;$$;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$declare a jsonb;begin
 a:=public.cwl_read_strategic_request('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
 if a->>'status' is distinct from 'unchanged' or a ? 'actor_id' or a ? 'actorId' then raise exception 'receipt wrong or actor leaked';end if;
end;$$;
reset role;
update public.cwl_plan_review_state set locked=false where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$declare a jsonb;begin
 a:=public.cwl_request_strategic_recompute('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
 if a->>'status' is distinct from 'queued' or a->>'requestId' is not distinct from current_setting('test.request') then raise exception 'new scope wrong';end if;
 perform set_config('test.second',a->>'requestId',true);
end;$$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $claim$begin
 if (public.cwl_claim_manual_strategic_recompute()->>'requestId') is distinct from current_setting('test.second') then raise exception 'editor claim failed';end if;
end;$claim$;
reset role;
update public.cwl_clan_memberships set role='viewer' where user_id='22222222-2222-4222-8222-222222222222';
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$begin if public.cwl_claim_manual_strategic_recompute() is not null then raise exception 'revoked actor claimed';end if;end;$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$begin
 if public.cwl_read_strategic_request('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')->>'status' is distinct from 'superseded' then raise exception 'stale actor status';end if;
end;$$;
reset role;
-- No queue operation changes the approved inputs, proposals or derived row.
do $$begin
 if (select revision from public.cwl_cloud_profiles)<>1 or
 (select base_revision from public.cwl_strategic_assignments)<>1 or
 exists(select 1 from public.cwl_strategic_recompute_claims)
 then raise exception 'queue mutated existing state';end if;
end;$$;
-- A fully valid candidate must fail if the requesting editor has been
-- revoked after claim; the owner may immediately replace that stale job.
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $test$
declare s jsonb; c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; o uuid:='11111111-1111-4111-8111-111111111111'; cy uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
begin
 s:=jsonb_build_object('source','collector','version',1,'clanId',c,'clanTag','#P02','season',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM'),
 'observedAt',floor(extract(epoch from clock_timestamp())*1000),
 'plan',(select jsonb_agg(jsonb_build_object('day',d,'lineup',(select jsonb_agg('p'||i) from generate_series(1,15) i)) order by d) from generate_series(1,7) d),
 'observedRounds',(select jsonb_agg(case when d=1 then jsonb_build_object('day',d,'available',true,'warTag','#PQQ','state','preparation') else jsonb_build_object('day',d,'available',false) end order by d) from generate_series(1,7) d),
 'registeredTags',(select jsonb_agg('#P'||substr('0289PYLQGRJCUV',1+(i/13),1)||substr('0289PYLQGRJCUV',1+(i%13),1)) from generate_series(0,14) i),
 'anchorWarTag','#PQQ','ruleKey','fixture');
 perform set_config('test.snapshot',s::text,true);
 if public.cwl_publish_manual_strategic_assignment(current_setting('test.second')::uuid,c,o,'#P02',cy,1,clock_timestamp()+interval '1 minute',s) then raise exception 'revoked editor published';end if;
 if exists(select 1 from public.cwl_strategic_assignments where snapshot->>'source'='collector') then raise exception 'revoked actor changed assignment';end if;
 if public.cwl_finish_manual_strategic_recompute(current_setting('test.second')::uuid,'published') then raise exception 'forged publication receipt';end if;
end;$test$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $claim$declare a jsonb;begin
 a:=public.cwl_request_strategic_recompute('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
 if a->>'status' is distinct from 'queued' or a->>'requestId' is not distinct from current_setting('test.second') then raise exception 'revoked actor blocked new owner job';end if;
 perform set_config('test.third',a->>'requestId',true);
end;$claim$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $test$
declare s jsonb:=current_setting('test.snapshot')::jsonb; c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; o uuid:='11111111-1111-4111-8111-111111111111'; cy uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'; q uuid:=current_setting('test.third')::uuid;
begin
 if (public.cwl_claim_manual_strategic_recompute()->>'requestId') is distinct from q::text then raise exception 'owner replacement not claimed';end if;
 if public.cwl_publish_manual_strategic_assignment(current_setting('test.second')::uuid,c,o,'#P02',cy,1,clock_timestamp()+interval '1 minute',s) then raise exception 'old request published';end if;
 if public.cwl_publish_manual_strategic_assignment(q,c,o,'#P02',cy,2,clock_timestamp()+interval '1 minute',s) then raise exception 'wrong manual revision accepted';end if;
 if public.cwl_publish_manual_strategic_assignment(q,c,o,'#P02',cy,1,clock_timestamp()+interval '1 minute',jsonb_set(s,'{plan,0,lineup}','["foreign"]')) then raise exception 'manual wrapper bypassed lineup validation';end if;
 -- An expired lease must never publish; restore the original fixture clock
 -- only to exercise the separate valid publication path in this transaction.
 update public.cwl_strategic_manual_requests set requested_at=clock_timestamp()-interval '6 minutes' where request_id=q;
 if public.cwl_publish_manual_strategic_assignment(q,c,o,'#P02',cy,1,clock_timestamp()+interval '1 minute',s) then raise exception 'expired lease published';end if;
 update public.cwl_strategic_manual_requests set requested_at=claimed_at where request_id=q;
 if not public.cwl_publish_manual_strategic_assignment(q,c,o,'#P02',cy,1,clock_timestamp()+interval '1 minute',s) then raise exception 'valid owner publication rejected';end if;
 if not exists(select 1 from public.cwl_strategic_manual_requests where request_id=q and status='published' and finished_at is not null) then raise exception 'publication receipt not atomic';end if;
 if public.cwl_publish_manual_strategic_assignment(q,c,o,'#P02',cy,1,clock_timestamp()+interval '1 minute',s) then raise exception 'completed job published again';end if;
 if (select revision from public.cwl_cloud_profiles where clan_id=c)<>1 then raise exception 'manual publication changed approved input';end if;
end;$test$;
reset role;
rollback;
