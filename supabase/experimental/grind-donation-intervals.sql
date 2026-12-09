-- EXPERIMENTAL ONLY: #366 exact donation interval start, no backfill.
-- Do not deploy before portable backup and restore support is verified.
-- Existing loyalty semantics, RLS, primary key, role grants and archived rows stay.
ALTER TABLE public.cwl_clan_donation_observations
 ADD COLUMN interval_start timestamptz,
 ADD CONSTRAINT cwl_donation_interval_valid CHECK (
  interval_start IS NULL OR (interval_start<observed_at
    AND observed_at-interval_start<=interval '3 hours'));
COMMENT ON COLUMN public.cwl_clan_donation_observations.interval_start IS
 'Verified preceding counter observation for a positive increment; NULL for legacy or unavailable evidence, never inferred.';
CREATE OR REPLACE FUNCTION public.cwl_capture_clan_loyalty_evidence()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $loyalty$
DECLARE
 v_elapsed bigint;
BEGIN
 IF current_user <> 'service_role' THEN
   RAISE EXCEPTION 'collector only' USING errcode = '42501';
 END IF;

 -- The preceding evidence-RPC has ALREADY validated positive in-season
 -- donation changes between complete <=3h snapshots. Record exactly once
 -- when its verified observation timestamp changes; no season-reset deltas.
 IF NEW.last_donation_increase_at IS DISTINCT FROM OLD.last_donation_increase_at
    AND NEW.last_donation_increase_at IS NOT NULL
    AND NEW.last_donation_increase_by BETWEEN 1 AND 9999999 THEN
   INSERT INTO public.cwl_clan_donation_observations
    (clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
   VALUES (NEW.clan_id,NEW.source_clash_tag,NEW.player_tag,
           NEW.last_donation_increase_at,NEW.last_donation_increase_by,
           CASE WHEN OLD.is_present AND OLD.last_donations_at IS NOT NULL
             AND OLD.last_donations_at < NEW.last_donation_increase_at
             AND NEW.last_donation_increase_at-OLD.last_donations_at <= interval '3 hours'
           THEN OLD.last_donations_at ELSE NULL END)
   ON CONFLICT DO NOTHING;
 END IF;

 IF OLD.is_present AND NOT NEW.is_present THEN
   INSERT INTO public.cwl_clan_absence_observations
    (clan_id,source_clash_tag,player_tag,prior_visit_number,
     leave_observed_at,last_absent_observed_at)
   VALUES (NEW.clan_id,NEW.source_clash_tag,NEW.player_tag,OLD.observed_visits,
           NEW.last_observed_at,NEW.last_observed_at)
   ON CONFLICT DO NOTHING;
 ELSIF NOT OLD.is_present AND NOT NEW.is_present
       AND NEW.last_observed_at > OLD.last_observed_at THEN
   v_elapsed := pg_catalog.floor(
      extract(epoch FROM NEW.last_observed_at-OLD.last_observed_at)
   )::bigint;
   UPDATE public.cwl_clan_absence_observations a SET
     last_absent_observed_at=NEW.last_observed_at,
     observed_absent_snapshots=a.observed_absent_snapshots+1,
     current_streak_seconds=CASE WHEN v_elapsed <= 10800
       THEN a.current_streak_seconds+v_elapsed ELSE 0 END,
     max_streak_seconds=GREATEST(
       a.max_streak_seconds,CASE WHEN v_elapsed <= 10800
        THEN a.current_streak_seconds+v_elapsed ELSE 0 END
     )
   WHERE a.clan_id=NEW.clan_id AND a.source_clash_tag=NEW.source_clash_tag
     AND a.player_tag=NEW.player_tag AND a.prior_visit_number=OLD.observed_visits
     AND a.return_observed_at IS NULL;
 ELSIF NOT OLD.is_present AND NEW.is_present THEN
   UPDATE public.cwl_clan_absence_observations a SET
     return_observed_at=NEW.last_observed_at
   WHERE a.clan_id=NEW.clan_id AND a.source_clash_tag=NEW.source_clash_tag
     AND a.player_tag=NEW.player_tag AND a.prior_visit_number=OLD.observed_visits
     AND a.return_observed_at IS NULL;
 END IF;
 RETURN NEW;
END;
$loyalty$;

-- Standalone shadow query, not yet connected to the official campaign RPC.
-- The old producer guarantees <=3h for historical positive deltas. Only
-- count a legacy delta when its whole possible interval fits the window.
CREATE FUNCTION private.cwl_grind_donation_window(p_clan uuid,p_tag text,p_start date,p_end date)
RETURNS TABLE(player_tag text,amount bigint,ambiguous bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $shadow$
 WITH bounds AS (
  SELECT p_start::timestamp AT TIME ZONE 'Europe/Vienna' lo,
         (p_end+1)::timestamp AT TIME ZONE 'Europe/Vienna' hi
  WHERE p_end>=p_start
 ), candidates AS (
  SELECT d.player_tag,d.positive_delta,d.observed_at,
    coalesce(d.interval_start,d.observed_at-interval '3 hours') lower_start,b.lo,b.hi
  FROM public.cwl_clan_donation_observations d CROSS JOIN bounds b
  WHERE d.clan_id=p_clan AND d.source_clash_tag=p_tag
    AND d.observed_at>b.lo AND d.observed_at<b.hi+interval '3 hours'
 )
 SELECT c.player_tag,
   coalesce(sum(c.positive_delta) FILTER(WHERE c.lower_start>=c.lo AND c.observed_at<c.hi),0)::bigint,
   count(*) FILTER(WHERE c.lower_start<c.hi AND (c.lower_start<c.lo OR c.observed_at>=c.hi))::bigint
 FROM candidates c WHERE c.lower_start<c.hi
 GROUP BY c.player_tag
$shadow$;
REVOKE ALL ON FUNCTION private.cwl_grind_donation_window(uuid,text,date,date) FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA private TO service_role;
GRANT EXECUTE ON FUNCTION private.cwl_grind_donation_window(uuid,text,date,date) TO service_role;
