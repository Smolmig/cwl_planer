-- Experimental, additive timestamps on the existing RLS-scoped derived row.
-- Historical times are unknown until a new computation is witnessed.
alter table public.cwl_strategic_assignments
 add column last_calculated_at timestamptz,
 add column calculation_observed_at timestamptz,
 add column lineup_changed_at timestamptz;

-- Compare actual day membership, not JSON object order or ordering of players.
create function private.cwl_strategic_lineup_signature(p jsonb)
 returns jsonb language sql immutable strict security invoker set search_path='' as $sig$
 select coalesce(jsonb_agg(jsonb_build_array((d->>'day')::integer,
   (select jsonb_agg(m order by m) from jsonb_array_elements_text(d->'lineup') m))
   order by (d->>'day')::integer),'[]'::jsonb)
 from jsonb_array_elements(p->'plan') d
$sig$;
revoke all on function private.cwl_strategic_lineup_signature(jsonb) from public,anon,authenticated;
grant execute on function private.cwl_strategic_lineup_signature(jsonb) to service_role;

create function private.cwl_strategic_stamp_publication()
 returns trigger language plpgsql security invoker set search_path='' as $stamp$
 begin
  if tg_op='UPDATE' then
   -- Do not let an older publication overtake a successful no-change result
   -- for the same approved scope. Canonical publisher then returns false.
   if old.cycle_id=new.cycle_id and old.base_revision=new.base_revision
    and old.calculation_observed_at is not null and new.observed_at<=old.calculation_observed_at then return null;end if;
   if old.cycle_id is distinct from new.cycle_id or
    private.cwl_strategic_lineup_signature(old.snapshot) is distinct from private.cwl_strategic_lineup_signature(new.snapshot)
   then new.lineup_changed_at:=clock_timestamp();
   else new.lineup_changed_at:=old.lineup_changed_at;end if;
  else
   new.lineup_changed_at:=clock_timestamp();
  end if;
  new.last_calculated_at:=clock_timestamp();
  new.calculation_observed_at:=new.observed_at;
  return new;
 end;
$stamp$;
revoke all on function private.cwl_strategic_stamp_publication() from public,anon,authenticated;
grant execute on function private.cwl_strategic_stamp_publication() to service_role;
create trigger cwl_strategic_stamp_publication before insert or update of snapshot,observed_at,cycle_id,base_revision
 on public.cwl_strategic_assignments for each row execute function private.cwl_strategic_stamp_publication();

-- Only the trusted collector may record an unchanged successful candidate.
-- Old snapshot remains untouched. CAS binds to the published observation as
-- well as current profile, owner membership, cycle and fresh evidence.
create function public.cwl_record_strategic_unchanged(p_clan uuid,p_owner uuid,p_tag text,p_cycle uuid,p_revision bigint,
 p_expected_observed_at timestamptz,p_observed_at timestamptz,p_valid_until timestamptz)
 returns boolean language plpgsql security invoker set search_path='' as $record$
 declare r public.cwl_plan_review_state; p public.cwl_cloud_profiles; c public.cwl_clans;
 now_at timestamptz; affected integer;
 begin
  if current_user<>'service_role' or auth.uid() is not null then raise exception 'service_only' using errcode='42501';end if;
  if p_clan is null or p_owner is null or p_tag is null or p_cycle is null or p_revision is null or
   p_expected_observed_at is null or p_observed_at is null or p_valid_until is null then return false;end if;
  select * into r from public.cwl_plan_review_state where clan_id=p_clan for share;
  select * into p from public.cwl_cloud_profiles where clan_id=p_clan for share;
  select * into c from public.cwl_clans where id=p_clan for share;
  perform 1 from public.cwl_clan_memberships m where m.clan_id=p_clan and m.user_id=p_owner and m.role='owner' for share;
  if not found then return false;end if;
  now_at:=clock_timestamp();
  if r.clan_id is null or p.clan_id is null or c.id is null or r.cycle_id is distinct from p_cycle
   or p.revision is distinct from p_revision or c.owner_user_id is distinct from p_owner or c.clash_tag is distinct from p_tag
   or r.season is distinct from to_char(now_at at time zone 'UTC','YYYY-MM')
   or p.profile_json#>>'{cwlLive,season}' is distinct from r.season
   or p.profile_json#>>'{cwlLive,clanTag}' is distinct from p_tag
   or p.profile_json#>'{config,strategicAuto}' is distinct from 'true'::jsonb
   or coalesce(p.profile_json#>>'{config,strategicMode}','') not in ('balanced','performance','development')
   or p.profile_json->>'cwlLiveIgnoredSeason'=r.season
   or coalesce(p.profile_json#>'{cocManualEmergency,pending}','false'::jsonb)='true'::jsonb
   or p_observed_at>now_at or p_observed_at<=p_expected_observed_at
   or p_valid_until<=now_at or p_valid_until>p_observed_at+interval '5 minutes' then return false;end if;
  update public.cwl_strategic_assignments a set last_calculated_at=clock_timestamp(),calculation_observed_at=p_observed_at
   where a.clan_id=p_clan and a.cycle_id=p_cycle and a.base_revision=p_revision
   and a.observed_at=p_expected_observed_at and a.snapshot->>'season'=r.season and a.snapshot->>'clanTag'=p_tag
   and (a.calculation_observed_at is null or a.calculation_observed_at<p_observed_at)
   and p_valid_until>clock_timestamp();
  get diagnostics affected=row_count;
  return affected=1;
 end;
$record$;
revoke all on function public.cwl_record_strategic_unchanged(uuid,uuid,text,uuid,bigint,timestamptz,timestamptz,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.cwl_record_strategic_unchanged(uuid,uuid,text,uuid,bigint,timestamptz,timestamptz,timestamptz) to service_role;
