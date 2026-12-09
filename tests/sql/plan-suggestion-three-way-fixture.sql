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
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select set_config('test.season',to_char(now() at time zone 'UTC','YYYY-MM'),true);
select set_config('test.base','{"id":"test","config":{"slots":15,"days":7},"members":[{"id":"one","statuses":["auto","auto","auto","auto","auto","auto","auto"]},{"id":"two","statuses":["auto","auto","auto","auto","auto","auto","auto"]}],"cwlLive":{"rounds":[{"day":1,"state":"inWar"},{"day":2,"state":"preparation"}]},"locks":[],"archives":[],"archivedMembers":[]}',true);
insert into public.cwl_cloud_profiles(clan_id,profile_json) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',current_setting('test.base')::jsonb);
insert into public.cwl_plan_review_state(clan_id,cycle_id,season,locked) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select set_config('test.s1',public.cwl_submit_plan_suggestion_checked('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,jsonb_set(current_setting('test.base')::jsonb,'{members,0,statuses,1}','"out"'),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'))::text,true);
select set_config('test.s2',public.cwl_submit_plan_suggestion_checked('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,jsonb_set(current_setting('test.base')::jsonb,'{members,1,statuses,2}','"must"'),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'))::text,true);
select set_config('test.conflict',public.cwl_submit_plan_suggestion_checked('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,jsonb_set(current_setting('test.base')::jsonb,'{members,0,statuses,1}','"must"'),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'))::text,true);
select set_config('test.frozen',public.cwl_submit_plan_suggestion_checked('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,jsonb_set(current_setting('test.base')::jsonb,'{members,0,statuses,0}','"out"'),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'))::text,true);
do $$begin
 if exists(select 1 from public.cwl_plan_suggestions where base_profile is distinct from current_setting('test.base')::jsonb) then raise exception 'wrong baseline';end if;
 if has_table_privilege(current_user,'public.cwl_plan_suggestions','update') then raise exception 'editor can forge baseline';end if;
 begin
  perform public.cwl_preview_plan_suggestion_checked(current_setting('test.s1')::uuid,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'));
  raise exception 'editor preview allowed';
 exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$begin
 begin
  perform public.cwl_resolve_plan_suggestion_checked(current_setting('test.s1')::uuid,true,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'),'{}');
  raise exception 'viewer acceptance allowed';
 exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
update public.cwl_cloud_profiles set profile_json=jsonb_set(profile_json,'{cwlLive,rounds,0,score}','123',true) where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
-- Existing client can accept live-only revision drift.
select public.cwl_resolve_plan_suggestion_checked(current_setting('test.s1')::uuid,true,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'));
select set_config('test.preview',(public.cwl_preview_plan_suggestion_checked(current_setting('test.s2')::uuid,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'))->'profile')::text,true);
-- Another live refresh between preview and accept is allowed.
update public.cwl_cloud_profiles set profile_json=jsonb_set(profile_json,'{cwlLive,rounds,0,score}','124',true) where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select public.cwl_resolve_plan_suggestion_checked(current_setting('test.s2')::uuid,true,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'),current_setting('test.preview')::jsonb);
do $$declare p jsonb;begin
 select profile_json into p from public.cwl_cloud_profiles where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 if p#>>'{members,0,statuses,1}' is distinct from 'out' or p#>>'{members,1,statuses,2}' is distinct from 'must' or p#>>'{cwlLive,rounds,0,score}' is distinct from '124' then raise exception 'merge lost data';end if;
 begin
  perform public.cwl_preview_plan_suggestion_checked(current_setting('test.conflict')::uuid,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'));
  raise exception 'conflicting rule accepted';
 exception when serialization_failure then if sqlerrm<>'suggestion_field_conflict' then raise;end if;end;
 begin
  perform public.cwl_preview_plan_suggestion_checked(current_setting('test.frozen')::uuid,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'));
  raise exception 'frozen day accepted';
 exception when raise_exception then if sqlerrm<>'played_days_changed' then raise;end if;end;
 begin
  perform public.cwl_preview_plan_suggestion_checked(current_setting('test.conflict')::uuid,'cccccccc-cccc-4ccc-8ccc-cccccccccccc',current_setting('test.season'));
  raise exception 'wrong cycle allowed';
 exception when serialization_failure then if sqlerrm<>'stale_plan_cycle' then raise;end if;end;
 if (select count(*) from public.cwl_plan_suggestions where status='accepted')<>2 then raise exception 'unexpected decision count';end if;
end;$$;
-- A new proposal validates against current plan; an independent non-live change
-- during the confirmation invalidates the previously validated candidate.
reset role;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
set local role authenticated;
select set_config('test.race',(select public.cwl_submit_plan_suggestion_checked(clan_id,revision,jsonb_set(profile_json,'{members,1,statuses,3}','"out"'),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'))::text from public.cwl_cloud_profiles),true);
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select set_config('test.racepreview',(public.cwl_preview_plan_suggestion_checked(current_setting('test.race')::uuid,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'))->'profile')::text,true);
update public.cwl_cloud_profiles set profile_json=jsonb_set(profile_json,'{members,0,statuses,4}','"must"') where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
do $$begin
 begin
  perform public.cwl_resolve_plan_suggestion_checked(current_setting('test.race')::uuid,true,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'),current_setting('test.racepreview')::jsonb);
  raise exception 'unreviewed candidate accepted';
 exception when serialization_failure then if sqlerrm<>'suggestion_preview_changed' then raise;end if;end;
 if not exists(select 1 from public.cwl_plan_suggestions where id=current_setting('test.race')::uuid and status='pending') then raise exception 'race lost proposal';end if;
end;$$;
-- A phase transition requires revalidation even if the change is on a different day.
select set_config('test.phasepreview',(public.cwl_preview_plan_suggestion_checked(current_setting('test.race')::uuid,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'))->'profile')::text,true);
update public.cwl_cloud_profiles set profile_json=jsonb_set(profile_json,'{cwlLive,rounds,1,state}','"inWar"') where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
do $$begin
 begin
  perform public.cwl_resolve_plan_suggestion_checked(current_setting('test.race')::uuid,true,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'),current_setting('test.phasepreview')::jsonb);
  raise exception 'phase transition ignored';
 exception when serialization_failure then if sqlerrm<>'suggestion_preview_changed' then raise;end if;end;
 if not exists(select 1 from public.cwl_plan_suggestions where id=current_setting('test.race')::uuid and status='pending') then raise exception 'phase change lost proposal';end if;
end;$$;
select set_config('test.phasefresh',(public.cwl_preview_plan_suggestion_checked(current_setting('test.race')::uuid,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'))->'profile')::text,true);
select public.cwl_resolve_plan_suggestion_checked(current_setting('test.race')::uuid,true,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_setting('test.season'),current_setting('test.phasefresh')::jsonb);
do $$begin
 if not exists(select 1 from public.cwl_cloud_profiles where profile_json#>>'{cwlLive,rounds,1,state}'='inWar' and profile_json#>>'{members,1,statuses,3}'='out') then raise exception 'phase or merged rule lost';end if;
end;$$;
rollback;
