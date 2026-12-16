-- Run as database administrator. Exercise the actual authenticated policies.
begin;
do $$
declare u record; n int:=0; affected int; own uuid; other uuid;
begin
 if to_regprocedure('cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()') is null then raise exception 'Missing staging marker'; end if;
 for u in select id,email from auth.users where email in
 ('owner@cwl.example.invalid','vize@cwl.example.invalid','beobachter@cwl.example.invalid','owner-b@cwl.example.invalid') loop
  n:=n+1;
  own:='00000000-0000-4000-8000-000000000001';
  other:='00000000-0000-4000-8000-000000000002';
  if u.email='owner-b@cwl.example.invalid' then other:=own;own:='00000000-0000-4000-8000-000000000002'; end if;
  perform set_config('request.jwt.claim.sub',u.id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u.id,'role','authenticated')::text,true);
  set local role authenticated;
  if (select count(*) from public.cwl_cloud_profiles)<>1 or
     (select count(*) from public.cwl_cloud_profiles where clan_id=own and jsonb_array_length(profile_json->'members')=18)<>1 or
     (select count(*) from public.cwl_stat_wars)<>2 or
     exists(select from public.cwl_stat_wars where clan_id=other) or
     (select count(*) from private.cwl_ranked_tournament_facts)<>2 or
     (select count(*) from public.cwl_activity_campaigns)<>(case when u.email like 'owner%' then 1 else 0 end)
  then raise exception 'Isolation failed %',u.email; end if;
  update public.cwl_stat_wars set opponent_name='probe' where clan_id=other;
  if found then raise exception 'Cross-clan write'; end if;
  update public.cwl_stat_wars set opponent_name='probe' where clan_id=own;
  get diagnostics affected=row_count;
  if affected<>(case when u.email like 'beobachter%' then 0 else 2 end) then raise exception 'Write policy %',u.email; end if;
  reset role;
 end loop;
 if n<>4 then raise exception 'Missing test logins'; end if;
end $$;
select '4 role probes passed' as result;
rollback;
