-- EXPERIMENTAL: pragmatic Grind scoring convention approved 10.12.2026.
-- Two nearby present observations in the same visit are sufficient for
-- contest credit; a hidden brief leave/rejoin is not a disqualifier.
-- Known absence, missing brackets, gaps and conflicts never subtract credit
-- from other attacks and never set a player's eligibility to failed.
CREATE FUNCTION private.cwl_grind_battle_progress(p_clan uuid,p_tag text,p_player text,p_start date,p_end date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $progress$
 WITH bounds AS (
  SELECT p_start::timestamp AT TIME ZONE 'Europe/Vienna' lo,
   (p_end+1)::timestamp AT TIME ZONE 'Europe/Vienna' hi
  WHERE p_end>=p_start
 ), reviewed AS (
  SELECT r.* FROM bounds b CROSS JOIN LATERAL
   private.cwl_grind_battle_membership_review(p_clan,p_tag,p_player,b.lo,b.hi) r
 ), eligible AS (
  SELECT mode,count(*)::bigint attacks,sum(stars)::bigint stars,
   count(*) FILTER(WHERE stars=3)::bigint triples
  FROM reviewed WHERE scope_status='bracketed_present'
   AND (mode<>'HOME_VILLAGE' OR stars>=1) GROUP BY mode
 ), metrics AS (
  SELECT (CASE mode WHEN 'RANKED' THEN 'ranked' WHEN 'HOME_VILLAGE' THEN 'home' ELSE 'legend' END)||m.name metric,
   m.value FROM eligible CROSS JOIN LATERAL
   (VALUES ('Attacks',attacks),('Stars',stars),('Triples',triples)) m(name,value)
   WHERE mode<>'LEGEND' OR m.name<>'Triples'
 ), coverage AS (
  SELECT count(*) FILTER(WHERE scope_status='bracketed_absent') absent,
   count(*) FILTER(WHERE scope_status IN ('transition','gap','unobserved')) pending,
   count(*) FILTER(WHERE scope_status IN ('conflict','battle_conflict')) conflicts,
   count(*) FILTER(WHERE scope_status='bracketed_present' AND mode='HOME_VILLAGE' AND stars=0) home_losses
  FROM reviewed
 )
 SELECT jsonb_build_object('evidence',coalesce((SELECT jsonb_object_agg(metric,
  jsonb_build_object('value',value,'coverage','lower_bound')) FROM metrics),'{}'::jsonb),
  'membershipPolicy','observed_brackets_v1','coverage','unknown','excludedAbsent',absent,
  'pendingScope',pending,'conflicts',conflicts,'excludedHomeLosses',home_losses)
 FROM coverage
$progress$;
REVOKE ALL ON FUNCTION private.cwl_grind_battle_progress(uuid,text,text,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_battle_progress(uuid,text,text,date,date) TO service_role;
