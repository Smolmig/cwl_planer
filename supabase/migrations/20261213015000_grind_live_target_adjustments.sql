-- Owner-only, monotonic adjustments of numeric goals during an active timed Grind.
-- Never use the ordinary campaign save path to bypass the existing rule lock.
create table if not exists private.cwl_grind_rule_changes (
 campaign_id uuid not null references public.cwl_activity_campaigns(id) on delete cascade,
 revision bigint not null,
 changed_at timestamptz not null default clock_timestamp(),
 actor uuid not null,
 reason text not null check (length(btrim(reason)) between 10 and 500),
 changes jsonb not null check (jsonb_typeof(changes)='array' and jsonb_array_length(changes)>0),
 primary key(campaign_id,revision)
);
alter table private.cwl_grind_rule_changes enable row level security;
revoke all on private.cwl_grind_rule_changes from public,anon,authenticated,service_role;

create or replace function private.cwl_grind_rule_history(p_campaign uuid)
returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('revision',revision,'at',changed_at,'reason',reason,'changes',changes) order by revision desc),'[]'::jsonb)
 from private.cwl_grind_rule_changes where campaign_id=p_campaign
$$;
revoke all on function private.cwl_grind_rule_history(uuid) from public,anon,authenticated,service_role;

create or replace function private.cwl_grind_adjust_targets(p_clan uuid,p_campaign uuid,p_revision bigint,p_changes jsonb,p_reason text,p_preview boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor_id uuid:=auth.uid(); own text; c public.cwl_activity_campaigns%rowtype;
 next_rules jsonb; x jsonb; metric text; kind text; new_value bigint; old_value bigint;
 loc text[]; goal_pos integer; policy_pos integer; bonus_pos integer;
 diff jsonb:='[]'; before_state jsonb; after_state jsonb; saved_revision bigint;
 pub boolean; actual_time timestamptz;
begin
 select clash_tag into own from public.cwl_clans where id=p_clan and owner_user_id=actor_id for share;
 if actor_id is null or not found then raise exception 'activity_owner_only' using errcode='42501';end if;
 select * into c from public.cwl_activity_campaigns where id=p_campaign and clan_id=p_clan and clan_tag=own for update;
 if not found then raise exception 'activity_not_found' using errcode='42501';end if;
 if c.revision is distinct from p_revision then raise exception 'activity_revision_conflict' using errcode='40001';end if;
 actual_time:=clock_timestamp();
 if c.start_at is null or c.end_at is null or actual_time<c.start_at or actual_time>=c.end_at
    or c.official is not null or c.empty_closure is not null then raise exception 'grind_adjustment_not_active';end if;
 if p_preview is null or coalesce(length(btrim(p_reason)),0) not between 10 and 500 then raise exception 'grind_adjustment_reason';end if;
 if jsonb_typeof(p_changes) is distinct from 'array' then raise exception 'grind_adjustment_invalid';end if;
 if jsonb_array_length(p_changes) not between 1 and 24 then raise exception 'grind_adjustment_invalid';end if;
 if exists(select 1 from jsonb_array_elements(c.rules) r where r->>'metric' like 'cwl%' or r->>'metric' in ('raidAttacks','capitalGold')) then raise exception 'grind_adjustment_legacy';end if;
 next_rules:=c.rules;
 select (ord-1)::integer into policy_pos from jsonb_array_elements(c.rules) with ordinality r(v,ord) where v->>'metric'='qualificationPolicy';
 for x in select value from jsonb_array_elements(p_changes) loop
  if jsonb_typeof(x) is distinct from 'object' or (x-'metric'-'kind'-'minimum')<>'{}'::jsonb
    or jsonb_typeof(x->'metric') is distinct from 'string' or jsonb_typeof(x->'kind') is distinct from 'string'
    or jsonb_typeof(x->'minimum') is distinct from 'number' or coalesce(x->>'minimum','') !~ '^[1-9][0-9]{0,8}$' then raise exception 'grind_adjustment_invalid';end if;
  metric:=x->>'metric';kind:=x->>'kind';new_value:=(x->>'minimum')::bigint;
  if metric not in ('donations','cwStars','cwAttacks','cwTriples','raidCompletedWeekends','rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples','clanGamesPoints')
    or kind not in ('goal','bonus') or exists(select 1 from jsonb_array_elements(diff) d where d->>'metric'=metric and d->>'kind'=kind) then raise exception 'grind_adjustment_invalid';end if;
  select (ord-1)::integer into goal_pos from jsonb_array_elements(c.rules) with ordinality r(v,ord) where v->>'metric'=metric;
  if goal_pos is null then raise exception 'grind_adjustment_invalid';end if;
  if kind='goal' then loc:=array[goal_pos::text,'minimum'];
  else
   select (ord-1)::integer into bonus_pos from jsonb_array_elements(coalesce(c.rules#>array[policy_pos::text,'minimum','bonus','performance'],'[]'::jsonb)) with ordinality r(v,ord) where v->>'metric'=metric;
   if policy_pos is null or bonus_pos is null then raise exception 'grind_adjustment_invalid';end if;
   loc:=array[policy_pos::text,'minimum','bonus','performance',bonus_pos::text,'minimum'];
  end if;
  if jsonb_typeof(c.rules#>loc) is distinct from 'number' then raise exception 'grind_adjustment_invalid';end if;
  old_value:=(c.rules#>>loc)::bigint;
  if new_value>=old_value then raise exception 'grind_adjustment_decrease_only';end if;
  next_rules:=jsonb_set(next_rules,loc,to_jsonb(new_value),false);
  diff:=diff||jsonb_build_array(jsonb_build_object('metric',metric,'kind',kind,'before',old_value,'after',new_value));
 end loop;
 if policy_pos is not null and exists(
  select 1 from jsonb_array_elements(coalesce(next_rules#>array[policy_pos::text,'minimum','bonus','performance'],'[]'::jsonb)) b
  join lateral jsonb_array_elements(next_rules) g on g->>'metric'=b->>'metric'
  where (b->>'minimum')::bigint<=(g->>'minimum')::bigint
 ) then raise exception 'grind_adjustment_bonus_above_goal';end if;
 -- Use the identical authoritative evaluator, with a rolled-back subtransaction
 -- for previews. No persistent revision, evidence, audit or publication writes.
 before_state:=private.cwl_activity_manage_internal(actor_id,p_clan,'read',c.id);
 begin
  if clock_timestamp()>=c.end_at then raise exception 'grind_adjustment_not_active';end if;
  update public.cwl_activity_campaigns set rules=next_rules,revision=revision+1,updated_at=clock_timestamp()
   where id=c.id returning revision into saved_revision;
  after_state:=private.cwl_activity_manage_internal(actor_id,p_clan,'read',c.id);
  if p_preview then raise exception 'grind_preview_rollback' using errcode='PZ001';end if;
  insert into private.cwl_grind_rule_changes(campaign_id,revision,actor,reason,changes)
   values(c.id,saved_revision,actor_id,btrim(p_reason),diff);
  select published into pub from private.cwl_grind_publications where campaign_id=c.id;
  if pub is true then perform public.cwl_grind_publication_manage(p_clan,c.id,'refresh');end if;
 exception when sqlstate 'PZ001' then
  if not p_preview then raise;end if;
 end;
 return jsonb_build_object('preview',p_preview,'revision',case when p_preview then c.revision else saved_revision end,
 'changes',diff,'before',jsonb_build_object('qualified',before_state->'qualified','tickets',before_state->'totalTickets','unknown',before_state->'unknown'),
 'after',jsonb_build_object('qualified',after_state->'qualified','tickets',after_state->'totalTickets','unknown',after_state->'unknown'),
 'ruleChanges',private.cwl_grind_rule_history(c.id));
end
$$;
revoke all on function private.cwl_grind_adjust_targets(uuid,uuid,bigint,jsonb,text,boolean) from public,anon,authenticated,service_role;
grant execute on function private.cwl_grind_adjust_targets(uuid,uuid,bigint,jsonb,text,boolean) to authenticated;
create or replace function public.cwl_grind_adjust_targets(p_clan uuid,p_campaign uuid,p_revision bigint,p_changes jsonb,p_reason text,p_preview boolean)
returns jsonb language sql security invoker set search_path='' as $$
 select private.cwl_grind_adjust_targets(p_clan,p_campaign,p_revision,p_changes,p_reason,p_preview)
$$;
revoke all on function public.cwl_grind_adjust_targets(uuid,uuid,bigint,jsonb,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.cwl_grind_adjust_targets(uuid,uuid,bigint,jsonb,text,boolean) to authenticated;

-- Append only the safe public history to the existing public read. Keep all
-- existing access checks, live previews, LordMav exception and winner logic.
do $$
declare d text; needle text:=',a.id,p.public_id)'; replacement text:=',a.id,p.public_id)||jsonb_build_object(''ruleChanges'',private.cwl_grind_rule_history(a.id))';
begin
 select pg_get_functiondef('public.cwl_grind_public_read(uuid)'::regprocedure) into d;
 if strpos(d,replacement)>0 then return;end if;
 if (length(d)-length(replace(d,needle,'')))/length(needle)<>1 then raise exception 'unexpected_grind_public_read_definition';end if;
 execute replace(d,needle,replacement);
end
$$;
