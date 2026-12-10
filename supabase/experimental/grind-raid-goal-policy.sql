-- EXPERIMENTAL: new Grind Raid goals reward only completed personal attack limits.
-- Do not rewrite any existing campaign or official receipt. Old rules may
-- still be saved unchanged; changing them requires removing old raid goals.
DO $patch$
DECLARE f regprocedure:='private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean)'::regprocedure;
 d text:=pg_get_functiondef(f);a text;b text;
BEGIN
 a:=$old$  select value->'minimum' into flexible from jsonb_array_elements(p_rules) where value->>'metric'='qualificationPolicy';$old$;
 b:=$new$  if (p_action='create' or p_rules is distinct from c.rules) and exists(
   select 1 from jsonb_array_elements(p_rules) r where r->>'metric' in ('raidAttacks','capitalGold')
  ) then raise exception 'legacy_raid_goal';end if;
  select value->'minimum' into flexible from jsonb_array_elements(p_rules) where value->>'metric'='qualificationPolicy';$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'raid goal validation anchor changed';END IF;
 EXECUTE replace(d,a,b);
 IF has_function_privilege('anon',f,'execute') THEN RAISE EXCEPTION 'unexpected activity ACL';END IF;
END
$patch$;
