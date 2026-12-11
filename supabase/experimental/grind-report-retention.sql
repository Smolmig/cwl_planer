-- Report-only retention proposal. No scheduled deletion is installed here.
-- Resolved: keep until 14 days after event end AND 7 days after resolution.
-- Open: keep until 30 days after event end AND 14 days after receipt.
-- Exact event end, or end of the last Vienna calendar day for legacy events.
-- Preview is the default. Only the DB administrator may run the executor.
CREATE FUNCTION private.cwl_grind_report_retention(p_apply boolean DEFAULT false,p_at timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $retention$
DECLARE eligible integer; removed integer:=0;
BEGIN
 IF p_apply IS NULL OR p_at IS NULL OR NOT isfinite(p_at) THEN RAISE EXCEPTION 'invalid retention request'; END IF;
 IF p_apply AND NOT pg_try_advisory_xact_lock(hashtextextended('cwl-grind-report-retention',0)) THEN
  RETURN jsonb_build_object('status','busy','deleted',0);
 END IF;
 SELECT count(*) INTO eligible FROM private.cwl_grind_problem_reports r
 JOIN public.cwl_activity_campaigns a ON a.id=r.campaign_id
 WHERE (r.resolved_at IS NOT NULL AND r.resolved_at<=p_at-interval '7 days'
  AND coalesce(a.end_at,(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna')<=p_at-interval '14 days')
 OR (r.resolved_at IS NULL AND r.created_at<=p_at-interval '14 days'
  AND coalesce(a.end_at,(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna')<=p_at-interval '30 days');
 IF p_apply THEN
  WITH candidates AS MATERIALIZED (
   SELECT r.id FROM private.cwl_grind_problem_reports r
   JOIN public.cwl_activity_campaigns a ON a.id=r.campaign_id
   WHERE (r.resolved_at IS NOT NULL AND r.resolved_at<=p_at-interval '7 days'
    AND coalesce(a.end_at,(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna')<=p_at-interval '14 days')
   OR (r.resolved_at IS NULL AND r.created_at<=p_at-interval '14 days'
    AND coalesce(a.end_at,(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna')<=p_at-interval '30 days')
   ORDER BY r.created_at,r.id LIMIT 250 FOR UPDATE OF r,a SKIP LOCKED
  ), gone AS (
   DELETE FROM private.cwl_grind_problem_reports r USING candidates c WHERE r.id=c.id RETURNING r.id
  ) SELECT count(*) INTO removed FROM gone;
 END IF;
 RETURN jsonb_build_object('status','ok','mode',CASE WHEN p_apply THEN 'apply' ELSE 'preview' END,
 'eligibleBefore',eligible,'deleted',removed,'batchLimit',250);
END $retention$;
REVOKE ALL ON FUNCTION private.cwl_grind_report_retention(boolean,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
