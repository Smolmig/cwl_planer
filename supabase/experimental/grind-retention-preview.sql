-- Diagnostic only: a conservative retention preview, never a DELETE.
-- The 3-day grace is provisional. Discord confirmation is not proof of
-- prize delivery, so confirmed winners remain protected until the owner
-- explicitly records handover of the final receipt. Unknown states also hold.
CREATE FUNCTION private.cwl_grind_retention_preview(p_at timestamptz DEFAULT statement_timestamp())
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $preview$
 WITH valid AS (
  SELECT p_at at_time,p_at-interval '72 hours' cutoff
  WHERE p_at IS NOT NULL AND isfinite(p_at) AND p_at<=statement_timestamp()
 ), windows AS MATERIALIZED (
  SELECT a.clan_id,a.clan_tag,
   coalesce(a.start_at,a.start_date::timestamp AT TIME ZONE 'Europe/Vienna')-interval '30 minutes' lo,
   coalesce(a.end_at,(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna') hi,
   CASE WHEN a.empty_closure IS NOT NULL THEN (a.empty_closure->>'closedAt')::timestamptz
        WHEN a.official IS NOT NULL AND a.winner_review->>'status'='unawarded' THEN (a.winner_review->>'reviewedAt')::timestamptz
        WHEN a.official IS NOT NULL AND a.winner_review->>'status'='confirmed'
         AND a.winner_review->>'handedBy' IS NOT NULL
         AND a.winner_review->>'reviewedAt' IS NOT NULL
         AND coalesce(a.replacement_draws->-1,a.official)->>'drawnAt' IS NOT NULL
         AND a.winner_review->>'handedWinner'=coalesce(a.replacement_draws->-1,a.official)#>>'{winner,tag}'
         AND (a.winner_review->>'handedAt')::timestamptz>=greatest((a.winner_review->>'reviewedAt')::timestamptz,(coalesce(a.replacement_draws->-1,a.official)->>'drawnAt')::timestamptz)
         THEN (a.winner_review->>'handedAt')::timestamptz
        ELSE NULL END safe_final_at
  FROM public.cwl_activity_campaigns a
 ), samples AS (
  SELECT 'donationSamples' kind,d.clan_id,d.source_clash_tag tag,d.read_started observed_at,d.recorded_at stored_at,interval '30 minutes' extension
  FROM private.cwl_grind_donation_samples d
  UNION ALL
  SELECT 'battlePolls',b.clan_id,b.source_clash_tag,b.observed_at,greatest(b.observed_at,r.received_at),interval '3 hours'
  FROM private.cwl_grind_battle_poll_observations b
  LEFT JOIN private.cwl_grind_battle_response_coverage r USING(clan_id,source_clash_tag,player_tag,observed_at)
  UNION ALL
  SELECT 'rawResponseMetadata',r.clan_id,r.source_clash_tag,r.observed_at,greatest(r.observed_at,r.received_at),interval '3 hours'
  FROM private.cwl_grind_battle_response_coverage r
 ), classified AS (
  SELECT s.kind,CASE
   WHEN s.stored_at>v.cutoff THEN 'recent'
   WHEN NOT EXISTS(SELECT 1 FROM windows w WHERE w.clan_id=s.clan_id AND w.clan_tag=s.tag
      AND s.observed_at>=w.lo AND s.observed_at<w.hi+s.extension) THEN 'orphanNeedsReview'
   WHEN EXISTS(SELECT 1 FROM windows w WHERE w.clan_id=s.clan_id AND w.clan_tag=s.tag
      AND s.observed_at>=w.lo AND s.observed_at<w.hi+s.extension
      AND (w.safe_final_at IS NULL OR w.safe_final_at>v.cutoff OR w.safe_final_at<w.hi)) THEN 'protectedEvent'
   ELSE 'candidate' END state
  FROM samples s CROSS JOIN valid v
 ), totals AS (
  SELECT k.kind,count(c.kind) total,count(*) FILTER(WHERE c.state='recent') recent,
   count(*) FILTER(WHERE c.state='orphanNeedsReview') orphan,
   count(*) FILTER(WHERE c.state='protectedEvent') protected,
   count(*) FILTER(WHERE c.state='candidate') candidates
  FROM (VALUES('donationSamples'),('battlePolls'),('rawResponseMetadata')) k(kind)
  LEFT JOIN classified c ON c.kind=k.kind GROUP BY k.kind
 )
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM valid) THEN jsonb_build_object('status','invalid_time','readOnly',true)
 ELSE jsonb_build_object('status','preview','readOnly',true,'graceDays',3,'asOf',p_at,
  'sources',(SELECT jsonb_object_agg(kind,jsonb_build_object('total',total,'recent',recent,'orphanNeedsReview',orphan,'protectedEvent',protected,'candidates',candidates)) FROM totals),
  'preserved',jsonb_build_array('sharedDonationIntervals','homeBattleRows','rankedAndLegendRows','sharedRosterPoints','warFacts','officialReceipts','confirmedReviewAudit'),
  'note','Discord confirmation alone does not establish prize handover; raw metadata rows are children of battle polls and must not be added as independent delete operations.')
 END
$preview$;
REVOKE ALL ON FUNCTION private.cwl_grind_retention_preview(timestamptz) FROM PUBLIC,anon,authenticated,service_role;
