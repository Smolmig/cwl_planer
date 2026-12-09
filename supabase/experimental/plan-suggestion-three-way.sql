-- #410: preserve verified submission baseline, merge intent on current profile.
-- Apply only after isolated SQL and client tests; deploy schema before client.
alter table public.cwl_plan_suggestions add column base_profile jsonb;
create function private.cwl_capture_suggestion_base() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 select profile_json into new.base_profile from public.cwl_cloud_profiles
 where clan_id=new.clan_id and revision=new.base_revision for share;
 if new.base_profile is null then raise exception 'stale_revision' using errcode='40001'; end if;
 return new;
end;$$;
revoke all on function private.cwl_capture_suggestion_base() from public,anon,authenticated;
create trigger cwl_capture_suggestion_base before insert on public.cwl_plan_suggestions
 for each row execute function private.cwl_capture_suggestion_base();

-- SQL NULL represents a missing key, JSON null is a real value.
create function private.cwl_suggestion_value(b jsonb,d jsonb,r jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
begin
 if d is not distinct from b then return r; end if;
 if r is not distinct from b or r is not distinct from d then return d; end if;
 raise exception 'suggestion_field_conflict' using errcode='40001';
end;$$;
revoke all on function private.cwl_suggestion_value(jsonb,jsonb,jsonb) from public,anon,authenticated;

create function private.cwl_suggestion_merge_object(b jsonb,d jsonb,r jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare k text; v jsonb; result jsonb:=r;
begin
 if jsonb_typeof(b) is distinct from 'object' or jsonb_typeof(d) is distinct from 'object'
    or jsonb_typeof(r) is distinct from 'object' then return private.cwl_suggestion_value(b,d,r); end if;
 for k in select jsonb_object_keys(b||d) loop
  v:=private.cwl_suggestion_value(b->k,d->k,r->k);
  if v is null then result:=result-k; else result:=jsonb_set(result,array[k],v,true); end if;
 end loop;
 return result;
end;$$;
revoke all on function private.cwl_suggestion_merge_object(jsonb,jsonb,jsonb) from public,anon,authenticated;

create function private.cwl_merge_plan_suggestion(b jsonb,d jsonb,r jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare result jsonb:=r; k text; v jsonb; bm jsonb; dm jsonb; rm jsonb; mm jsonb;
 bi jsonb; di jsonb; ri jsonb; roster jsonb:='[]'; statuses jsonb; i integer;
 frozen boolean; round_row jsonb;
begin
 if jsonb_typeof(b) is distinct from 'object' or jsonb_typeof(d) is distinct from 'object'
    or jsonb_typeof(r) is distinct from 'object' or b->'id' is distinct from d->'id'
    or b->'id' is distinct from r->'id' then raise exception 'suggestion_base_unavailable';end if;
 -- Never replay protected history or a stale live payload. Newer protected data is retained.
 foreach k in array array['locks','archives','archivedMembers'] loop
  if d->k is distinct from b->k then raise exception 'played_days_changed';end if;
 end loop;
 for k in select jsonb_object_keys(b||d) loop
  if k=any(array['members','locks','archives','archivedMembers','cwlLive','updatedAt']) then continue;end if;
  if k='config' then v:=private.cwl_suggestion_merge_object(b->k,d->k,r->k);
  else v:=private.cwl_suggestion_value(b->k,d->k,r->k);end if;
  if v is null then result:=result-k;else result:=jsonb_set(result,array[k],v,true);end if;
 end loop;
 -- Strategic snapshots are bound to live evidence; do not rebase a changed snapshot across it.
 if d->'strategicPlan' is distinct from b->'strategicPlan' and
    r->'cwlLive' is distinct from b->'cwlLive' then raise exception 'suggestion_strategic_outdated';end if;
 if jsonb_typeof(b->'members') is distinct from 'array' or jsonb_typeof(d->'members') is distinct from 'array'
    or jsonb_typeof(r->'members') is distinct from 'array' then raise exception 'suggestion_base_unavailable';end if;
 -- Use stable member IDs, not array positions. Conservative roster changes:
 -- additions/removals are not automatically combined with concurrent roster/member changes.
 select coalesce(jsonb_agg(x->'id' order by x->>'id'),'[]') into bi from jsonb_array_elements(b->'members') x;
 select coalesce(jsonb_agg(x->'id' order by x->>'id'),'[]') into di from jsonb_array_elements(d->'members') x;
 select coalesce(jsonb_agg(x->'id' order by x->>'id'),'[]') into ri from jsonb_array_elements(r->'members') x;
 if exists(select 1 from (select x->>'id' id,count(*) n from jsonb_array_elements(b->'members') x group by 1
 union all select x->>'id',count(*) from jsonb_array_elements(d->'members') x group by 1
 union all select x->>'id',count(*) from jsonb_array_elements(r->'members') x group by 1) q where id is null or id='' or n>1) then
  raise exception 'suggestion_base_unavailable';end if;
 if bi is distinct from di or bi is distinct from ri then
  roster:=private.cwl_suggestion_value(b->'members',d->'members',r->'members');
 else
  for rm in select x from jsonb_array_elements(r->'members') x loop
   select x into bm from jsonb_array_elements(b->'members') x where x->>'id'=rm->>'id';
   select x into dm from jsonb_array_elements(d->'members') x where x->>'id'=rm->>'id';
   mm:=private.cwl_suggestion_merge_object(bm-'statuses',dm-'statuses',rm-'statuses');
   if jsonb_typeof(bm->'statuses')='array' and jsonb_typeof(dm->'statuses')='array' and jsonb_typeof(rm->'statuses')='array'
     and jsonb_array_length(bm->'statuses')=7 and jsonb_array_length(dm->'statuses')=7 and jsonb_array_length(rm->'statuses')=7 then
    statuses:='[]';
    for i in 0..6 loop
     v:=private.cwl_suggestion_value(bm->'statuses'->i,dm->'statuses'->i,rm->'statuses'->i);
     if v is distinct from rm->'statuses'->i and v not in ('"auto"'::jsonb,'"must"'::jsonb,'"out"'::jsonb) then raise exception 'invalid_plan_suggestion';end if;
     statuses:=statuses||jsonb_build_array(v);
    end loop;
   else statuses:=private.cwl_suggestion_value(bm->'statuses',dm->'statuses',rm->'statuses');end if;
   if statuses is not null then mm:=jsonb_set(mm,'{statuses}',statuses,true);end if;
   roster:=roster||jsonb_build_array(mm);
  end loop;
 end if;
 result:=jsonb_set(result,'{members}',roster,false);
 -- Verify actual proposed writes do not alter started-day rules, including a war
 -- that began after submission. Existing locked lineups and live evidence stay intact.
 for i in 0..6 loop
  frozen:=coalesce(r->'locks'->i->>'locked'='true',false) or exists(
    select 1 from jsonb_array_elements(case when jsonb_typeof(r->'cwlLive'->'rounds')='array' then r->'cwlLive'->'rounds' else '[]'::jsonb end) x
    where x->>'day'=(i+1)::text and x->>'state' in ('inWar','warEnded'));
  if frozen then
   if exists(select 1 from jsonb_array_elements(r->'members') rm0
     join jsonb_array_elements(roster) mm0 on rm0->>'id'=mm0->>'id'
     where rm0->'statuses'->i is distinct from mm0->'statuses'->i) then raise exception 'played_days_changed';end if;
   if exists(select 1 from jsonb_array_elements(r->'members') rm0 where not exists(
     select 1 from jsonb_array_elements(roster) mm0 where mm0->>'id'=rm0->>'id')) then raise exception 'played_days_changed';end if;
  end if;
 end loop;
 return result;
end;$$;
revoke all on function private.cwl_merge_plan_suggestion(jsonb,jsonb,jsonb) from public,anon,authenticated;

-- Bind acceptance to meaningful live phase / started roster, not score polling.
create function private.cwl_suggestion_phase_key(p jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select jsonb_build_object('season',p->'cwlLive'->'season','clanTag',p->'cwlLive'->'clanTag',
  'warCount',p->'cwlLive'->'warCount','ignored',p->'cwlLiveIgnoredSeason',
  'rounds',coalesce((select jsonb_agg(jsonb_build_array(r->'day',r->'available',r->'warTag',r->'state',
    r->'teamSize',r->'startTime',r->'clan'->'tag',r->'opponent'->'tag',
    case when r->>'state' in ('inWar','warEnded') then
     coalesce((select jsonb_agg(m->>'tag' order by m->>'tag') from jsonb_array_elements(
      case when jsonb_typeof(r->'clan'->'members')='array' then r->'clan'->'members' else '[]'::jsonb end) m),'[]'::jsonb)
    else null end) order by ord)
    from jsonb_array_elements(case when jsonb_typeof(p->'cwlLive'->'rounds')='array'
      then p->'cwlLive'->'rounds' else '[]'::jsonb end) with ordinality as rounds(r,ord)),'[]'::jsonb));
$$;
revoke all on function private.cwl_suggestion_phase_key(jsonb) from public,anon,authenticated;

-- One authorization/locking path for preview and commit. Existing checked RPC
-- retains its signature; a new explicit overload binds confirmation to the validated candidate.
create function private.cwl_review_suggestion_candidate(p_suggestion uuid,p_expected_cycle uuid,p_expected_season text,
 p_accept boolean,p_preview boolean,p_expected_profile jsonb,p_legacy boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.cwl_plan_suggestions; st public.cwl_plan_review_state; pr public.cwl_cloud_profiles;
 cid uuid; b jsonb; candidate jsonb;
begin
 select clan_id into cid from public.cwl_plan_suggestions where id=p_suggestion;
 if cid is null or auth.uid() is null or not private.cwl_is_owner(cid) then raise exception 'owner_only' using errcode='42501';end if;
 select * into st from public.cwl_plan_review_state where clan_id=cid for share;
 select * into s from public.cwl_plan_suggestions where id=p_suggestion for update;
 if st.clan_id is null or st.cycle_id is distinct from s.cycle_id or not st.locked
   or (not p_legacy and (st.cycle_id is distinct from p_expected_cycle or st.season is distinct from p_expected_season)) then
   raise exception 'stale_plan_cycle' using errcode='40001';end if;
 if st.season<>to_char(now() at time zone 'UTC','YYYY-MM') or private.cwl_review_last_round_ended(cid,st.season) then raise exception 'cwl_season_finished' using errcode='42501';end if;
 if s.status is distinct from 'pending' then raise exception 'suggestion_already_decided';end if;
 if p_accept is null then raise exception 'invalid_plan_action';end if;
 if p_accept then
  select * into pr from public.cwl_cloud_profiles where clan_id=cid for update;
  if not found then raise exception 'suggestion_base_unavailable';end if;
  b:=s.base_profile;
  if b is null then
   if pr.revision=s.base_revision then b:=pr.profile_json;
   else select profile_json into b from public.cwl_profile_snapshots where clan_id=cid and revision=s.base_revision;end if;
  end if;
  if b is null then raise exception 'suggestion_base_unavailable' using errcode='40001';end if;
  candidate:=private.cwl_merge_plan_suggestion(b,s.suggested_profile,pr.profile_json);
  if p_preview then return jsonb_build_object('profile',candidate,'current',pr.profile_json,'revision',pr.revision);end if;
  if p_legacy then
   -- Old clients validated the original whole draft, not a newly merged plan.
   -- Permit only identical planning content (live-only updates), otherwise require new client.
   if (candidate-array['cwlLive','updatedAt']) is distinct from (s.suggested_profile-array['cwlLive','updatedAt'])
      or private.cwl_suggestion_phase_key(b) is distinct from private.cwl_suggestion_phase_key(candidate) then
    raise exception 'suggestion_preview_required' using errcode='40001';end if;
  elsif p_expected_profile is null or
     (candidate-array['cwlLive','updatedAt']) is distinct from (p_expected_profile-array['cwlLive','updatedAt'])
     or private.cwl_suggestion_phase_key(candidate) is distinct from private.cwl_suggestion_phase_key(p_expected_profile) then
   raise exception 'suggestion_preview_changed' using errcode='40001';
  end if;
  if candidate is distinct from pr.profile_json then
   update public.cwl_cloud_profiles set profile_json=candidate where clan_id=cid;
  end if;
 end if;
 update public.cwl_plan_suggestions set status=case when p_accept then 'accepted' else 'rejected' end,
   decided_at=now(),decided_by=auth.uid() where id=s.id;
 return jsonb_build_object('status',case when p_accept then 'accepted' else 'rejected' end);
end;$$;
revoke all on function private.cwl_review_suggestion_candidate(uuid,uuid,text,boolean,boolean,jsonb,boolean) from public,anon,authenticated;

create or replace function public.cwl_resolve_plan_suggestion(p_suggestion uuid,p_accept boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 return private.cwl_review_suggestion_candidate(p_suggestion,null,null,p_accept,false,null,true);
end;$$;
-- Legacy RPC is still callable only through its checked wrapper.
revoke all on function public.cwl_resolve_plan_suggestion(uuid,boolean) from public,anon,authenticated;

create function public.cwl_preview_plan_suggestion_checked(p_suggestion uuid,p_expected_cycle uuid,p_expected_season text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 return private.cwl_review_suggestion_candidate(p_suggestion,p_expected_cycle,p_expected_season,true,true,null,false);
end;$$;
revoke all on function public.cwl_preview_plan_suggestion_checked(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.cwl_preview_plan_suggestion_checked(uuid,uuid,text) to authenticated;

create function public.cwl_resolve_plan_suggestion_checked(p_suggestion uuid,p_accept boolean,p_expected_cycle uuid,p_expected_season text,p_expected_profile jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 return private.cwl_review_suggestion_candidate(p_suggestion,p_expected_cycle,p_expected_season,p_accept,false,p_expected_profile,false);
end;$$;
revoke all on function public.cwl_resolve_plan_suggestion_checked(uuid,boolean,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.cwl_resolve_plan_suggestion_checked(uuid,boolean,uuid,text,jsonb) to authenticated;
