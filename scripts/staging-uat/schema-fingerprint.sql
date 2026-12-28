-- READ-ONLY drift check for the import contract. Run in the TEST project SQL editor and compare with the CI job summary
-- "Import schema fingerprint" of the exact candidate (same query on the disposable PostgreSQL after the migration tree).
-- Equal md5 per row = the TEST database holds the function bodies of the candidate. Counts/hashes only.
select name, md5(pg_get_functiondef(oid)) as body_md5
from (select p.oid, n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as name
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where (n.nspname,p.proname) in (('private','cwl_cp_check_links'),('private','cwl_cp_validate'),('private','cwl_cp_store'),
        ('public','cwl_clashperk_batch'),('public','cwl_clashperk_stored_context'))) f
order by name;
