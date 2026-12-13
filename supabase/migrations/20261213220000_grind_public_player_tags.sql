-- Explicit public player-tag display, limited to participants of a published event.
-- Keep event-scoped public refs for selection, reports, draw receipts and authorization.
DO $patch$
DECLARE d text:=pg_get_functiondef('private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)'::regprocedure);
 a text:='jsonb_build_object(''id'',p.ref,''name'',p.display_name,''status'',p.r->>''status'',';
 b text:='jsonb_build_object(''id'',p.ref,''name'',p.display_name,''playerTag'',CASE WHEN (p.r->>''tag'') ~ ''^#[0289PYLQGRJCUV]{3,15}$'' THEN p.r->>''tag'' ELSE NULL END,''status'',p.r->>''status'',';
BEGIN
 IF strpos(d,b)>0 THEN RETURN; END IF;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'public player tag projection anchor changed'; END IF;
 EXECUTE replace(d,a,b);
END $patch$;
