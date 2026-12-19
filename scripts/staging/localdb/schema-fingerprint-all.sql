-- Ein Fingerabdruck je Objekt (Name|md5). Nur public/private-Schemata, keine Laufzeitdaten.
select 'fn|'||n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')|'||md5(pg_get_functiondef(p.oid))
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','private') and p.prokind in('f','p')
union all
select 'col|'||c.table_schema||'.'||c.table_name||'.'||c.column_name||'|'||md5(coalesce(c.data_type,'')||coalesce(c.column_default,'')||c.is_nullable)
 from information_schema.columns c where c.table_schema in('public','private')
union all
select 'con|'||n.nspname||'.'||t.relname||'.'||co.conname||'|'||md5(pg_get_constraintdef(co.oid))
 from pg_constraint co join pg_class t on t.oid=co.conrelid join pg_namespace n on n.oid=t.relnamespace where n.nspname in('public','private')
union all
select 'idx|'||schemaname||'.'||tablename||'.'||indexname||'|'||md5(indexdef) from pg_indexes where schemaname in('public','private')
union all
select 'trg|'||n.nspname||'.'||c.relname||'.'||tg.tgname||'|'||md5(pg_get_triggerdef(tg.oid))
 from pg_trigger tg join pg_class c on c.oid=tg.tgrelid join pg_namespace n on n.oid=c.relnamespace where not tg.tgisinternal and n.nspname in('public','private')
union all
select 'pol|'||schemaname||'.'||tablename||'.'||policyname||'|'||md5(coalesce(qual,'')||coalesce(with_check,'')||cmd||roles::text) from pg_policies where schemaname in('public','private');
