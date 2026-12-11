-- Public presentation only. Derive a single boolean from the authoritative
-- event decision, never from zero tickets and never expose decisions or notes.
DO $patch$
DECLARE f regprocedure:='private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)'::regprocedure;
 d text:=pg_get_functiondef(f);
 a text:=$a$'name',p.display_name,'status',p.r->>'status',$a$;
 b text:=$b$'name',p.display_name,'status',p.r->>'status',
   'organizer',coalesce(p_result->'decisions'->(p.r->>'tag')->'organizer'='true'::jsonb,false)
    AND p.r->>'status'='excluded'
    AND NOT EXISTS(SELECT 1 FROM source CROSS JOIN LATERAL jsonb_array_elements(pool) x WHERE x->>'tag'=p.r->>'tag'),$b$;
BEGIN
 IF position($marker$'organizer',coalesce(p_result->$marker$ in d)>0 THEN RETURN; END IF;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'organizer projection anchor changed';END IF;
 EXECUTE replace(d,a,b);
 IF has_function_privilege('anon',f,'execute') OR has_function_privilege('authenticated',f,'execute') OR has_function_privilege('service_role',f,'execute') THEN RAISE EXCEPTION 'projection ACL changed';END IF;
END $patch$;
