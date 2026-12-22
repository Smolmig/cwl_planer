\set ON_ERROR_STOP on
-- Settings-only migration 20261222100000: the atomic RPC gets its own API time limit and the link check avoids nested
-- loops on rows without statistics. Synthetic disposable database only.
do $$ begin
 if not exists(select from pg_proc where oid='public.cwl_clashperk_batch(uuid,jsonb,text)'::regprocedure
   and 'statement_timeout=60s'=any(proconfig)) then raise exception 'cwl_clashperk_batch: statement_timeout missing'; end if;
 if not exists(select from pg_proc where oid='private.cwl_cp_check_links(uuid,text,jsonb)'::regprocedure
   and 'enable_nestloop=off'=any(proconfig)) then raise exception 'cwl_cp_check_links: planner setting missing'; end if;
end $$;
