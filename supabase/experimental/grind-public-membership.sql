-- Add presentation-only presence to the cached projection. Never filter the
-- authoritative qualification rows or the immutable ticket pool.
DO $patch$
DECLARE f regprocedure:='private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)'::regprocedure;
 d text:=pg_get_functiondef(f);
 a text:=$a$'name',p.display_name,'status',p.r->>'status',$a$;
 b text:=$b$'name',p.display_name,'status',p.r->>'status','currentMember',t.is_present,$b$;
BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'public membership projection anchor changed';END IF;
 EXECUTE replace(d,a,b);
 IF has_function_privilege('anon',f,'execute') OR has_function_privilege('authenticated',f,'execute') THEN RAISE EXCEPTION 'projection ACL changed';END IF;
END $patch$;
