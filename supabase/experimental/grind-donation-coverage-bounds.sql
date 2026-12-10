-- Diagnostic only; does not change eligibility, totals or frozen receipts.
-- Upper candidate assumes a non-resetting counter and same observed visit.
-- Do not interpret a successful observation or a clean sequence as proof of
-- an invisible provider reset. A policy/season guard is required before use
-- for automatic negative scoring.
CREATE FUNCTION private.cwl_grind_donation_bounds(p_clan uuid,p_tag text,p_player text,p_lo timestamptz,p_hi timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $bounds$
 WITH valid AS (
  SELECT p_lo lo,p_hi hi WHERE p_lo IS NOT NULL AND p_hi IS NOT NULL
   AND isfinite(p_lo) AND isfinite(p_hi) AND p_hi>p_lo
   AND p_hi<=statement_timestamp() AND p_hi-p_lo<=interval '366 days'
   AND EXISTS(SELECT 1 FROM public.cwl_clans c WHERE c.id=p_clan AND c.clash_tag=p_tag)
 ), baseline AS (
  SELECT s.* FROM private.cwl_grind_donation_samples s,valid v
  WHERE s.clan_id=p_clan AND s.source_clash_tag=p_tag AND s.player_tag=p_player
   AND s.read_started>=v.lo-interval '15 minutes' AND s.recorded_at<=v.lo
  ORDER BY s.read_started DESC LIMIT 1
 ), closing AS (
  SELECT s.* FROM private.cwl_grind_donation_samples s,valid v
  WHERE s.clan_id=p_clan AND s.source_clash_tag=p_tag AND s.player_tag=p_player
   AND s.read_started>=v.hi AND s.recorded_at<=v.hi+interval '15 minutes'
  ORDER BY s.read_started LIMIT 1
 ), ordered AS (
  SELECT s.*,lag(s.counter) OVER seq prev_counter,lag(s.visit_number) OVER seq prev_visit,
    lag(s.read_started) OVER seq prev_read,lag(s.recorded_at) OVER seq prev_recorded
  FROM private.cwl_grind_donation_samples s,baseline b,closing e
  WHERE s.clan_id=p_clan AND s.source_clash_tag=p_tag AND s.player_tag=p_player
   AND s.read_started BETWEEN b.read_started AND e.read_started
  WINDOW seq AS (ORDER BY s.read_started)
 ), measured AS (
  SELECT count(*) n,count(*) FILTER(WHERE counter IS NULL) missing,
   count(*) FILTER(WHERE prev_read IS NOT NULL AND recorded_at-prev_read>interval '15 minutes') gaps,
   count(*) FILTER(WHERE prev_read IS NOT NULL AND read_started<prev_recorded) overlapping,
   count(*) FILTER(WHERE prev_read IS NOT NULL AND visit_number<>prev_visit) changes,
   count(*) FILTER(WHERE prev_counter IS NOT NULL AND counter<prev_counter) resets,
   coalesce(sum(counter-prev_counter) FILTER(WHERE prev_counter IS NOT NULL AND counter>=prev_counter
    AND prev_read>=p_lo AND recorded_at<p_hi AND visit_number=prev_visit AND recorded_at-prev_read<=interval '15 minutes'),0)::bigint observed_inside
  FROM ordered
 ), lower_value AS (
  SELECT coalesce((SELECT amount FROM private.cwl_grind_donation_window_timed(p_clan,p_tag,p_lo,p_hi) WHERE player_tag=p_player),0)::bigint amount
 ), flags AS (
  SELECT m.*,l.amount,b.counter start_counter,e.counter end_counter,b.read_started first_at,e.recorded_at last_at,
   EXISTS(SELECT 1 FROM private.cwl_grind_battle_roster_points rp WHERE rp.clan_id=p_clan AND rp.source_clash_tag=p_tag AND rp.player_tag=p_player AND rp.observed_at BETWEEN b.read_started AND e.recorded_at AND (NOT rp.is_present OR rp.visit_number<>b.visit_number)) absence,
   CASE WHEN b.read_started IS NULL OR e.read_started IS NULL THEN false ELSE
     EXISTS(SELECT 1 FROM generate_series(date_trunc('day',b.read_started AT TIME ZONE 'UTC'),date_trunc('day',e.recorded_at AT TIME ZONE 'UTC'),interval '1 day') day
       WHERE extract(isodow FROM day)=1 AND (day+interval '5 hours') AT TIME ZONE 'UTC' BETWEEN b.read_started AND e.recorded_at)
     OR date_trunc('month',b.read_started AT TIME ZONE 'UTC')<>date_trunc('month',e.recorded_at AT TIME ZONE 'UTC')
   END possible_season_boundary
  FROM measured m CROSS JOIN lower_value l LEFT JOIN baseline b ON true LEFT JOIN closing e ON true
 ), classified AS (
  SELECT *,CASE WHEN NOT EXISTS(SELECT 1 FROM valid) THEN 'invalid_or_unfinished'
   WHEN first_at IS NULL THEN 'missing_baseline' WHEN last_at IS NULL THEN 'missing_closing_sample'
   WHEN missing>0 THEN 'missing_counter' WHEN changes>0 OR absence THEN 'membership_change'
   WHEN resets>0 THEN 'counter_reset' WHEN gaps>0 OR overlapping>0 THEN 'observation_gap'
   WHEN possible_season_boundary THEN 'possible_season_boundary'
   WHEN end_counter-start_counter<greatest(amount,observed_inside) THEN 'inconsistent_lower_bound'
   ELSE 'bounded_observations' END reason
  FROM flags
 )
 SELECT jsonb_build_object('lowerBound',amount,'sampleLowerBound',observed_inside,
  'candidateUpperBound',CASE WHEN reason='bounded_observations' THEN end_counter-start_counter ELSE NULL END,
  'reason',reason,'samples',n,'baselineAt',first_at,'closingAt',last_at,
  'missingCounters',missing,'gaps',gaps,'membershipChanges',changes,'resets',resets,
  'policy','diagnostic_observed_counter_v1')
 FROM classified
$bounds$;
REVOKE ALL ON FUNCTION private.cwl_grind_donation_bounds(uuid,text,text,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
