-- Administrator-only; one sample per day, no billing claim or automatic notifications.
SELECT sampled_day, sampled_at, database_bytes, cron_bytes, assumed_limit_bytes,
 round(database_bytes::numeric*100/assumed_limit_bytes,2) AS assumed_percent,
 private.cwl_resource_storage_status(database_bytes,assumed_limit_bytes) AS status,
 database_bytes-lag(database_bytes) OVER(ORDER BY sampled_day) AS change_bytes
FROM private.cwl_resource_storage_daily ORDER BY sampled_day DESC;
