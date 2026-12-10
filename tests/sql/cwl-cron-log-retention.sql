-- Test the exact scheduled DELETE against isolated fixture tables.
BEGIN;
CREATE TEMP TABLE fixture_jobs(jobid bigint PRIMARY KEY,jobname text);
CREATE TEMP TABLE fixture_runs(runid bigint PRIMARY KEY,jobid bigint,status text,end_time timestamptz);
INSERT INTO fixture_jobs VALUES(1,'cwl-clan-collector-independent'),(2,'cwl-strategic-recompute-pending'),(3,'unrelated-job'),(4,'cwl-cron-log-retention');
INSERT INTO fixture_runs VALUES
 (1,1,'succeeded',now()-interval '8 days'),
 (2,1,'succeeded',now()-interval '7 days'),
 (3,2,'failed',now()-interval '31 days'),
 (4,2,'failed',now()-interval '30 days'),
 (5,2,'running',NULL),
 (6,2,'starting',now()-interval '50 days'),
 (7,3,'succeeded',now()-interval '90 days'),
 (8,4,'succeeded',now()-interval '8 days'),
 (9,1,'succeeded',NULL),
 (10,99,'succeeded',now()-interval '90 days'),
 (11,2,'failed',now()-interval '10 days');
-- RETENTION_DELETE
DO $test$
BEGIN
 IF (SELECT array_agg(runid ORDER BY runid) FROM fixture_runs) IS DISTINCT FROM ARRAY[2,4,5,6,7,9,10,11]::bigint[] THEN
  RAISE EXCEPTION 'retention predicate removed protected rows or retained expired rows';
 END IF;
END
$test$;
-- RETENTION_DELETE
DO $test$
BEGIN
 IF (SELECT count(*) FROM fixture_runs)<>8 THEN RAISE EXCEPTION 'retention not idempotent';END IF;
END
$test$;
ROLLBACK;
