-- EXPERIMENTAL: semantic compaction, not deletion or a production storage change.
-- Each nonconflicting segment contains only successive observations with
-- identical state and visit, with no inter-observation gap exceeding 3h.
-- Conflicting timestamps are always singleton segments.
CREATE FUNCTION private.cwl_grind_battle_roster_segments(p_clan uuid,p_tag text,p_player text)
RETURNS TABLE(first_at timestamptz,last_at timestamptz,present boolean,visit integer,conflicting boolean,point_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $segments$
 WITH pts AS (
  SELECT x.observed_at, bool_and(x.is_present) present,min(x.visit_number) visit,
   count(DISTINCT (x.is_present,x.visit_number))>1 conflicting,count(*) n
  FROM private.cwl_grind_battle_roster_points x
  JOIN public.cwl_clans c ON c.id=x.clan_id AND c.clash_tag=x.source_clash_tag
  WHERE x.clan_id=p_clan AND x.source_clash_tag=p_tag AND x.player_tag=p_player
  GROUP BY x.observed_at
 ), marked AS (
  SELECT *,CASE WHEN conflicting OR lag(conflicting) OVER w OR
   observed_at-lag(observed_at) OVER w>interval '3 hours' OR
   present IS DISTINCT FROM lag(present) OVER w OR visit IS DISTINCT FROM lag(visit) OVER w
   THEN 1 ELSE 0 END boundary
  FROM pts WINDOW w AS (ORDER BY observed_at)
 ), grouped AS (
  SELECT *,sum(boundary) OVER(ORDER BY observed_at) grp FROM marked
 )
 SELECT min(observed_at),max(observed_at),bool_and(present),min(visit),bool_or(conflicting),sum(n)::bigint
 FROM grouped GROUP BY grp ORDER BY min(observed_at)
$segments$;
REVOKE ALL ON FUNCTION private.cwl_grind_battle_roster_segments(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_battle_roster_segments(uuid,text,text) TO service_role;

-- Exact equivalent of observed_brackets_v1 for the compact representation.
-- An interior query has valid neighboring observations <=3h apart by
-- construction. In gaps, the segment endpoints are the actual nearest points.
-- Preserve the ordering of conflict / missing / gap / transition decisions.
CREATE FUNCTION private.cwl_grind_battle_membership_from_segments(p_segments jsonb,p_at timestamptz)
RETURNS text LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $segments$
 WITH s AS (
  SELECT * FROM jsonb_to_recordset(p_segments) AS x(first_at timestamptz,last_at timestamptz,present boolean,visit integer,conflicting boolean,point_count bigint)
 ), inside AS (
  SELECT * FROM s WHERE p_at BETWEEN first_at AND last_at LIMIT 1
 ), before_point AS (
  SELECT * FROM s WHERE last_at BETWEEN p_at-interval '3 hours' AND p_at ORDER BY last_at DESC LIMIT 1
 ), after_point AS (
  SELECT * FROM s WHERE first_at BETWEEN p_at AND p_at+interval '3 hours' ORDER BY first_at LIMIT 1
 )
 SELECT CASE
  WHEN i.first_at IS NOT NULL THEN CASE WHEN i.conflicting THEN 'conflict' WHEN i.present THEN 'bracketed_present' ELSE 'bracketed_absent' END
  WHEN b.conflicting OR a.conflicting THEN 'conflict'
  WHEN b.last_at IS NULL OR a.first_at IS NULL THEN 'unobserved'
  WHEN a.first_at-b.last_at>interval '3 hours' THEN 'gap'
  WHEN b.visit<>a.visit OR b.present<>a.present THEN 'transition'
  WHEN b.present AND a.present THEN 'bracketed_present' ELSE 'bracketed_absent' END
 FROM (SELECT 1) base LEFT JOIN inside i ON true LEFT JOIN before_point b ON true LEFT JOIN after_point a ON true
$segments$;
REVOKE ALL ON FUNCTION private.cwl_grind_battle_membership_from_segments(jsonb,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_battle_membership_from_segments(jsonb,timestamptz) TO service_role;
