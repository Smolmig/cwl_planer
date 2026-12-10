-- EXPERIMENTAL: private, bounded resource history; no public RPC.
-- The 500,000,000-byte quota is a working assumption, not billing telemetry.
CREATE TABLE private.cwl_resource_storage_daily (
 sampled_day date PRIMARY KEY,
 sampled_at timestamptz NOT NULL,
 database_bytes bigint NOT NULL CHECK(database_bytes>=0),
 cron_bytes bigint NOT NULL CHECK(cron_bytes>=0),
 assumed_limit_bytes bigint NOT NULL CHECK(assumed_limit_bytes>0),
 CHECK(cron_bytes<=database_bytes)
);
ALTER TABLE private.cwl_resource_storage_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_resource_storage_daily FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.cwl_resource_storage_status(p_bytes bigint,p_limit bigint)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path='' AS $status$
 SELECT CASE WHEN p_bytes<0 OR p_limit<=0 THEN 'unknown'
 WHEN p_bytes::numeric*100>=p_limit::numeric*90 THEN 'critical'
 WHEN p_bytes::numeric*100>=p_limit::numeric*80 THEN 'warning'
 WHEN p_bytes::numeric*100>=p_limit::numeric*60 THEN 'watch'
 ELSE 'normal' END
$status$;
REVOKE ALL ON FUNCTION private.cwl_resource_storage_status(bigint,bigint) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.cwl_sample_storage_health()
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $sample$
DECLARE sampled timestamptz:=clock_timestamp(); day_utc date:=(sampled AT TIME ZONE 'UTC')::date;
 used bigint; cron_used bigint; quota bigint:=500000000;
BEGIN
 IF current_user<>'postgres' THEN RAISE EXCEPTION 'administrator only' USING ERRCODE='42501';END IF;
 used:=pg_database_size(current_database());cron_used:=pg_total_relation_size('cron.job_run_details'::regclass);
 INSERT INTO private.cwl_resource_storage_daily AS old
 (sampled_day,sampled_at,database_bytes,cron_bytes,assumed_limit_bytes)
 VALUES(day_utc,sampled,used,cron_used,quota)
 ON CONFLICT(sampled_day) DO UPDATE SET sampled_at=excluded.sampled_at,database_bytes=excluded.database_bytes,
 cron_bytes=excluded.cron_bytes,assumed_limit_bytes=excluded.assumed_limit_bytes
 WHERE excluded.sampled_at>=old.sampled_at;
 -- One row/day, keep today plus 89 preceding UTC dates, never touch application tables.
 DELETE FROM private.cwl_resource_storage_daily WHERE sampled_day<day_utc-89;
 RETURN jsonb_build_object('sampledAt',sampled,'status',private.cwl_resource_storage_status(used,quota),
 'databaseBytes',used,'cronBytes',cron_used,'assumedLimitBytes',quota);
END
$sample$;
REVOKE ALL ON FUNCTION private.cwl_sample_storage_health() FROM PUBLIC,anon,authenticated,service_role;
-- SCHEDULE (deploy only after verified fixture and administrator preflight)
SELECT cron.schedule('cwl-resource-storage-daily','53 3 * * *',
 $job$SELECT private.cwl_sample_storage_health();$job$);
