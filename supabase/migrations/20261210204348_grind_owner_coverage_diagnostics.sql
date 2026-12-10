-- Installed 2026-12-10; portable schema statements. Production guards executed around migration.
BEGIN;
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


-- Diagnostic only: a chain of overlapping observed rolling log windows.
-- No claim of provider completeness or automatic negative scoring.
-- The oldest timestamp may be truncated at the provider's page boundary;
-- exclude that millisecond from the candidate covered interval.
CREATE FUNCTION private.cwl_grind_battle_coverage_review(p_clan uuid,p_tag text,p_player text,p_lo timestamptz,p_hi timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $coverage$
 WITH valid AS (
  SELECT p_lo lo,p_hi hi WHERE p_lo IS NOT NULL AND p_hi IS NOT NULL
   AND isfinite(p_lo) AND isfinite(p_hi) AND p_hi>p_lo
   AND p_hi<=statement_timestamp() AND p_hi-p_lo<=interval '366 days'
   AND EXISTS(SELECT 1 FROM public.cwl_clans c WHERE c.id=p_clan AND c.clash_tag=p_tag)
 ), all_polls AS (
  SELECT p.observed_at,p.quality,r.raw_count,r.timed_count,r.paged,r.oldest_at,r.read_started,r.received_at,
   coalesce(p.quality='clean' AND NOT r.paged AND r.raw_count>0 AND r.raw_count=r.timed_count
    AND r.oldest_at+interval '1 millisecond'<r.read_started,false) usable
  FROM private.cwl_grind_battle_poll_observations p
  LEFT JOIN private.cwl_grind_battle_response_coverage r USING(clan_id,source_clash_tag,player_tag,observed_at)
  CROSS JOIN valid v
  WHERE p.clan_id=p_clan AND p.source_clash_tag=p_tag AND p.player_tag=p_player
   AND p.observed_at>=v.lo AND p.observed_at<v.hi+interval '3 hours'
 ), usable AS (
  SELECT greatest(oldest_at+interval '1 millisecond',p_lo) lo,least(read_started,p_hi) hi,
   oldest_at,read_started,received_at FROM all_polls
  WHERE usable AND oldest_at<p_hi AND read_started>p_lo
 ), ranges AS (
  SELECT coalesce(range_agg(tstzrange(lo,hi,'[)')) FILTER(WHERE hi>lo),'{}'::tstzmultirange) covered,
   coalesce(bool_or(oldest_at<p_lo),false) baseline,
   coalesce(bool_or(read_started>=p_hi AND received_at>=p_hi),false) closing
  FROM usable
 ), stats AS (
  SELECT count(*) polls,count(*) FILTER(WHERE usable) usable_polls,
   count(*) FILTER(WHERE quality='partial') partial_polls,
   count(*) FILTER(WHERE read_started IS NULL) missing_meta,
   count(*) FILTER(WHERE raw_count=0) empty_polls,
   count(*) FILTER(WHERE paged) paged_polls,
   count(*) FILTER(WHERE raw_count<>timed_count) malformed_times
  FROM all_polls
 ), reviewed AS (
  SELECT count(*) FILTER(WHERE scope_status IN ('transition','gap','unobserved')) pending,
   count(*) FILTER(WHERE scope_status IN ('conflict','battle_conflict')) conflicts
  FROM valid v CROSS JOIN LATERAL private.cwl_grind_battle_membership_review(p_clan,p_tag,p_player,v.lo,v.hi)
 ), combined AS (
  SELECT s.*,r.*,m.*,
   CASE WHEN EXISTS(SELECT 1 FROM valid) THEN tstzmultirange(tstzrange(p_lo,p_hi,'[)'))-r.covered ELSE '{}'::tstzmultirange END uncovered
  FROM stats s CROSS JOIN ranges r CROSS JOIN reviewed m
 )
 SELECT jsonb_build_object(
  'reason',CASE WHEN NOT EXISTS(SELECT 1 FROM valid) THEN 'invalid_or_unfinished'
   WHEN polls=0 THEN 'no_polls' WHEN usable_polls=0 THEN 'no_usable_polls'
   WHEN NOT baseline THEN 'missing_baseline' WHEN NOT closing THEN 'missing_closing_poll'
   WHEN uncovered<>'{}'::tstzmultirange THEN 'log_window_gap'
   WHEN conflicts>0 THEN 'battle_conflict' WHEN pending>0 THEN 'membership_unresolved'
   ELSE 'observed_log_chain' END,
  'polls',polls,'usablePolls',usable_polls,'partialPolls',partial_polls,'missingMetadata',missing_meta,
  'emptyPolls',empty_polls,'pagedPolls',paged_polls,'malformedTimes',malformed_times,
  'pendingMembership',pending,'conflicts',conflicts,'baselineObserved',baseline,'closingObserved',closing,
  'uncoveredSeconds',CASE WHEN EXISTS(SELECT 1 FROM valid) THEN
   (SELECT coalesce(sum(extract(epoch FROM upper(g)-lower(g))),0) FROM unnest(uncovered) g) ELSE NULL END,
  'policy','diagnostic_rolling_log_v1')
 FROM combined
$coverage$;
REVOKE ALL ON FUNCTION private.cwl_grind_battle_coverage_review(uuid,text,text,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated,service_role;


-- Owner-only read-only diagnosis. Never put this in public event snapshots,
-- official receipts or the scoring witness. No participant decisions are changed.
CREATE FUNCTION public.cwl_grind_coverage_review(p_clan uuid,p_id uuid,p_witness text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $review$
DECLARE actor uuid:=auth.uid(); own text; c public.cwl_activity_campaigns%rowtype;
 result jsonb; player jsonb; diag jsonb; rows jsonb:='[]'; need_donation boolean; need_battle boolean;
BEGIN
 SELECT clash_tag INTO own FROM public.cwl_clans WHERE id=p_clan AND owner_user_id=actor FOR SHARE;
 IF actor IS NULL OR NOT FOUND THEN RAISE EXCEPTION 'activity_owner_only' USING ERRCODE='42501';END IF;
 SELECT * INTO c FROM public.cwl_activity_campaigns WHERE id=p_id AND clan_id=p_clan AND clan_tag=own FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'activity_not_found' USING ERRCODE='42501';END IF;
 IF c.official IS NOT NULL OR c.empty_closure IS NOT NULL OR c.start_at IS NULL OR c.end_at>now() THEN RAISE EXCEPTION 'coverage_review_unavailable';END IF;
 result:=private.cwl_activity_manage_internal(actor,p_clan,'read',c.id);
 IF p_witness IS NULL OR p_witness IS DISTINCT FROM result->>'witness' THEN RAISE EXCEPTION 'activity_evidence_changed' USING ERRCODE='40001';END IF;
 IF jsonb_array_length(result->'rows')>500 THEN RAISE EXCEPTION 'coverage_review_limit';END IF;
 FOR player IN SELECT value FROM jsonb_array_elements(result->'rows') WHERE value->>'status'='unknown' OR value#>>'{qualification,bonusPending}'='true' LOOP
  SELECT coalesce(bool_or(x->>'metric'='donations'),false),
   coalesce(bool_or(x->>'metric' IN ('homeAttacks','homeStars','homeTriples','rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars')),false)
  INTO need_donation,need_battle FROM jsonb_array_elements(coalesce(player->'checks','[]')||coalesce(player#>'{qualification,bonusResults}','[]')) x
  WHERE x->>'status'='unknown';
  diag:=jsonb_build_object('tag',player->>'tag','name',player->>'name','status',player->>'status','bonusPending',coalesce(player#>'{qualification,bonusPending}','false'::jsonb));
  IF need_donation THEN diag:=diag||jsonb_build_object('donations',private.cwl_grind_donation_bounds(p_clan,own,player->>'tag',c.start_at,c.end_at));END IF;
  IF need_battle THEN diag:=diag||jsonb_build_object('battle',private.cwl_grind_battle_coverage_review(p_clan,own,player->>'tag',c.start_at,c.end_at));END IF;
  rows:=rows||jsonb_build_array(diag);
 END LOOP;
 RETURN jsonb_build_object('id',c.id,'revision',c.revision,'witness',result->>'witness','checkedAt',clock_timestamp(),'rows',rows,'diagnosticOnly',true);
END
$review$;
REVOKE ALL ON FUNCTION public.cwl_grind_coverage_review(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_coverage_review(uuid,uuid,text) TO authenticated;

COMMIT;
