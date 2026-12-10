-- Explicit goal policy only. Existing stored rules retain domain grouping.
CREATE FUNCTION private.cwl_grind_qualification_unit(k text,goal_mode boolean)
RETURNS text LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $unit$
 SELECT CASE WHEN private.cwl_grind_metric_category(k) IS NULL THEN NULL WHEN goal_mode THEN k ELSE private.cwl_grind_metric_category(k) END
$unit$;
REVOKE ALL ON FUNCTION private.cwl_grind_qualification_unit(text,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.cwl_grind_flexible_qualification(rules jsonb,evidence jsonb,marks jsonb,policy jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE r jsonb; check_row jsonb; checks jsonb:='[]'; groups jsonb:='[]'; perf jsonb:='[]';
 reasons jsonb:='[]'; possible jsonb:='[]'; bonus jsonb; required jsonb; k text; d text; state text;
 domains text[]; required_count int; minimum int; opt_count int; met int; uncertain int;
 bbase int:=1; cap int:=0; extra_enabled boolean:=false; base_rule jsonb;
 seen text[]:=ARRAY[]::text[]; pass_unknown boolean; temp jsonb; extra int; extra_used int;
 base_tickets int:=0; n int; goal_mode boolean:=false;
BEGIN
 IF jsonb_typeof(rules) IS DISTINCT FROM 'array' OR jsonb_array_length(rules) NOT BETWEEN 1 AND 10
 OR (SELECT count(DISTINCT value->>'metric') FROM jsonb_array_elements(rules))<>jsonb_array_length(rules)
 THEN RAISE EXCEPTION 'invalid_rules';END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(rules) LOOP
  checks:=checks||jsonb_build_array(private.cwl_grind_requirement(r,evidence,marks));
 END LOOP;
 IF jsonb_typeof(policy) IS DISTINCT FROM 'object'
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(policy) x WHERE x NOT IN ('requiredCategories','minimumOptionalCategories','bonus','unit'))
 OR (policy ? 'unit' AND policy->'unit' IS DISTINCT FROM '"goal"'::jsonb)
 OR jsonb_typeof(policy->'requiredCategories') IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'invalid_grind_policy';END IF;
 goal_mode:=coalesce(policy->>'unit'='goal',false);
 SELECT array_agg(DISTINCT private.cwl_grind_qualification_unit(value->>'metric',goal_mode) ORDER BY private.cwl_grind_qualification_unit(value->>'metric',goal_mode))
 INTO domains FROM jsonb_array_elements(rules) WHERE value->>'metric' NOT IN ('discord','voted');
 IF coalesce(cardinality(domains),0)=0 OR array_position(domains,NULL) IS NOT NULL THEN RAISE EXCEPTION 'unsupported_grind_category';END IF;
 required:=policy->'requiredCategories';required_count:=jsonb_array_length(required);
 IF (SELECT count(DISTINCT value) FROM jsonb_array_elements(required))<>required_count
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(required) x WHERE jsonb_typeof(x)<>'string' OR NOT ((x#>>'{}')=ANY(domains)))
 THEN RAISE EXCEPTION 'invalid_required_categories';END IF;
 opt_count:=cardinality(domains)-required_count;
 IF jsonb_typeof(policy->'minimumOptionalCategories') IS DISTINCT FROM 'number' OR
 coalesce(policy->>'minimumOptionalCategories','') !~ (CASE WHEN goal_mode THEN '^([0-9]|10) THEN RAISE EXCEPTION 'invalid_category_minimum';END IF;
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
   k:=r->>'metric';d:=private.cwl_grind_qualification_unit(k,goal_mode);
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
  FROM jsonb_array_elements(checks) WITH ORDINALITY t(value,ord) WHERE private.cwl_grind_qualification_unit(value->>'metric',goal_mode)=d;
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
 ELSE '^[0-6] THEN RAISE EXCEPTION 'invalid_category_minimum';END IF;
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
   k:=r->>'metric';d:=private.cwl_grind_qualification_unit(k,goal_mode);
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
  FROM jsonb_array_elements(checks) WITH ORDINALITY t(value,ord) WHERE private.cwl_grind_qualification_unit(value->>'metric',goal_mode)=d;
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
 END) THEN RAISE EXCEPTION 'invalid_category_minimum';END IF;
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
   k:=r->>'metric';d:=private.cwl_grind_qualification_unit(k,goal_mode);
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
  FROM jsonb_array_elements(checks) WITH ORDINALITY t(value,ord) WHERE private.cwl_grind_qualification_unit(value->>'metric',goal_mode)=d;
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
