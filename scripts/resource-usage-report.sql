-- Operator-only read-only report. Quota bytes are an explicit assumption;
-- verify the actual billing plan separately before interpreting thresholds.
WITH sizes AS (
 SELECT pg_database_size(current_database())::numeric AS used_bytes,
        500000000::numeric AS assumed_limit_bytes,
        pg_total_relation_size('cron.job_run_details') AS cron_bytes
), metrics AS (
 SELECT *, round(100*used_bytes/assumed_limit_bytes,2) AS pct FROM sizes
)
SELECT used_bytes::bigint AS database_bytes,cron_bytes,
 assumed_limit_bytes::bigint AS assumed_limit_bytes,pct AS assumed_percent,
 CASE WHEN pct>=90 THEN 'critical' WHEN pct>=80 THEN 'warning'
      WHEN pct>=60 THEN 'watch' ELSE 'normal' END AS storage_status
FROM metrics;
SELECT jobid,status,count(*) AS records,
 count(*) FILTER(WHERE end_time<now()-interval '7 days' AND status='succeeded') AS older_success,
 count(*) FILTER(WHERE end_time<now()-interval '30 days' AND status='failed') AS older_failure
FROM cron.job_run_details GROUP BY jobid,status ORDER BY jobid,status;
SELECT schemaname,relname,pg_total_relation_size(relid) AS allocated_bytes
FROM pg_stat_user_tables WHERE schemaname IN ('public','private','cron')
ORDER BY allocated_bytes DESC LIMIT 20;
