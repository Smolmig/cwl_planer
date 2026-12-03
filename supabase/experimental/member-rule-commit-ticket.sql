-- EXPERIMENTAL: disposable SQL/Auth CI only. Not a production migration.
-- Trusted server issues an exact, short-lived ticket after independent validation.
-- Redeem with the real user's JWT; never spoof auth.uid() or bypass plan triggers.
create table private.cwl_member_rule_commit_tickets (
  id uuid primary key default gen_random_uuid(),
  actor uuid not null,
  clan_id uuid not null,
  clan_tag text not null,
  actor_role text not null check(actor_role in ('owner','editor')),
  cycle_id uuid not null,
  season text not null,
  locked boolean not null,
  expected_revision bigint not null check(expected_revision>=1),
  expected_profile jsonb not null,
  candidate jsonb not null,
  requires_write boolean not null,
  valid_until timestamptz not null
);
alter table private.cwl_member_rule_commit_tickets enable row level security;
revoke all on private.cwl_member_rule_commit_tickets from public,anon,authenticated,service_role;
grant usage on schema private to service_role;
grant insert,delete,select on private.cwl_member_rule_commit_tickets to service_role;
-- PostgreSQL row locking requires UPDATE privilege; restrict it to a single
-- column. No authenticated/anonymous access is introduced.
grant update (valid_until) on private.cwl_member_rule_commit_tickets to service_role;
-- service_role bypasses RLS; no end-user access to the ticket table.
create index cwl_member_rule_ticket_expiry on private.cwl_member_rule_commit_tickets(actor,valid_until);
create index cwl_member_rule_ticket_global_expiry on private.cwl_member_rule_commit_tickets(valid_until,id);

create function public.cwl_issue_member_rule_ticket(
 p_actor uuid,p_clan uuid,p_tag text,p_role text,p_cycle uuid,p_season text,p_locked boolean,
 p_revision bigint,p_expected jsonb,p_candidate jsonb,p_write boolean,p_until timestamptz)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 if current_user<>'service_role' then raise exception 'server_only' using errcode='42501';end if;
 if p_actor is null or p_clan is null or p_cycle is null or p_tag is null or
    p_role is null or p_role not in ('owner','editor') or p_locked is null or
    (p_role='editor' and p_locked) or p_season is distinct from to_char(clock_timestamp() at time zone 'UTC','YYYY-MM') or
    p_revision is null or p_revision<1 or p_write is null or p_until is null or
    p_until<=clock_timestamp() or p_until>clock_timestamp()+interval '15 seconds' or
    jsonb_typeof(p_expected) is distinct from 'object' or jsonb_typeof(p_candidate) is distinct from 'object' or
    octet_length(p_expected::text)>5242880 or octet_length(p_candidate::text)>5242880 or
    p_write is distinct from (p_expected is distinct from p_candidate)
 then raise exception 'invalid_ticket' using errcode='22023';end if;
 -- Defense in depth: no non-member profile changes or member metadata changes.
 if (p_expected-'members') is distinct from (p_candidate-'members') or
    jsonb_typeof(p_expected->'members') is distinct from 'array' or
    jsonb_typeof(p_candidate->'members') is distinct from 'array' or
    jsonb_array_length(p_expected->'members')<>jsonb_array_length(p_candidate->'members') or
    exists(select 1 from jsonb_array_elements(p_expected->'members') with ordinality as b(m,i)
      join jsonb_array_elements(p_candidate->'members') with ordinality as c(m,i) using(i)
      where jsonb_typeof(b.m) is distinct from 'object' or jsonb_typeof(c.m) is distinct from 'object' or
      (b.m-array['participating','fixed','targetDays','rotationWeight','statuses']) is distinct from
      (c.m-array['participating','fixed','targetDays','rotationWeight','statuses']))
 then raise exception 'disallowed_profile_change' using errcode='22023';end if;
 -- Serialize issuance only, not redemption or a network/solver operation.
 -- Fail closed instead of waiting for a competing issuance or exceeding bounds.
 if not pg_try_advisory_xact_lock(70621,38002) then raise exception 'ticket_busy' using errcode='55P03';end if;
 delete from private.cwl_member_rule_commit_tickets where id in (
   select id from private.cwl_member_rule_commit_tickets where valid_until<=clock_timestamp()
   order by valid_until,id limit 128 for update skip locked);
 if (select count(*) from private.cwl_member_rule_commit_tickets where actor=p_actor)>=8 or
    (select count(*) from private.cwl_member_rule_commit_tickets)>=256
 then raise exception 'ticket_capacity' using errcode='54000';end if;
 insert into private.cwl_member_rule_commit_tickets(actor,clan_id,clan_tag,actor_role,cycle_id,season,locked,
   expected_revision,expected_profile,candidate,requires_write,valid_until)
 values(p_actor,p_clan,p_tag,p_role,p_cycle,p_season,p_locked,p_revision,p_expected,p_candidate,p_write,p_until)
 returning id into v_id;
 return v_id;
end;$$;
revoke all on function public.cwl_issue_member_rule_ticket(uuid,uuid,text,text,uuid,text,boolean,bigint,jsonb,jsonb,boolean,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.cwl_issue_member_rule_ticket(uuid,uuid,text,text,uuid,text,boolean,bigint,jsonb,jsonb,boolean,timestamptz) to service_role;

-- Private definer is needed to read the private ticket and lock authorization rows.
-- No caller-supplied profile or actor; caller JWT remains intact for all triggers.
create function private.cwl_redeem_member_rule_ticket(p_ticket uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t private.cwl_member_rule_commit_tickets;
 c public.cwl_clans; m public.cwl_clan_memberships; s public.cwl_plan_review_state;
 p public.cwl_cloud_profiles; v_revision bigint; v_actor uuid:=auth.uid();
 v_no jsonb:='{"ok":false,"written":false}'::jsonb;
begin
 if v_actor is null or p_ticket is null then return v_no;end if;
 select * into t from private.cwl_member_rule_commit_tickets
  where id=p_ticket and actor=v_actor for update nowait;
 if not found then return v_no;end if;
 delete from private.cwl_member_rule_commit_tickets where id=t.id;
 if t.valid_until<=clock_timestamp() or t.season is distinct from to_char(clock_timestamp() at time zone 'UTC','YYYY-MM')
 then return v_no;end if;
 -- NOWAIT: no waiting through a competing role/lock/rollover/profile change.
 select * into c from public.cwl_clans where id=t.clan_id for share nowait;
 if not found or c.clash_tag is distinct from t.clan_tag then return v_no;end if;
 select * into m from public.cwl_clan_memberships where clan_id=t.clan_id and user_id=v_actor for share nowait;
 if not found or m.role is distinct from t.actor_role or
  (t.actor_role='owner' and c.owner_user_id is distinct from v_actor) or
  (t.actor_role='editor' and c.owner_user_id=v_actor) then return v_no;end if;
 select * into s from public.cwl_plan_review_state where clan_id=t.clan_id for share nowait;
 if not found or s.cycle_id is distinct from t.cycle_id or s.season is distinct from t.season or
    s.locked is distinct from t.locked or (t.actor_role='editor' and s.locked) or
    not private.cwl_plan_can_write(t.clan_id) then return v_no;end if;
 select * into p from public.cwl_cloud_profiles where clan_id=t.clan_id for update nowait;
 if not found or p.revision is distinct from t.expected_revision or p.profile_json is distinct from t.expected_profile or
    p.profile_json#>>'{cwlLive,season}' is distinct from t.season or
    p.profile_json#>>'{cwlLive,clanTag}' is distinct from t.clan_tag or
    t.valid_until<=clock_timestamp() then return v_no;end if;
 if not t.requires_write then
   return jsonb_build_object('ok',true,'written',false,'revision',p.revision);
 end if;
 update public.cwl_cloud_profiles set profile_json=t.candidate
  where clan_id=t.clan_id and revision=t.expected_revision and profile_json=t.expected_profile
    and clock_timestamp()<t.valid_until returning revision into v_revision;
 if not found then return v_no;end if;
 -- A slow trigger must not commit a write after the validated phase deadline.
 if v_revision is distinct from t.expected_revision+1 or clock_timestamp()>=t.valid_until
 then raise exception 'expired_or_bad_revision' using errcode='PZ001';end if;
 return jsonb_build_object('ok',true,'written',true,'revision',v_revision);
exception when lock_not_available or deadlock_detected or serialization_failure or sqlstate 'PZ001' then
 -- PL/pgSQL exception subtransaction rolls back any profile write and trigger effects.
 return v_no;
end;$$;
revoke all on function private.cwl_redeem_member_rule_ticket(uuid) from public,anon,authenticated,service_role;
grant execute on function private.cwl_redeem_member_rule_ticket(uuid) to authenticated;
create function public.cwl_redeem_member_rule_ticket(p_ticket uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select private.cwl_redeem_member_rule_ticket(p_ticket)
$$;
revoke all on function public.cwl_redeem_member_rule_ticket(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cwl_redeem_member_rule_ticket(uuid) to authenticated;
