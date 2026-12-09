-- Preserve the existing publisher and permissions. Its atomic ON CONFLICT
-- predicate must also compare the derived reference when a repair is added,
-- continued or retired. A newer observation alone cannot authorize a stale
-- repair calculation to replace an already repaired lineup.
do $guard$
declare
 fn regprocedure:='public.cwl_publish_strategic_assignment(uuid,uuid,text,uuid,bigint,timestamptz,jsonb)'::regprocedure;
 original text; revised text;
 anchor constant text:=$a$  -- Two overlapping collectors cannot replace newer evidence with older evidence.$a$;
 preflight constant text:=$p$  -- A repair requires a real previous row. Approved clan/profile locks above
  -- prevent cascade deletion; the final comparison runs under the conflict
  -- row lock, not this preliminary SELECT.
  if p_snapshot ? 'urgentRepair' or p_snapshot ? '_repairReference' then
   if jsonb_typeof(p_snapshot->'_repairReference') is distinct from 'object'
    or not exists(select 1 from public.cwl_strategic_assignments a
      where a.clan_id=p_clan and a.cycle_id=p_cycle
      and p_snapshot->'_repairReference'=jsonb_build_object('cycleId',a.cycle_id,'revision',a.base_revision,'observedAt',a.snapshot->'observedAt'))
   then return false;end if;
  end if;
  -- Two overlapping collectors cannot replace newer evidence with older evidence.$p$;
 value_anchor constant text:=$v$values(p_clan,p_cycle,p_revision,observed,p_snapshot)$v$;
 value_new constant text:=$v$values(p_clan,p_cycle,p_revision,observed,p_snapshot-'_repairReference')$v$;
 cas_anchor constant text:=$c$   and p_valid_until>clock_timestamp();$c$;
 cas_new constant text:=$c$   and p_valid_until>clock_timestamp()
   and (
    (not (p_snapshot ? 'urgentRepair') and not (p_snapshot ? '_repairReference')
      and (a.cycle_id<>excluded.cycle_id or not (a.snapshot ? 'urgentRepair')))
    or (a.cycle_id=excluded.cycle_id and p_snapshot->'_repairReference'=jsonb_build_object(
      'cycleId',a.cycle_id,'revision',a.base_revision,'observedAt',a.snapshot->'observedAt'))
   );$c$;
begin
 original:=pg_get_functiondef(fn);
 if not has_function_privilege('service_role',fn,'EXECUTE')
    or has_function_privilege('authenticated',fn,'EXECUTE') or has_function_privilege('anon',fn,'EXECUTE')
 then raise exception 'unexpected publisher permissions';end if;
 if strpos(original,preflight)>0 and strpos(original,value_new)>0 and strpos(original,cas_new)>0 then return;end if;
 if (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1
 or (length(original)-length(replace(original,value_anchor,'')))/length(value_anchor)<>1
 or (length(original)-length(replace(original,cas_anchor,'')))/length(cas_anchor)<>1
 then raise exception 'unexpected publisher body';end if;
 revised:=replace(replace(replace(original,anchor,preflight),value_anchor,value_new),cas_anchor,cas_new);
 execute revised;
 if pg_get_functiondef(fn) is distinct from revised then raise exception 'publisher definition mismatch';end if;
 if not has_function_privilege('service_role',fn,'EXECUTE')
    or has_function_privilege('authenticated',fn,'EXECUTE') or has_function_privilege('anon',fn,'EXECUTE')
 then raise exception 'publisher permissions changed';end if;
end;
$guard$;
