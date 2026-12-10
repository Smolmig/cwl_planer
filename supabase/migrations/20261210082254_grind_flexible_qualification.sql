BEGIN;
-- EXPERIMENTAL #416: private pure rule calculation. No campaign write, no
-- random draw, no data reads. Existing owner RPC must validate availability and
-- provide tenant-scoped evidence; clients must never supply authoritative data.
CREATE FUNCTION private.cwl_grind_metric_category(k text)
RETURNS text LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT CASE
  WHEN k='donations' THEN 'donations'
  WHEN k IN ('cwStars','cwAttacks','cwTriples','cwReliabilityPct','cwlStars','cwlAttacks','cwlTriples','cwlReliabilityPct') THEN 'wars'
  WHEN k IN ('rankedAttacks','rankedStars','rankedTriples','rankedParticipationPct','rankedCompletedTournaments','rankedPromotions','legendAttacks','legendStars') THEN 'ranked'
  WHEN k IN ('raidAttacks','raidCompletedWeekends','raidParticipationPct','capitalGold') THEN 'raids'
  WHEN k='clanGamesPoints' THEN 'games'
  WHEN k IN ('homeAttacks','homeStars','homeTriples') THEN 'home'
 END
$f$;
CREATE FUNCTION private.cwl_grind_requirement(r jsonb,evidence jsonb,marks jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE k text:=r->>'metric'; threshold numeric; v jsonb; amount numeric; coverage text; status text:='unknown'; pct boolean;
BEGIN
 IF k IN ('discord','voted') THEN
  IF r->'minimum' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'invalid_manual_requirement'; END IF;
  v:=marks->k;
  IF jsonb_typeof(v) IS DISTINCT FROM 'boolean' THEN v:=NULL;coverage:='unknown';
  ELSE coverage:='manual';status:=CASE WHEN v='true'::jsonb THEN 'met' ELSE 'unmet' END; END IF;
  RETURN jsonb_build_object('metric',k,'status',status,'value',v,'coverage',coverage);
 END IF;
 IF private.cwl_grind_metric_category(k) IS NULL OR jsonb_typeof(r->'minimum') IS DISTINCT FROM 'number' THEN
  RAISE EXCEPTION 'invalid_requirement';
 END IF;
 threshold:=(r->>'minimum')::numeric;
 pct:=right(k,3)='Pct';
 IF threshold<0 OR threshold<>trunc(threshold) OR (pct AND threshold>100) THEN RAISE EXCEPTION 'invalid_requirement'; END IF;
 v:=evidence->k;
 coverage:=v->>'coverage';
 IF jsonb_typeof(v->'value')='number' AND coverage IN ('complete','lower_bound') THEN
  amount:=(v->>'value')::numeric;
  IF amount<0 OR (pct AND (amount>100 OR coverage<>'complete'))
     OR (NOT pct AND (amount<>trunc(amount) OR amount>9007199254740991)) THEN amount:=NULL; END IF;
 END IF;
 IF amount IS NULL THEN coverage:='unknown';
 ELSIF amount>=threshold THEN status:='met';
 ELSIF coverage='complete' THEN status:='unmet'; END IF;
 RETURN jsonb_build_object('metric',k,'status',status,'value',amount,'coverage',coverage);
END
$f$;

CREATE FUNCTION private.cwl_grind_flexible_qualification(rules jsonb,evidence jsonb,marks jsonb,policy jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE r jsonb; check_row jsonb; checks jsonb:='[]'; groups jsonb:='[]'; perf jsonb:='[]';
 reasons jsonb:='[]'; possible jsonb:='[]'; bonus jsonb; required jsonb; k text; d text; state text;
 domains text[]; required_count int; minimum int; opt_count int; met int; uncertain int;
 bbase int:=1; cap int:=0; extra_enabled boolean:=false; base_rule jsonb;
 seen text[]:=ARRAY[]::text[]; pass_unknown boolean; temp jsonb; extra int; extra_used int;
 base_tickets int:=0; n int;
BEGIN
 IF jsonb_typeof(rules) IS DISTINCT FROM 'array' OR jsonb_array_length(rules) NOT BETWEEN 1 AND 10
 OR (SELECT count(DISTINCT value->>'metric') FROM jsonb_array_elements(rules))<>jsonb_array_length(rules)
 THEN RAISE EXCEPTION 'invalid_rules';END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(rules) LOOP
  checks:=checks||jsonb_build_array(private.cwl_grind_requirement(r,evidence,marks));
 END LOOP;
 IF jsonb_typeof(policy) IS DISTINCT FROM 'object'
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(policy) x WHERE x NOT IN ('requiredCategories','minimumOptionalCategories','bonus'))
 OR jsonb_typeof(policy->'requiredCategories') IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'invalid_grind_policy';END IF;
 SELECT array_agg(DISTINCT private.cwl_grind_metric_category(value->>'metric') ORDER BY private.cwl_grind_metric_category(value->>'metric'))
 INTO domains FROM jsonb_array_elements(rules) WHERE value->>'metric' NOT IN ('discord','voted');
 IF coalesce(cardinality(domains),0)=0 OR array_position(domains,NULL) IS NOT NULL THEN RAISE EXCEPTION 'unsupported_grind_category';END IF;
 required:=policy->'requiredCategories';required_count:=jsonb_array_length(required);
 IF (SELECT count(DISTINCT value) FROM jsonb_array_elements(required))<>required_count
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(required) x WHERE jsonb_typeof(x)<>'string' OR NOT ((x#>>'{}')=ANY(domains)))
 THEN RAISE EXCEPTION 'invalid_required_categories';END IF;
 opt_count:=cardinality(domains)-required_count;
 IF jsonb_typeof(policy->'minimumOptionalCategories') IS DISTINCT FROM 'number' OR
 coalesce(policy->>'minimumOptionalCategories','') !~ '^[0-6]$' THEN RAISE EXCEPTION 'invalid_category_minimum';END IF;
 minimum:=(policy->>'minimumOptionalCategories')::int;
 IF minimum>opt_count OR required_count+minimum=0 THEN RAISE EXCEPTION 'invalid_category_minimum';END IF;
 bonus:=policy->'bonus';
 IF bonus IS NOT NULL AND bonus<>'null'::jsonb THEN
  IF jsonb_typeof(bonus) IS DISTINCT FROM 'object'
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(bonus) x WHERE x NOT IN ('baseTickets','cap','extraCategories','performance'))
   OR jsonb_typeof(bonus->'baseTickets') IS DISTINCT FROM 'number'
   OR coalesce(bonus->>'baseTickets','') !~ '^([1-9]|1[0-9]|20)$'
   OR jsonb_typeof(bonus->'cap') IS DISTINCT FROM 'number'
   OR coalesce(bonus->>'cap','') !~ '^([1-9]|1[0-9]|20)$'
   OR jsonb_typeof(bonus->'extraCategories') IS DISTINCT FROM 'boolean'
   OR jsonb_typeof(bonus->'performance') IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'invalid_grind_bonus';END IF;
  bbase:=(bonus->>'baseTickets')::int;cap:=(bonus->>'cap')::int;extra_enabled:=(bonus->>'extraCategories')::boolean;
  IF cap>bbase OR (NOT extra_enabled AND jsonb_array_length(bonus->'performance')=0) THEN RAISE EXCEPTION 'invalid_grind_bonus';END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(bonus->'performance') LOOP
   k:=r->>'metric';d:=private.cwl_grind_metric_category(k);
   SELECT value INTO base_rule FROM jsonb_array_elements(rules) WHERE value->>'metric'=k;
   IF jsonb_typeof(r) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(r) x WHERE x NOT IN ('metric','minimum'))
    OR d IS NULL OR d=ANY(seen) OR base_rule IS NULL OR jsonb_typeof(base_rule->'minimum') IS DISTINCT FROM 'number'
    OR jsonb_typeof(r->'minimum') IS DISTINCT FROM 'number'
   THEN RAISE EXCEPTION 'invalid_performance_bonus';END IF;
   IF (r->>'minimum')::numeric<=(base_rule->>'minimum')::numeric OR (r->>'minimum')::numeric>9007199254740991
    THEN RAISE EXCEPTION 'invalid_performance_bonus';END IF;
   check_row:=private.cwl_grind_requirement(r,evidence,marks);
   perf:=perf||jsonb_build_array(check_row||jsonb_build_object('category',d,'minimum',r->'minimum'));seen:=array_append(seen,d);
  END LOOP;
 END IF;
 FOREACH d IN ARRAY domains LOOP
  SELECT coalesce(jsonb_agg(value ORDER BY ord),'[]'::jsonb) INTO temp
  FROM jsonb_array_elements(checks) WITH ORDINALITY t(value,ord) WHERE private.cwl_grind_metric_category(value->>'metric')=d;
  state:=CASE WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(temp) x WHERE x->>'status'='unmet') THEN 'unmet'
   WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(temp) x WHERE x->>'status'='unknown') THEN 'unknown' ELSE 'met' END;
  groups:=groups||jsonb_build_array(jsonb_build_object('category',d,'required',required @> jsonb_build_array(d),'status',state,'checks',temp));
 END LOOP;
 SELECT count(*) FILTER(WHERE x->>'status'='met'),count(*) FILTER(WHERE x->>'status'='unknown') INTO met,uncertain
 FROM jsonb_array_elements(groups) x WHERE x->'required'='false'::jsonb;
 state:=CASE WHEN marks->'excluded'='true'::jsonb OR marks->'organizer'='true'::jsonb THEN 'excluded'
  WHEN met+uncertain<minimum OR EXISTS(SELECT 1 FROM jsonb_array_elements(groups) x WHERE x->'required'='true'::jsonb AND x->>'status'='unmet')
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(checks) x WHERE x->>'metric' IN ('discord','voted') AND x->>'status'='unmet') THEN 'unmet'
  WHEN met>=minimum AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(groups) x WHERE x->'required'='true'::jsonb AND x->>'status'<>'met')
   AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(checks) x WHERE x->>'metric' IN ('discord','voted') AND x->>'status'<>'met') THEN 'qualified'
  ELSE 'unknown' END;
 IF state='qualified' THEN
  base_tickets:=bbase;
  IF cap>0 THEN
   FOREACH pass_unknown IN ARRAY ARRAY[false,true] LOOP
    temp:='[]';seen:=ARRAY[]::text[];
    FOR r IN SELECT value FROM jsonb_array_elements(perf) WHERE value->>'status'='met' OR (pass_unknown AND value->>'status'='unknown') ORDER BY value->>'category' COLLATE "C" LOOP
     d:=r->>'category';
     IF cardinality(seen)<cap AND EXISTS(SELECT 1 FROM jsonb_array_elements(groups) x WHERE x->>'category'=d AND (x->>'status'='met' OR (pass_unknown AND x->>'status'='unknown'))) THEN
      temp:=temp||jsonb_build_array(jsonb_build_object('type','performance','category',d,'metric',r->'metric','minimum',r->'minimum'));seen:=array_append(seen,d);
     END IF;
    END LOOP;
    IF extra_enabled THEN
     extra:=greatest(0,met+CASE WHEN pass_unknown THEN uncertain ELSE 0 END-minimum);extra_used:=0;
     FOR r IN SELECT value FROM jsonb_array_elements(groups) WHERE value->'required'='false'::jsonb AND (value->>'status'='met' OR (pass_unknown AND value->>'status'='unknown')) ORDER BY value->>'category' COLLATE "C" LOOP
      EXIT WHEN extra_used>=extra OR cardinality(seen)>=cap;
      d:=r->>'category';IF d=ANY(seen) THEN CONTINUE;END IF;
      temp:=temp||jsonb_build_array(jsonb_build_object('type','extraCategory','category',d));seen:=array_append(seen,d);extra_used:=extra_used+1;
     END LOOP;
    END IF;
    IF pass_unknown THEN possible:=temp;ELSE reasons:=temp;END IF;
   END LOOP;
  END IF;
 END IF;
 n:=jsonb_array_length(reasons);
 RETURN jsonb_build_object('status',state,'results',checks,'categories',groups,'optionalMet',met,'optionalUnknown',uncertain,
 'minimumOptionalCategories',minimum,'remainingCategories',greatest(0,minimum-met),'baseTickets',base_tickets,
 'bonusTickets',n,'tickets',base_tickets+n,'bonusReasons',reasons,'bonusResults',perf,'bonusPending',jsonb_array_length(possible)>n);
END
$f$;
REVOKE ALL ON FUNCTION private.cwl_grind_metric_category(text),private.cwl_grind_requirement(jsonb,jsonb,jsonb),private.cwl_grind_flexible_qualification(jsonb,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;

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

COMMIT;
