-- No UPDATE of existing campaigns. Keep date-only legacy evaluation unchanged.
alter table public.cwl_activity_campaigns alter column raid_by_end set default true;

create function private.check_raid_target() returns trigger language plpgsql set search_path='' as $$
declare
 lo timestamptz:=coalesce(new.start_at,new.start_date::timestamp at time zone 'Europe/Vienna');
 hi timestamptz:=coalesce(new.end_at,(new.end_date+1)::timestamp at time zone 'Europe/Vienna');
 goal numeric; bonus numeric; capacity int; late boolean;
begin
 if tg_op='UPDATE' and (old.start_at,old.end_at,old.start_date,old.end_date,old.rules,old.raid_by_end)
  is not distinct from (new.start_at,new.end_at,new.start_date,new.end_date,new.rules,new.raid_by_end) then return new; end if;
 select (r->>'minimum')::numeric into goal from jsonb_array_elements(new.rules) r where r->>'metric'='raidCompletedWeekends';
 select max((b->>'minimum')::numeric) into bonus from jsonb_array_elements(new.rules) r
 cross join lateral jsonb_array_elements(r#>'{minimum,bonus,performance}') b
 where r->>'metric'='qualificationPolicy' and b->>'metric'='raidCompletedWeekends';
 if goal is null and bonus is null then return new; end if;
 if new.start_at is null and tg_op='INSERT' then raise exception 'raid_requires_exact_time'; end if;
 select count(*),bool_or((lo at time zone 'Europe/Vienna')::date>=d-1)
 into capacity,late from (
  select new.start_date+i d from generate_series(0,new.end_date-new.start_date) i
 ) dates where extract(isodow from d)=1 and (d+time '07:00') at time zone 'UTC'>lo
 and (d+time '07:00') at time zone 'UTC'<hi
 and ((new.raid_by_end and new.start_at is not null) or ((d-3)+time '07:00') at time zone 'UTC'>=lo);
 if goal is null or goal<1 or greatest(goal,bonus)>capacity then raise exception 'raid_target_unreachable'; end if;
 if late and greatest(goal,bonus)=capacity and current_setting('cwl.confirm_late_raid',true) is distinct from 'true'
 then raise exception 'raid_confirmation_required'; end if;
 return new;
end $$;
revoke all on function private.check_raid_target() from public,anon,authenticated;
create trigger check_raid_target before insert or update on public.cwl_activity_campaigns
for each row execute function private.check_raid_target();

-- Consume the explicit consent in the authorized wrapper before validating decisions.
CREATE OR REPLACE FUNCTION private.cwl_activity_manage_timed(
 p_clan uuid,p_action text,p_id uuid,p_revision bigint,p_title text,p_start date,p_end date,p_rules jsonb,p_decisions jsonb,
 p_start_local timestamp,p_end_local timestamp
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $owner$
DECLARE lo timestamptz;hi timestamptz;
BEGIN
 IF p_action NOT IN ('create','save') OR p_action IS NULL OR auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.cwl_clans WHERE id=p_clan AND owner_user_id=auth.uid()) THEN RAISE EXCEPTION 'activity_owner_only' USING ERRCODE='42501';END IF;
 lo:=private.cwl_grind_vienna_minute(p_start_local);hi:=private.cwl_grind_vienna_minute(p_end_local);
 PERFORM set_config('cwl.confirm_late_raid',case when p_decisions->'confirmLateRaid'='true'::jsonb then 'true' else 'false' end,true);
 p_decisions:=p_decisions-'confirmLateRaid';
 RETURN private.cwl_activity_manage_internal_timed(auth.uid(),p_clan,p_action,p_id,p_revision,p_title,p_start,p_end,p_rules,p_decisions,NULL,NULL,NULL,lo,hi);
END $owner$;
