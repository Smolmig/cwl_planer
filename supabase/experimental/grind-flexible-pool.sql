-- EXPERIMENTAL: opt-in policy within the existing rules array. No new public
-- write endpoint or change to legacy snapshots. Requires private pure helpers
-- and the Raid campaign owner contract. Not deployed.
CREATE FUNCTION private.cwl_grind_weighted_pool(p_rows jsonb,p_one_person boolean)
RETURNS jsonb LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $weighted$
 WITH qualified AS (
  SELECT value p FROM jsonb_array_elements(p_rows) WHERE value->>'status'='qualified'
 ), grouped AS (
  SELECT p->>'groupKey' g,(array_agg(p ORDER BY (p->>'tag'=p->>'groupKey') DESC,p->>'tag' COLLATE "C"))[1] rep,
   jsonb_agg(p->>'tag' ORDER BY p->>'tag' COLLATE "C") accounts FROM qualified WHERE p_one_person GROUP BY p->>'groupKey'
 ), entries AS (
  SELECT g AS ordering,jsonb_build_object('tag',rep->>'tag','name',rep->>'name','groupKey',g,'accounts',accounts,
   'tickets',rep#>'{qualification,tickets}','bonusPending',rep#>'{qualification,bonusPending}') AS entry FROM grouped
  UNION ALL
  SELECT p->>'tag',jsonb_build_object('tag',p->>'tag','name',p->>'name','tickets',p#>'{qualification,tickets}',
   'bonusPending',p#>'{qualification,bonusPending}') FROM qualified WHERE NOT p_one_person
 )
 SELECT coalesce(jsonb_agg(entry ORDER BY ordering COLLATE "C"),'[]'::jsonb) FROM entries
$weighted$;
CREATE FUNCTION private.cwl_grind_ticket_owner(p_pool jsonb,p_ticket bigint)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $weighted$
DECLARE row jsonb;n bigint;pos bigint:=p_ticket;
BEGIN
 IF pos IS NULL OR pos<0 THEN RAISE EXCEPTION 'invalid_grind_ticket';END IF;
 FOR row IN SELECT value FROM jsonb_array_elements(p_pool) LOOP
  IF jsonb_typeof(row->'tickets') IS DISTINCT FROM 'number' OR coalesce(row->>'tickets','') !~ '^[1-9][0-9]?$'
   THEN RAISE EXCEPTION 'invalid_grind_pool';END IF;
  n:=(row->>'tickets')::bigint;
  IF pos<n THEN RETURN row;END IF;
  pos:=pos-n;
 END LOOP;
 RAISE EXCEPTION 'invalid_grind_ticket';
END
$weighted$;
REVOKE ALL ON FUNCTION private.cwl_grind_weighted_pool(jsonb,boolean),private.cwl_grind_ticket_owner(jsonb,bigint) FROM PUBLIC,anon,authenticated;

DO $patch$
DECLARE f regprocedure:='private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean)'::regprocedure;
 d text:=pg_get_functiondef(f);a text;b text;
BEGIN
 a:='raid_context jsonb; unknown_count int:=0; witness text;';
 b:='raid_context jsonb; flexible jsonb; goals jsonb; qualification jsonb; qualified_count int; pending_bonus int:=0; unknown_count int:=0; witness text;';
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity declaration changed';END IF;
 d:=replace(d,a,b);
 a:=$old$jsonb_array_length(p_rules) not between 1 and 10 or$old$;
 b:=$new$jsonb_array_length(p_rules) not between 1 and 11 or
   (jsonb_array_length(p_rules)>10 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_rules) r WHERE r->>'metric'='qualificationPolicy')) or$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity rule length changed';END IF;
 d:=replace(d,a,b);
 a:=$old$  for rule in select value from jsonb_array_elements(p_rules) loop
   k:=rule->>'metric';
   if k in ('discord','voted','onePerPerson') then$old$;
 b:=$new$  -- New or edited Grind conditions may not include CWL metrics. Old
  -- campaigns may still be read, drawn, or have decisions saved unchanged.
  if (p_action='create' or p_rules is distinct from c.rules) and exists(
   select 1 from jsonb_array_elements(p_rules) r where left(r->>'metric',3)='cwl'
  ) then raise exception 'cwl_separate_raffle';end if;
  select value->'minimum' into flexible from jsonb_array_elements(p_rules) where value->>'metric'='qualificationPolicy';
  if exists(select 1 from jsonb_array_elements(p_rules) where value->>'metric'='qualificationPolicy') then
   if jsonb_typeof(flexible) is distinct from 'object' then raise exception 'invalid_grind_policy';end if;
   select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) into goals from jsonb_array_elements(p_rules) with ordinality t(value,ord)
    where value->>'metric' not in ('qualificationPolicy','onePerPerson');
   perform private.cwl_grind_flexible_qualification(goals,'{}','{}',flexible);
  end if;
  for rule in select value from jsonb_array_elements(p_rules) loop
   k:=rule->>'metric';
   if k='qualificationPolicy' then
    if rule-ARRAY['metric','minimum']<>'{}'::jsonb then raise exception 'invalid_grind_policy';end if;
   elsif k in ('discord','voted','onePerPerson') then$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity rule validation anchor changed';END IF;
 d:=replace(d,a,b);
 a:=$old$e.key not in ('voted','excluded','organizer','resolution','note')) or$old$;
 b:=$new$e.key not in ('voted','excluded','organizer','resolution','note','bonusConfirmedOnly')) or
    (v ? 'bonusConfirmedOnly' and (flexible is null or v->'bonusConfirmedOnly' is distinct from 'true'::jsonb or length(trim(coalesce(v->>'note','')))<3)) or$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity decision validation changed';END IF;
 d:=replace(d,a,b);
 a:=$old$ one_per_person:=c.rules @> '[{"metric":"onePerPerson","minimum":true}]'::jsonb;$old$;
 b:=$new$ one_per_person:=c.rules @> '[{"metric":"onePerPerson","minimum":true}]'::jsonb;
 select value->'minimum' into flexible from jsonb_array_elements(c.rules) where value->>'metric'='qualificationPolicy';
 if flexible is not null then
  select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) into goals from jsonb_array_elements(c.rules) with ordinality t(value,ord)
   where value->>'metric' not in ('qualificationPolicy','onePerPerson');
 end if;$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity policy selection changed';END IF;
 d:=replace(d,a,b);
 a:=$old$  for rule in select value from jsonb_array_elements(c.rules) loop
   k:=rule->>'metric';metric_value:=null;met:=null;$old$;
 b:=$new$  if flexible is not null then
   qualification:=private.cwl_grind_flexible_qualification(goals,player->'evidence',
    jsonb_build_object('discord',player->'discord','voted',decision->'voted','excluded',decision->'excluded','organizer',group_organizer or coalesce(decision->>'organizer'='true',false)),flexible);
   state:=qualification->>'status';
   select coalesce(jsonb_agg(x.value||jsonb_build_object('minimum',g.value->'minimum') order by x.ord),'[]'::jsonb) into checks
   from jsonb_array_elements(qualification->'results') with ordinality x(value,ord)
   join jsonb_array_elements(goals) g(value) on g.value->>'metric'=x.value->>'metric';
  else
  for rule in select value from jsonb_array_elements(c.rules) loop
   k:=rule->>'metric';metric_value:=null;met:=null;$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity evidence checks changed';END IF;
 d:=replace(d,a,b);
 a:=$old$  end loop;
  if group_organizer or decision->>'organizer'='true' or decision->>'excluded'='true' then state:='excluded';$old$;
 b:=$new$  end loop;
  end if;
  if group_organizer or decision->>'organizer'='true' or decision->>'excluded'='true' then state:='excluded';$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity state anchor changed';END IF;
 d:=replace(d,a,b);
 a:=$old$  if state='unknown' then unknown_count:=unknown_count+1;end if;
  if state='qualified' and not one_per_person then pool:=pool||jsonb_build_array(jsonb_build_object('tag',player->>'tag','name',player->>'name'));end if;
  rows:=rows||jsonb_build_array(player||jsonb_build_object('decision',decision,'checks',checks,'status',state));$old$;
 b:=$new$  if flexible is not null then
   -- Explicit post-end qualification override grants base tickets only; no
   -- unproved performance tickets. Explicit bonus review retains confirmed tickets.
   if state='qualified' and qualification->>'status'='unknown' then
    qualification:=qualification||jsonb_build_object('status',state,'baseTickets',coalesce((flexible#>>'{bonus,baseTickets}')::int,1),
     'tickets',coalesce((flexible#>>'{bonus,baseTickets}')::int,1),'bonusTickets',0,'bonusReasons','[]'::jsonb,'bonusPending',false,'reviewedQualification',true);
   elsif state='qualified' and today>c.end_date and decision->'bonusConfirmedOnly'='true'::jsonb then
    qualification:=qualification||jsonb_build_object('bonusPending',false,'reviewedBonus',true);
   elsif state<>'qualified' then
    qualification:=qualification||jsonb_build_object('status',state,'baseTickets',0,'tickets',0,'bonusTickets',0,'bonusReasons','[]'::jsonb,'bonusPending',false);
   end if;
   player:=player||jsonb_build_object('qualification',qualification);
  end if;
  if state='unknown' then unknown_count:=unknown_count+1;end if;
  if flexible is null and state='qualified' and not one_per_person then pool:=pool||jsonb_build_array(jsonb_build_object('tag',player->>'tag','name',player->>'name'));end if;
  rows:=rows||jsonb_build_array(player||jsonb_build_object('decision',decision,'checks',checks,'status',state));$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity row/pool anchor changed';END IF;
 d:=replace(d,a,b);
 a:=$old$ if one_per_person then
  -- Individually qualified accounts only: no merging of activity totals.$old$;
 b:=$new$ if flexible is not null then
  pool:=private.cwl_grind_weighted_pool(rows,one_per_person);
 elsif one_per_person then
  -- Individually qualified accounts only: no merging of activity totals.$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'person pool anchor changed';END IF;
 d:=replace(d,a,b);
 a:=$old$ total:=jsonb_array_length(pool);$old$;
 b:=$new$ qualified_count:=jsonb_array_length(pool);
 if flexible is null then total:=qualified_count;
 else
  select coalesce(sum((value->>'tickets')::int),0),count(*) filter(where value->'bonusPending'='true'::jsonb)
   into total,pending_bonus from jsonb_array_elements(pool);
 end if;$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'ticket count anchor changed';END IF;
 d:=replace(d,a,b);
 a:=$old$if today<=c.end_date or total=0 or unknown_count>0 then$old$;
 b:=$new$if today<=c.end_date or total=0 or unknown_count>0 or pending_bonus>0 then$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'draw readiness anchor changed';END IF;
 d:=replace(d,a,b);
 a:=$old$winner:=pool->((rnd%total)::int);$old$;
 b:=$new$winner:=case when flexible is null then pool->((rnd%total)::int) else private.cwl_grind_ticket_owner(pool,rnd%total) end;$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'winner selection changed';END IF;
 d:=replace(d,a,b);
 a:=$old$ 'rows',rows,'pool',pool,'onePerPerson',one_per_person,'qualified',total,'unknown',unknown_count,$old$;
 b:=$new$ 'rows',rows,'pool',pool,'onePerPerson',one_per_person,'qualified',qualified_count,'unknown',unknown_count,$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'qualified response changed';END IF;
 d:=replace(d,a,b);
 a:=$old$'ready',today>c.end_date and total>0 and unknown_count=0,'coverage','lower_bound')$old$;
 b:=$new$'ready',today>c.end_date and total>0 and unknown_count=0 and pending_bonus=0,'coverage','lower_bound')
 ||case when flexible is null then '{}'::jsonb else jsonb_build_object('qualificationPolicy',flexible,'totalTickets',total,'pendingBonus',pending_bonus) end$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'readiness response changed';END IF;
 EXECUTE replace(d,a,b);
 IF has_function_privilege('anon',f,'execute') THEN RAISE EXCEPTION 'unexpected activity ACL';END IF;
END
$patch$;
