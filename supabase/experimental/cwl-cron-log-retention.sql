-- Technical logs only. No application or backup data is affected.
-- Run once per day as the same administrator who owns the existing cron jobs.
-- Keep successful terminal runs for 7 days, failed terminal runs for 30.
-- Do not remove active/incomplete runs, unknown statuses, or unrelated jobs.
SELECT cron.schedule('cwl-cron-log-retention','43 3 * * *',
 $job$
 DELETE FROM cron.job_run_details d
 USING cron.job j
 WHERE d.jobid=j.jobid
 AND j.jobname IN ('cwl-clan-collector-independent','cwl-strategic-recompute-pending','cwl-cron-log-retention')
 AND d.end_time IS NOT NULL
 AND ((d.status='succeeded' AND d.end_time<now()-interval '7 days')
   OR (d.status='failed' AND d.end_time<now()-interval '30 days'));
 $job$);
