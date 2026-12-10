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
