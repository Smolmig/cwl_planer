-- Experimental, disposable SQL UAT only. A request changes no approved input.
-- One bounded record per clan, one ID per accepted request, no client profile.
create table public.cwl_strategic_manual_requests (
 clan_id uuid primary key references public.cwl_clans(id) on delete cascade,
 request_id uuid not null unique default gen_random_uuid(),
 actor_id uuid not null,
 actor_role text not null check(actor_role in ('owner','editor')),
 clan_tag text not null,
 cycle_id uuid not null,
 base_revision bigint not null check(base_revision>=1),
 season text not null,
 locked boolean not null,
 status text not null check(status in ('queued','running','published','unchanged','failed','superseded')),
 requested_at timestamptz not null,
 claimed_at timestamptz,
 finished_at timestamptz
);
alter table public.cwl_strategic_manual_requests enable row level security;
revoke all on public.cwl_strategic_manual_requests from public,anon,authenticated,service_role;
grant select,insert,update on public.cwl_strategic_manual_requests to service_role;
-- Do not expose actor_id or arbitrary requests via Data API. Status RPC below.
create function private.cwl_manual_request_receipt(q public.cwl_strategic_manual_requests)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('requestId',q.request_id,'status',q.status,'revision',q.base_revision,
 'cycleId',q.cycle_id,'requestedAt',q.requested_at,'claimedAt',q.claimed_at,'finishedAt',q.finished_at)
$$;
revoke all on function private.cwl_manual_request_receipt(public.cwl_strategic_manual_requests) from public,anon,authenticated,service_role;
grant usage on schema private to service_role;
grant execute on function private.cwl_manual_request_receipt(public.cwl_strategic_manual_requests) to service_role;

create function private.cwl_request_strategic_recompute(p_clan uuid,p_revision bigint,p_cycle uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.cwl_clans; r public.cwl_plan_review_state; p public.cwl_cloud_profiles;
 m public.cwl_clan_memberships; q public.cwl_strategic_manual_requests; n timestamptz;
 actor uuid:=auth.uid();
begin
 if actor is null or p_clan is null or p_revision is null or p_cycle is null then
  raise exception 'not_authorized' using errcode='42501';end if;
 -- Fail closed on concurrent changes, avoid waiting through a review/profile update.
 select * into r from public.cwl_plan_review_state where clan_id=p_clan for share nowait;
 select * into p from public.cwl_cloud_profiles where clan_id=p_clan for share nowait;
 select * into c from public.cwl_clans where id=p_clan for share nowait;
 select * into m from public.cwl_clan_memberships where clan_id=p_clan and user_id=actor for share nowait;
 if m.user_id is null or m.role not in ('owner','editor') or
 (m.role='owner' and c.owner_user_id is distinct from actor) or
 (m.role='editor' and r.locked is distinct from false)
 then raise exception 'not_authorized' using errcode='42501';end if;
 n:=clock_timestamp();
 if c.id is null or p.clan_id is null or r.clan_id is null or p.revision is distinct from p_revision or
 r.cycle_id is distinct from p_cycle or r.season is distinct from to_char(n at time zone 'UTC','YYYY-MM') or
 coalesce(c.clash_tag,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' or
 p.profile_json#>>'{cwlLive,clanTag}' is distinct from c.clash_tag or
 p.profile_json#>>'{cwlLive,season}' is distinct from r.season or
 p.profile_json#>'{config,strategicAuto}' is distinct from 'true'::jsonb or
 coalesce(p.profile_json#>>'{config,strategicMode}','') not in ('balanced','performance','development') or
 p.profile_json->>'cwlLiveIgnoredSeason'=r.season or
 coalesce(p.profile_json#>'{cocManualEmergency,pending}','false'::jsonb)='true'::jsonb
 then return jsonb_build_object('status','scope_changed');end if;
 -- Pending normal recomputation already has a fast lane. Do not duplicate it.
 if not exists(select 1 from public.cwl_strategic_assignments a where a.clan_id=p_clan
   and a.base_revision=p_revision and a.cycle_id=p_cycle)
 then return jsonb_build_object('status','automatic_pending');end if;
 -- Serialize only intake, not the actual computation. Common global claim lock
 -- also prevents an intake racing the manual worker's initial lease acquisition.
 if not pg_try_advisory_xact_lock(70621,38001) then return jsonb_build_object('status','busy');end if;
 select * into q from public.cwl_strategic_manual_requests where clan_id=p_clan for update nowait;
 if found and q.base_revision=p_revision and q.cycle_id=p_cycle and q.clan_tag=c.clash_tag and q.locked=r.locked
 and exists(select 1 from public.cwl_clan_memberships old_actor where old_actor.clan_id=p_clan and old_actor.user_id=q.actor_id and old_actor.role=q.actor_role
 and ((old_actor.role='owner' and c.owner_user_id=q.actor_id) or (old_actor.role='editor' and not r.locked))) then
  if q.status in ('queued','running') and q.requested_at>n-interval '5 minutes'
  then return private.cwl_manual_request_receipt(q);end if;
  if coalesce(q.finished_at,q.requested_at)>n-interval '60 seconds'
  then return private.cwl_manual_request_receipt(q)||jsonb_build_object('cooldown',true);end if;
 end if;
 insert into public.cwl_strategic_manual_requests as t(clan_id,actor_id,actor_role,clan_tag,cycle_id,base_revision,season,locked,status,requested_at)
 values(p_clan,actor,m.role,c.clash_tag,r.cycle_id,p.revision,r.season,r.locked,'queued',n)
 on conflict(clan_id) do update set request_id=excluded.request_id,actor_id=excluded.actor_id,actor_role=excluded.actor_role,
 clan_tag=excluded.clan_tag,cycle_id=excluded.cycle_id,base_revision=excluded.base_revision,season=excluded.season,
 locked=excluded.locked,status='queued',requested_at=excluded.requested_at,claimed_at=null,finished_at=null
 returning * into q;
 return private.cwl_manual_request_receipt(q);
exception when lock_not_available or deadlock_detected or serialization_failure then
 return jsonb_build_object('status','busy');
end;$$;
revoke all on function private.cwl_request_strategic_recompute(uuid,bigint,uuid) from public,anon,authenticated,service_role;
grant execute on function private.cwl_request_strategic_recompute(uuid,bigint,uuid) to authenticated;
create function public.cwl_request_strategic_recompute(p_clan uuid,p_revision bigint,p_cycle uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select private.cwl_request_strategic_recompute(p_clan,p_revision,p_cycle)
$$;
revoke all on function public.cwl_request_strategic_recompute(uuid,bigint,uuid) from public,anon,authenticated,service_role;
grant execute on function public.cwl_request_strategic_recompute(uuid,bigint,uuid) to authenticated;

create function private.cwl_read_strategic_request(p_clan uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare q public.cwl_strategic_manual_requests; receipt jsonb;
begin
 if auth.uid() is null or not private.cwl_is_member(p_clan) then raise exception 'not_authorized' using errcode='42501';end if;
 select * into q from public.cwl_strategic_manual_requests where clan_id=p_clan;
 if not found then return null;end if;
 receipt:=private.cwl_manual_request_receipt(q);
 if not exists(select 1 from public.cwl_cloud_profiles p join public.cwl_plan_review_state r on r.clan_id=p.clan_id
 join public.cwl_clans c on c.id=p.clan_id where p.clan_id=p_clan and p.revision=q.base_revision and
 r.cycle_id=q.cycle_id and r.season=q.season and r.locked=q.locked and c.clash_tag=q.clan_tag
 and exists(select 1 from public.cwl_clan_memberships m where m.clan_id=q.clan_id and m.user_id=q.actor_id and m.role=q.actor_role
 and ((m.role='owner' and c.owner_user_id=q.actor_id) or (m.role='editor' and not r.locked)))
 and p.profile_json#>'{config,strategicAuto}'='true'::jsonb)
 then return receipt||jsonb_build_object('status','superseded');end if;
 if q.status in ('queued','running') and q.requested_at<=now()-interval '5 minutes'
 then return receipt||jsonb_build_object('status','expired');end if;
 return receipt;
end;$$;
revoke all on function private.cwl_read_strategic_request(uuid) from public,anon,authenticated,service_role;
grant execute on function private.cwl_read_strategic_request(uuid) to authenticated;
create function public.cwl_read_strategic_request(p_clan uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select private.cwl_read_strategic_request(p_clan)
$$;
revoke all on function public.cwl_read_strategic_request(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cwl_read_strategic_request(uuid) to authenticated;

-- Called only after the existing automatic pending claim returned no job.
create function public.cwl_claim_manual_strategic_recompute()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare q public.cwl_strategic_manual_requests; n timestamptz:=clock_timestamp(); affected integer;
begin
 if current_user<>'service_role' or auth.uid() is not null then raise exception 'service_only' using errcode='42501';end if;
 if not pg_try_advisory_xact_lock(70621,38001) then return null;end if;
 select t.* into q from public.cwl_strategic_manual_requests t
 join public.cwl_cloud_profiles p on p.clan_id=t.clan_id
 join public.cwl_plan_review_state r on r.clan_id=t.clan_id
 join public.cwl_clans c on c.id=t.clan_id
 join public.cwl_clan_memberships m on m.clan_id=t.clan_id and m.user_id=t.actor_id
 join public.cwl_strategic_assignments a on a.clan_id=t.clan_id
 left join public.cwl_strategic_recompute_claims old on old.clan_id=t.clan_id
 where t.status='queued' and t.requested_at>n-interval '5 minutes'
 and t.base_revision=p.revision and t.cycle_id=r.cycle_id and t.season=r.season
 and t.season=to_char(n at time zone 'UTC','YYYY-MM') and t.clan_tag=c.clash_tag and t.locked=r.locked
 and m.role=t.actor_role and ((m.role='owner' and c.owner_user_id=t.actor_id) or (m.role='editor' and not r.locked))
 and p.profile_json#>>'{cwlLive,season}'=r.season and p.profile_json#>>'{cwlLive,clanTag}'=c.clash_tag
 and p.profile_json#>'{config,strategicAuto}'='true'::jsonb
 and p.profile_json#>>'{config,strategicMode}' in ('balanced','performance','development')
 and p.profile_json->>'cwlLiveIgnoredSeason' is distinct from r.season
 and coalesce(p.profile_json#>'{cocManualEmergency,pending}','false'::jsonb)<>'true'::jsonb
 and a.base_revision=p.revision and a.cycle_id=r.cycle_id
 and (old.clan_id is null or old.claimed_at<=a.updated_at or old.claimed_at<n-interval '5 minutes')
 order by t.requested_at,t.clan_id limit 1
 for update of t skip locked for share of p,r,c,m skip locked;
 if not found then return null;end if;
 -- The existing automatic queue only claims stale revisions. Manual work
 -- owns its own request lease for a currently valid revision; do not extend
 -- automatic cooldowns or block a newer revision if the profile changes.
 update public.cwl_strategic_manual_requests set status='running',claimed_at=n where request_id=q.request_id;
 get diagnostics affected=row_count;
 if affected<>1 then raise exception 'claim_failed';end if;
 return jsonb_build_object('clanId',q.clan_id,'clanTag',q.clan_tag,'cycleId',q.cycle_id,
 'revision',q.base_revision,'requestId',q.request_id);
end;$$;
revoke all on function public.cwl_claim_manual_strategic_recompute() from public,anon,authenticated,service_role;
grant execute on function public.cwl_claim_manual_strategic_recompute() to service_role;

-- Atomic manual publication: a permission, plan or lease change during
-- computation must not publish the stale manual result. Lock the approved
-- inputs in the existing publication order, then membership and request.
-- The normal publisher remains the sole validator and writer of assignments.
create function public.cwl_publish_manual_strategic_assignment(p_request uuid,p_clan uuid,p_owner uuid,p_tag text,p_cycle uuid,p_revision bigint,p_valid_until timestamptz,p_snapshot jsonb)
returns boolean language plpgsql security invoker set search_path='' as $manual$
declare q public.cwl_strategic_manual_requests; r public.cwl_plan_review_state; p public.cwl_cloud_profiles;
 c public.cwl_clans; m public.cwl_clan_memberships; actor uuid; n timestamptz;
begin
 if current_user<>'service_role' or auth.uid() is not null then raise exception 'service_only' using errcode='42501';end if;
 select actor_id into actor from public.cwl_strategic_manual_requests where request_id=p_request and clan_id=p_clan;
 if actor is null then return false;end if;
 select * into r from public.cwl_plan_review_state where clan_id=p_clan for share nowait;
 select * into p from public.cwl_cloud_profiles where clan_id=p_clan for share nowait;
 select * into c from public.cwl_clans where id=p_clan for share nowait;
 select * into m from public.cwl_clan_memberships where clan_id=p_clan and user_id=actor for share nowait;
 select * into q from public.cwl_strategic_manual_requests where request_id=p_request and clan_id=p_clan for update nowait;
 n:=clock_timestamp();
 if q.request_id is null or q.actor_id is distinct from actor or q.status is distinct from 'running'
 or q.claimed_at is null or q.requested_at<=n-interval '5 minutes'
 or r.clan_id is null or p.clan_id is null or c.id is null or m.user_id is null
 or q.base_revision is distinct from p_revision or q.base_revision is distinct from p.revision
 or q.cycle_id is distinct from p_cycle or q.cycle_id is distinct from r.cycle_id
 or q.clan_tag is distinct from p_tag or q.clan_tag is distinct from c.clash_tag
 or q.season is distinct from r.season or q.season is distinct from to_char(n at time zone 'UTC','YYYY-MM')
 or q.locked is distinct from r.locked or c.owner_user_id is distinct from p_owner
 or m.role is distinct from q.actor_role
 or (m.role='owner' and c.owner_user_id is distinct from actor)
 or (m.role='editor' and r.locked is distinct from false)
 then return false;end if;
 if not public.cwl_publish_strategic_assignment(p_clan,p_owner,p_tag,p_cycle,p_revision,p_valid_until,p_snapshot)
 then return false;end if;
 update public.cwl_strategic_manual_requests set status='published',finished_at=clock_timestamp() where request_id=p_request;
 return true;
exception when lock_not_available or deadlock_detected or serialization_failure then return false;
end;$manual$;
revoke all on function public.cwl_publish_manual_strategic_assignment(uuid,uuid,uuid,text,uuid,bigint,timestamptz,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.cwl_publish_manual_strategic_assignment(uuid,uuid,uuid,text,uuid,bigint,timestamptz,jsonb) to service_role;

create function public.cwl_finish_manual_strategic_recompute(p_request uuid,p_status text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare affected integer;
begin
 if current_user<>'service_role' or auth.uid() is not null then raise exception 'service_only' using errcode='42501';end if;
 if p_status is null or p_status not in ('unchanged','failed','superseded') then return false;end if;
 update public.cwl_strategic_manual_requests t set
 status=case when exists(select 1 from public.cwl_cloud_profiles p join public.cwl_plan_review_state r on r.clan_id=p.clan_id
 join public.cwl_clans c on c.id=p.clan_id where p.clan_id=t.clan_id and p.revision=t.base_revision
 and r.cycle_id=t.cycle_id and r.season=t.season and r.locked=t.locked and c.clash_tag=t.clan_tag
 and exists(select 1 from public.cwl_clan_memberships m where m.clan_id=t.clan_id and m.user_id=t.actor_id and m.role=t.actor_role
 and ((m.role='owner' and c.owner_user_id=t.actor_id) or (m.role='editor' and not r.locked)))
 and p.profile_json#>'{config,strategicAuto}'='true'::jsonb)
 then p_status else 'superseded' end,finished_at=clock_timestamp()
 where t.request_id=p_request and t.status='running';
 get diagnostics affected=row_count;
 return affected=1;
end;$$;
revoke all on function public.cwl_finish_manual_strategic_recompute(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.cwl_finish_manual_strategic_recompute(uuid,text) to service_role;
