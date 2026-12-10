-- Release candidate only. Installs an INACTIVE cron job transactionally.
-- The executor's independent switch must still be false.
BEGIN;
DO $guard$
DECLARE job bigint;
BEGIN
 IF to_regprocedure('private.cwl_grind_retention_tick()') IS NULL OR to_regclass('private.cwl_grind_retention_config') IS NULL THEN
  RAISE EXCEPTION 'retention backend missing';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM private.cwl_grind_retention_config WHERE singleton AND NOT enabled) THEN
  RAISE EXCEPTION 'retention must be disabled before installing schedule';
 END IF;
 IF EXISTS(SELECT 1 FROM cron.job WHERE jobname='cwl-grind-retention') THEN
  RAISE EXCEPTION 'retention schedule already exists; inspect manually';
 END IF;
 -- Run hourly, a single 100-parent batch; exact cutoff enforced by executor.
 job:=cron.schedule('cwl-grind-retention','47 * * * *','SELECT private.cwl_grind_retention_tick()');
 PERFORM cron.alter_job(job,active=>false);
 IF NOT EXISTS(SELECT 1 FROM cron.job WHERE jobid=job AND NOT active AND command='SELECT private.cwl_grind_retention_tick()') THEN
  RAISE EXCEPTION 'inactive schedule could not be verified';
 END IF;
END $guard$;
COMMIT;
-- Activation is a separate, reviewed operational action. Never flip either switch here.
