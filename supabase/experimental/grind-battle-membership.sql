-- EXPERIMENTAL ONLY: observed membership points, not continuous clan proof.
-- No retroactive history, no extra API requests, no qualification mutation.
CREATE TABLE private.cwl_grind_battle_roster_points (
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 player_tag text NOT NULL CHECK(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 observed_at timestamptz NOT NULL,
 is_present boolean NOT NULL,
 visit_number integer NOT NULL CHECK(visit_number>=1),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag,observed_at,is_present,visit_number)
);
ALTER TABLE private.cwl_grind_battle_roster_points ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_battle_roster_points FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON private.cwl_grind_battle_roster_points TO service_role;

-- Capture actual observations from the existing trusted full-roster write,
-- in its transaction. Restore/admin writes do not manufacture points.
-- Only when explicitly enabled and a relevant campaign is open.
CREATE FUNCTION private.cwl_capture_grind_battle_roster_point()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $point$
BEGIN
 IF current_user<>'service_role' THEN RETURN NEW;END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.last_observed_at<=OLD.last_observed_at THEN RETURN NEW;END IF;
 END IF;
 IF NEW.last_observed_at>clock_timestamp() OR NOT EXISTS(
  SELECT 1 FROM private.cwl_grind_battle_control WHERE singleton AND enabled
 ) THEN RETURN NEW;END IF;
 IF NOT EXISTS(
  SELECT 1 FROM public.cwl_activity_campaigns a JOIN public.cwl_clans c
  ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
  WHERE a.clan_id=NEW.clan_id AND a.clan_tag=NEW.source_clash_tag AND a.official IS NULL
  AND NEW.last_observed_at>=a.start_date::timestamp AT TIME ZONE 'Europe/Vienna'
  -- Allow one closing observation, but never extend the scoring window.
  AND NEW.last_observed_at<(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna'+interval '3 hours'
  AND EXISTS(SELECT 1 FROM jsonb_array_elements(a.rules) r WHERE r->>'metric' IN
    ('rankedAttacks','rankedStars','rankedTriples','homeAttacks','homeStars','homeTriples','legendAttacks','legendStars'))
 ) THEN RETURN NEW;END IF;
 INSERT INTO private.cwl_grind_battle_roster_points(clan_id,source_clash_tag,player_tag,observed_at,is_present,visit_number)
 VALUES(NEW.clan_id,NEW.source_clash_tag,NEW.player_tag,NEW.last_observed_at,NEW.is_present,NEW.observed_visits)
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END
$point$;
REVOKE ALL ON FUNCTION private.cwl_capture_grind_battle_roster_point() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_capture_grind_battle_roster_point() TO service_role;
CREATE TRIGGER cwl_grind_battle_roster_point_after_write
 AFTER INSERT OR UPDATE ON public.cwl_clan_member_tenure
 FOR EACH ROW EXECUTE FUNCTION private.cwl_capture_grind_battle_roster_point();

-- Nearest actual points on either side, same tenant and linked Clash tag.
-- Even two present observations in one visit cannot rule out a hidden
-- leave/rejoin. The explicit bracket status must never be sold as certainty.
CREATE FUNCTION private.cwl_grind_battle_membership_at(p_clan uuid,p_tag text,p_player text,p_at timestamptz)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $point$
 WITH pts AS (
  SELECT x.observed_at,bool_and(x.is_present) present,min(x.visit_number) visit,
  count(DISTINCT (x.is_present,x.visit_number))>1 conflicting
  FROM private.cwl_grind_battle_roster_points x
  JOIN public.cwl_clans c ON c.id=x.clan_id AND c.clash_tag=x.source_clash_tag
  WHERE x.clan_id=p_clan AND x.source_clash_tag=p_tag AND x.player_tag=p_player
   AND x.observed_at BETWEEN p_at-interval '3 hours' AND p_at+interval '3 hours'
  GROUP BY x.observed_at
 ), before_point AS (
  SELECT * FROM pts WHERE observed_at<=p_at ORDER BY observed_at DESC LIMIT 1
 ), after_point AS (
  SELECT * FROM pts WHERE observed_at>=p_at ORDER BY observed_at LIMIT 1
 )
 SELECT CASE
  WHEN b.conflicting OR a.conflicting THEN 'conflict'
  WHEN b.observed_at IS NULL OR a.observed_at IS NULL THEN 'unobserved'
  WHEN a.observed_at-b.observed_at>interval '3 hours' THEN 'gap'
  WHEN b.visit<>a.visit OR b.present<>a.present THEN 'transition'
  WHEN b.present AND a.present THEN 'bracketed_present'
  ELSE 'bracketed_absent' END
 FROM (SELECT 1) base LEFT JOIN before_point b ON true LEFT JOIN after_point a ON true
$point$;
REVOKE ALL ON FUNCTION private.cwl_grind_battle_membership_at(uuid,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_battle_membership_at(uuid,text,text,timestamptz) TO service_role;

-- Shadow diagnostic only: no campaign qualification, no confirmed credits.
CREATE FUNCTION private.cwl_grind_battle_membership_review(p_clan uuid,p_tag text,p_player text,p_lo timestamptz,p_hi timestamptz)
RETURNS TABLE(battle_at timestamptz,mode text,stars smallint,scope_status text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $point$
 SELECT r.battle_at,r.mode,r.stars,CASE WHEN r.conflicting THEN 'battle_conflict'
 ELSE private.cwl_grind_battle_membership_at(p_clan,p_tag,p_player,r.battle_at) END
 FROM private.cwl_grind_battle_reconciled(p_clan,p_tag,p_player,p_lo,p_hi) r
$point$;
REVOKE ALL ON FUNCTION private.cwl_grind_battle_membership_review(uuid,text,text,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_battle_membership_review(uuid,text,text,timestamptz,timestamptz) TO service_role;
