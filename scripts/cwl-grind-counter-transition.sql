-- #366: candidate counter arithmetic, not a deployed migration.
-- The caller MUST provide chronologically ordered, complete provider observations
-- and independent reset proof. No automatic reset inference from a falling counter.
BEGIN;
CREATE FUNCTION private.cwl_grind_counter_transition(
 p_previous_from timestamptz,p_previous_to timestamptz,p_previous_present boolean,p_previous_value integer,
 p_current_from timestamptz,p_current_to timestamptz,p_current_present boolean,p_current_value integer,
 p_reset_kind text DEFAULT NULL,p_reset_not_before timestamptz DEFAULT NULL
) RETURNS TABLE(amount bigint,interval_from timestamptz,interval_to timestamptz,reason text)
LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF p_current_from IS NULL OR p_current_to IS NULL OR NOT pg_catalog.isfinite(p_current_from)
 OR NOT pg_catalog.isfinite(p_current_to) OR p_current_from>p_current_to
 OR p_current_present IS NULL OR (NOT p_current_present AND p_current_value IS NOT NULL)
 OR p_current_value NOT BETWEEN 0 AND 9999999
 OR p_previous_value NOT BETWEEN 0 AND 9999999
 OR (p_previous_present IS FALSE AND p_previous_value IS NOT NULL)
 OR (p_previous_from IS NULL)<>(p_previous_to IS NULL)
 OR (p_previous_from IS NULL)<>(p_previous_present IS NULL)
 OR (p_previous_from IS NULL AND p_previous_value IS NOT NULL)
 OR (p_previous_from IS NOT NULL AND (NOT pg_catalog.isfinite(p_previous_from)
 OR NOT pg_catalog.isfinite(p_previous_to) OR p_previous_from>p_previous_to))
 OR (p_reset_kind IS NULL)<>(p_reset_not_before IS NULL)
 OR (p_reset_kind IS NOT NULL AND p_reset_kind NOT IN ('verified_rejoin','verified_season'))
 THEN RAISE EXCEPTION 'Invalid counter observation' USING ERRCODE='22023'; END IF;
 amount:=0; interval_to:=p_current_to; interval_from:=p_current_from;
 IF p_previous_from IS NULL THEN
  IF p_reset_kind IS NOT NULL THEN RAISE EXCEPTION 'Reset proof requires prior observation' USING ERRCODE='22023'; END IF;
  reason:='baseline'; RETURN NEXT; RETURN;
 END IF;
 IF p_current_from<p_previous_to OR p_current_to<=p_previous_to THEN
  -- The caller must NOT advance its checkpoint on this result.
  reason:='stale_or_overlapping'; RETURN NEXT; RETURN;
 END IF;
 IF p_reset_kind IS NOT NULL THEN
  IF NOT pg_catalog.isfinite(p_reset_not_before) OR p_reset_not_before<p_previous_from
   OR p_reset_not_before>p_current_to OR NOT p_current_present OR p_current_value IS NULL
   OR (p_reset_kind='verified_rejoin' AND p_previous_present)
   OR (p_reset_kind='verified_season' AND (NOT p_previous_present OR p_reset_not_before<p_previous_to))
  THEN RAISE EXCEPTION 'Invalid verified reset boundary' USING ERRCODE='22023'; END IF;
 END IF;
 IF NOT p_current_present THEN reason:='absent'; RETURN NEXT; RETURN; END IF;
 IF p_current_value IS NULL THEN reason:='missing_counter'; RETURN NEXT; RETURN; END IF;
 IF p_reset_kind IS NOT NULL THEN
  -- A certified new epoch starts from zero; the current value is a lower
  -- bound on donations in that epoch. Never subtract from prior events.
  amount:=p_current_value;interval_from:=p_reset_not_before;reason:=p_reset_kind;RETURN NEXT;RETURN;
 END IF;
 IF NOT p_previous_present THEN reason:='return_unverified';RETURN NEXT;RETURN; END IF;
 IF p_previous_value IS NULL THEN reason:='baseline_after_missing';RETURN NEXT;RETURN; END IF;
 IF p_current_to-p_previous_from>interval '3 hours' THEN reason:='observation_gap';RETURN NEXT;RETURN; END IF;
 IF p_current_value<p_previous_value THEN
  reason:='unverified_reset_or_correction';RETURN NEXT;RETURN;
 END IF;
 amount:=p_current_value::bigint-p_previous_value::bigint;
 interval_from:=p_previous_from;reason:=CASE WHEN amount=0 THEN 'unchanged' ELSE 'increase' END;
 RETURN NEXT;
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_grind_counter_transition(timestamptz,timestamptz,boolean,integer,timestamptz,timestamptz,boolean,integer,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
-- A delta is provably inside a campaign only when its ENTIRE uncertainty
-- interval lies in the inclusive Vienna dates. No prorating guessed activity.
CREATE FUNCTION private.cwl_grind_counter_window_amount(
 p_amount bigint,p_interval_from timestamptz,p_interval_to timestamptz,p_start date,p_end date
) RETURNS bigint LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT CASE WHEN p_amount>=0 AND p_interval_from<=p_interval_to
  AND p_end>=p_start AND p_interval_from>=p_start::timestamp AT TIME ZONE 'Europe/Vienna'
  AND p_interval_to<(p_end+1)::timestamp AT TIME ZONE 'Europe/Vienna'
 THEN p_amount ELSE 0::bigint END
$fn$;
REVOKE ALL ON FUNCTION private.cwl_grind_counter_window_amount(bigint,timestamptz,timestamptz,date,date) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
