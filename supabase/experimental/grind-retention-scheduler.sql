-- Release candidate only. Installs an INACTIVE cron job transactionally.
-- The executor's independent switch must still be false.
BEGIN;
DO $guard$
DECLARE v_job_id bigint;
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
 -- Every five minutes, offset from the fast collector and publication refresh.
 -- One 500-parent batch; exact cutoff enforced by executor.
 v_job_id:=cron.schedule('cwl-grind-retention','4-59/5 * * * *','SELECT private.cwl_grind_retention_tick()');
 PERFORM cron.alter_job(v_job_id,active=>false);
 IF NOT EXISTS(SELECT 1 FROM cron.job j WHERE j.jobid=v_job_id AND NOT j.active AND j.schedule='4-59/5 * * * *' AND j.command='SELECT private.cwl_grind_retention_tick()') THEN
  RAISE EXCEPTION 'inactive schedule could not be verified';
 END IF;
END $guard$;
COMMIT;
-- Activation is a separate, reviewed operational action. Never flip either switch here.
