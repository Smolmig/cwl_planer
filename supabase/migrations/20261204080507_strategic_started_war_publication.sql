-- Fix PostgreSQL operator precedence in the existing publisher. Do not
-- alter its locks, authorization, CAS, freshness or other validation.
do $fix$
declare
 fn regprocedure:='public.cwl_publish_strategic_assignment(uuid,uuid,text,uuid,bigint,timestamptz,jsonb)'::regprocedure;
 original text;
 broken constant text:=$old$not (day_row->'lineup' @> round_row->'lineup' and round_row->'lineup' @> day_row->'lineup')$old$;
 corrected constant text:=$new$not ((day_row->'lineup') @> (round_row->'lineup') and (round_row->'lineup') @> (day_row->'lineup'))$new$;
begin
 original:=pg_get_functiondef(fn);
 if not has_function_privilege('service_role',fn,'EXECUTE')
    or has_function_privilege('authenticated',fn,'EXECUTE')
    or has_function_privilege('anon',fn,'EXECUTE') then
  raise exception 'unexpected publisher permissions';
 end if;
 if strpos(original,corrected)>0 and strpos(original,broken)=0 then return;end if;
 if (length(original)-length(replace(original,broken,'')))/length(broken)<>1 then
  raise exception 'unexpected publisher body';
 end if;
 execute replace(original,broken,corrected);
 if pg_get_functiondef(fn) is distinct from replace(original,broken,corrected) then
  raise exception 'publisher definition changed beyond expected correction';
 end if;
 if not has_function_privilege('service_role',fn,'EXECUTE')
    or has_function_privilege('authenticated',fn,'EXECUTE')
    or has_function_privilege('anon',fn,'EXECUTE') then
  raise exception 'publisher permissions changed';
 end if;
end;
$fix$;
