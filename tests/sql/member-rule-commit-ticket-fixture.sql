\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values
 ('11111111-1111-4111-8111-111111111111','owner@synthetic.invalid'),
 ('22222222-2222-4222-8222-222222222222','editor@synthetic.invalid'),
 ('33333333-3333-4333-8333-333333333333','viewer@synthetic.invalid');
insert into public.cwl_clans(id,name,owner_user_id,clash_tag) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Synthetic','11111111-1111-4111-8111-111111111111','#P02');
insert into public.cwl_clan_memberships(clan_id,user_id,role) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','editor'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','33333333-3333-4333-8333-333333333333','viewer');
insert into public.cwl_plan_review_state(clan_id,cycle_id,season,locked) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM'),false);
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select set_config('test.base',jsonb_build_object('id','p','config',jsonb_build_object('days',7,'slots',15),
 'cwlLive',jsonb_build_object('season',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM'),'clanTag','#P02'),
 'members',jsonb_build_array(jsonb_build_object('id','m1','participating',true,'fixed',false,'statuses','["auto","auto","auto","auto","auto","auto","auto"]'::jsonb)))::text,true);
select set_config('test.candidate',jsonb_set(current_setting('test.base')::jsonb,'{members,0,statuses,1}','"out"')::text,true);
insert into public.cwl_cloud_profiles(clan_id,profile_json) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',current_setting('test.base')::jsonb);
-- Convenience helper for fixtures only. Invoker, so it cannot bypass grants.
create function pg_temp.issue_test(p_revision bigint,p_base jsonb,p_new jsonb,p_actor uuid default '22222222-2222-4222-8222-222222222222')
returns uuid language sql security invoker as $$
 select public.cwl_issue_member_rule_ticket(p_actor,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','#P02','editor',
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM'),false,
 p_revision,p_base,p_new,p_base is distinct from p_new,clock_timestamp()+interval '10 seconds')
$$;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
select set_config('test.ticket1',pg_temp.issue_test(1,current_setting('test.base')::jsonb,current_setting('test.candidate')::jsonb)::text,true);
select set_config('test.stale',pg_temp.issue_test(1,current_setting('test.base')::jsonb,current_setting('test.candidate')::jsonb)::text,true);
do $$begin
 begin
 perform pg_temp.issue_test(1,current_setting('test.base')::jsonb,jsonb_set(current_setting('test.candidate')::jsonb,'{config,slots}','30'));
 raise exception 'forged config accepted';
 exception when invalid_parameter_value then null;end;
end;$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$begin
 if has_function_privilege(current_user,'public.cwl_issue_member_rule_ticket(uuid,uuid,text,text,uuid,text,boolean,bigint,jsonb,jsonb,boolean,timestamptz)','execute')
 or has_table_privilege(current_user,'private.cwl_member_rule_commit_tickets','select')
 or has_table_privilege(current_user,'private.cwl_member_rule_commit_tickets','insert')
 then raise exception 'browser can forge/read tickets';end if;
 if public.cwl_redeem_member_rule_ticket(current_setting('test.ticket1')::uuid) <> '{"ok":false,"written":false}'::jsonb then raise exception 'viewer stole ticket';end if;
end;$$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$begin
 if public.cwl_redeem_member_rule_ticket(current_setting('test.ticket1')::uuid) <> '{"ok":true,"written":true,"revision":2}'::jsonb then raise exception 'valid write rejected';end if;
 if public.cwl_redeem_member_rule_ticket(current_setting('test.ticket1')::uuid) <> '{"ok":false,"written":false}'::jsonb then raise exception 'replay accepted';end if;
 if public.cwl_redeem_member_rule_ticket(current_setting('test.stale')::uuid) <> '{"ok":false,"written":false}'::jsonb then raise exception 'stale revision accepted';end if;
 if not exists(select 1 from public.cwl_cloud_profiles where revision=2 and updated_by=auth.uid() and profile_json=current_setting('test.candidate')::jsonb) then raise exception 'wrong actor or profile';end if;
end;$$;
reset role;
set local role service_role;
select set_config('test.noop',pg_temp.issue_test(2,current_setting('test.candidate')::jsonb,current_setting('test.candidate')::jsonb)::text,true);
select set_config('test.lock',pg_temp.issue_test(2,current_setting('test.candidate')::jsonb,current_setting('test.base')::jsonb)::text,true);
select set_config('test.role',pg_temp.issue_test(2,current_setting('test.candidate')::jsonb,current_setting('test.base')::jsonb)::text,true);
select set_config('test.expired',pg_temp.issue_test(2,current_setting('test.candidate')::jsonb,current_setting('test.base')::jsonb)::text,true);
select set_config('test.cycle',pg_temp.issue_test(2,current_setting('test.candidate')::jsonb,current_setting('test.base')::jsonb)::text,true);
reset role;
set local role authenticated;
do $$begin
 if public.cwl_redeem_member_rule_ticket(current_setting('test.noop')::uuid) <> '{"ok":true,"written":false,"revision":2}'::jsonb then raise exception 'no-op wrong';end if;
end;$$;
reset role;
update public.cwl_plan_review_state set locked=true where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
do $$begin
 if public.cwl_redeem_member_rule_ticket(current_setting('test.lock')::uuid) <> '{"ok":false,"written":false}'::jsonb then raise exception 'lock race accepted';end if;
end;$$;
reset role;
update public.cwl_plan_review_state set locked=false where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
update public.cwl_clan_memberships set role='viewer' where user_id='22222222-2222-4222-8222-222222222222';
set local role authenticated;
do $$begin
 if public.cwl_redeem_member_rule_ticket(current_setting('test.role')::uuid) <> '{"ok":false,"written":false}'::jsonb then raise exception 'revoked role accepted';end if;
end;$$;
reset role;
update public.cwl_clan_memberships set role='editor' where user_id='22222222-2222-4222-8222-222222222222';
update private.cwl_member_rule_commit_tickets set valid_until=clock_timestamp()-interval '1 second' where id=current_setting('test.expired')::uuid;
set local role authenticated;
do $$begin
 if public.cwl_redeem_member_rule_ticket(current_setting('test.expired')::uuid) <> '{"ok":false,"written":false}'::jsonb then raise exception 'expired ticket accepted';end if;
end;$$;
reset role;
update public.cwl_plan_review_state set cycle_id=gen_random_uuid() where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set local role authenticated;
do $$begin
 if public.cwl_redeem_member_rule_ticket(current_setting('test.cycle')::uuid) <> '{"ok":false,"written":false}'::jsonb then raise exception 'stale cycle accepted';end if;
 if not exists(select 1 from public.cwl_cloud_profiles where revision=2 and profile_json=current_setting('test.candidate')::jsonb) then raise exception 'rejected ticket changed data';end if;
end;$$;
reset role;
do $$begin
 if (select count(*) from public.cwl_change_events where revision=2 and actor_id='22222222-2222-4222-8222-222222222222')<>1 then raise exception 'audit missing or duplicate';end if;
 if not exists(select 1 from public.cwl_profile_snapshots where revision=1 and profile_json=current_setting('test.base')::jsonb) then raise exception 'snapshot missing';end if;
 if exists(select 1 from public.cwl_change_events where revision>2) then raise exception 'no-op or rejected ticket audited as write';end if;
end;$$;
\if :{?keep_fixture}
commit;
\else
rollback;
\endif
