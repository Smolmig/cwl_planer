-- #366 isolated persistence candidate. Install only AFTER backup/restore review.
-- Two durable business datasets plus an operator-only release gate.
BEGIN;
CREATE TABLE public.cwl_grind_donation_checkpoints(
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 player_tag text NOT NULL CHECK(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 observed_from timestamptz NOT NULL, observed_to timestamptz NOT NULL,
 present boolean NOT NULL, counter integer CHECK(counter BETWEEN 0 AND 9999999),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag),
 CHECK(observed_from<=observed_to AND isfinite(observed_from) AND isfinite(observed_to)),
 CHECK(present OR counter IS NULL)
);
CREATE INDEX cwl_grind_checkpoint_watermark ON public.cwl_grind_donation_checkpoints(clan_id,source_clash_tag,observed_to DESC);
CREATE TABLE public.cwl_grind_donation_events(
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 player_tag text NOT NULL CHECK(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 interval_from timestamptz NOT NULL, interval_to timestamptz NOT NULL,
 amount bigint NOT NULL CHECK(amount BETWEEN 0 AND 9999999),
 reason text NOT NULL CHECK(reason IN ('baseline','absent','missing_counter','return_unverified','baseline_after_missing','observation_gap','unverified_reset_or_correction','increase','verified_rejoin','verified_season')),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag,interval_to),
 CHECK(interval_from<=interval_to AND isfinite(interval_from) AND isfinite(interval_to)),
 CHECK(amount=0 OR reason IN ('increase','verified_rejoin','verified_season'))
);
CREATE INDEX cwl_grind_event_window ON public.cwl_grind_donation_events(clan_id,source_clash_tag,interval_to,player_tag);
ALTER TABLE public.cwl_grind_donation_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cwl_grind_donation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cwl_grind_donation_checkpoints,public.cwl_grind_donation_events FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE private.cwl_grind_donation_release(
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 rejoin_reset_verified boolean NOT NULL DEFAULT false
);
INSERT INTO private.cwl_grind_donation_release VALUES(true,false,false);
ALTER TABLE private.cwl_grind_donation_release ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_donation_release FROM PUBLIC,anon,authenticated,service_role;
-- The service RPC accepts only a complete, verified roster and actual request
-- bounds; no arbitrary reset claim from a caller. Rejoin reset credit requires
-- a separate operator-confirmed API semantics flag (default OFF).
CREATE FUNCTION private.cwl_capture_grind_donations(
 p_clan uuid,p_tag text,p_from timestamptz,p_to timestamptz,p_members jsonb
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_rejoin boolean; v_watermark timestamptz; v_row record; v_transition record;
 v_reset text; v_reset_from timestamptz;
BEGIN
 SELECT rejoin_reset_verified INTO v_rejoin FROM private.cwl_grind_donation_release WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN 'disabled'; END IF;
 IF p_clan IS NULL OR coalesce(p_tag,'') !~ '^#[0289PYLQGRJCUV]{3,15}$'
 OR p_from IS NULL OR p_to IS NULL OR NOT pg_catalog.isfinite(p_from) OR NOT pg_catalog.isfinite(p_to)
 OR p_from>p_to OR p_to-p_from>interval '1 minute' OR p_to>pg_catalog.clock_timestamp()+interval '5 seconds'
 OR pg_catalog.jsonb_typeof(p_members) IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'Invalid grind roster observation' USING ERRCODE='22023'; END IF;
 IF pg_catalog.jsonb_array_length(p_members) NOT BETWEEN 1 AND 50 THEN
 RAISE EXCEPTION 'Invalid grind roster size' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM pg_catalog.jsonb_array_elements(p_members) m
 WHERE pg_catalog.jsonb_typeof(m) IS DISTINCT FROM 'object'
 OR coalesce(m->>'tag','') !~ '^#[0289PYLQGRJCUV]{3,15}$'
 OR coalesce(pg_catalog.jsonb_typeof(m->'donations'),'null') NOT IN ('number','null')
 OR (m->>'donations' IS NOT NULL AND m->>'donations' !~ '^[0-9]{1,7}$'))
 OR (SELECT count(DISTINCT m->>'tag') FROM pg_catalog.jsonb_array_elements(p_members) m)<>pg_catalog.jsonb_array_length(p_members)
 THEN RAISE EXCEPTION 'Invalid grind roster members' USING ERRCODE='22023'; END IF;
 -- Same advisory lock as current roster collector, and lock clan link.
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_clan::text,0)) THEN RETURN 'busy'; END IF;
 PERFORM 1 FROM public.cwl_clans WHERE id=p_clan AND clash_tag=p_tag FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Grind clan link changed' USING ERRCODE='42501'; END IF;
 SELECT max(observed_to) INTO v_watermark FROM public.cwl_grind_donation_checkpoints WHERE clan_id=p_clan AND source_clash_tag=p_tag;
 IF v_watermark IS NOT NULL AND (p_from<v_watermark OR p_to<=v_watermark) THEN RETURN 'stale'; END IF;
 -- Only currently observed players and previously present players need to be
 -- processed; absent checkpoints remain for future return evidence.
 FOR v_row IN
 WITH incoming AS (
 SELECT m->>'tag' AS player_tag,(m->>'donations')::integer AS counter FROM pg_catalog.jsonb_array_elements(p_members) m
 ), previous AS (
 SELECT * FROM public.cwl_grind_donation_checkpoints WHERE clan_id=p_clan AND source_clash_tag=p_tag
 )
 SELECT coalesce(i.player_tag,p.player_tag) AS player_tag,p.observed_from,p.observed_to,
 p.present AS previous_present,p.counter AS previous_counter,
 i.player_tag IS NOT NULL AS current_present,i.counter AS current_counter
 FROM incoming i FULL JOIN previous p USING(player_tag)
 WHERE i.player_tag IS NOT NULL OR p.present
 LOOP
  v_reset:=NULL;v_reset_from:=NULL;
  IF v_rejoin AND v_row.previous_present IS FALSE AND v_row.current_present AND v_row.current_counter IS NOT NULL THEN
   v_reset:='verified_rejoin';v_reset_from:=v_row.observed_from;
  END IF;
  SELECT * INTO v_transition FROM private.cwl_grind_counter_transition(
    v_row.observed_from,v_row.observed_to,v_row.previous_present,v_row.previous_counter,
    p_from,p_to,v_row.current_present,v_row.current_counter,v_reset,v_reset_from);
  IF v_transition.reason='stale_or_overlapping' THEN RAISE EXCEPTION 'Unexpected stale player checkpoint' USING ERRCODE='40001'; END IF;
  -- Normal unchanged polls advance only the checkpoint. Repeated missing
  -- counters do not add a row each poll; first/changed/gap evidence is retained.
  IF v_transition.reason<>'unchanged' AND NOT
    (v_transition.reason='missing_counter' AND v_row.previous_present IS TRUE AND v_row.previous_counter IS NULL)
  THEN
   INSERT INTO public.cwl_grind_donation_events(clan_id,source_clash_tag,player_tag,interval_from,interval_to,amount,reason)
   VALUES(p_clan,p_tag,v_row.player_tag,v_transition.interval_from,v_transition.interval_to,v_transition.amount,v_transition.reason);
  END IF;
  INSERT INTO public.cwl_grind_donation_checkpoints(clan_id,source_clash_tag,player_tag,observed_from,observed_to,present,counter)
  VALUES(p_clan,p_tag,v_row.player_tag,p_from,p_to,v_row.current_present,v_row.current_counter)
  ON CONFLICT(clan_id,source_clash_tag,player_tag) DO UPDATE SET
   observed_from=excluded.observed_from,observed_to=excluded.observed_to,present=excluded.present,counter=excluded.counter;
 END LOOP;
 RETURN 'captured';
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_capture_grind_donations(uuid,text,timestamptz,timestamptz,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_capture_grind_donations(uuid,text,timestamptz,timestamptz,jsonb) TO service_role;
-- SQL-standard body binds the private function at creation time: service_role
-- does not receive private schema USAGE, and has no direct table access.
CREATE FUNCTION public.cwl_capture_grind_donations(p_clan uuid,p_tag text,p_from timestamptz,p_to timestamptz,p_members jsonb)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=''
BEGIN ATOMIC
 SELECT private.cwl_capture_grind_donations(p_clan,p_tag,p_from,p_to,p_members);
END;
REVOKE ALL ON FUNCTION public.cwl_capture_grind_donations(uuid,text,timestamptz,timestamptz,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_capture_grind_donations(uuid,text,timestamptz,timestamptz,jsonb) TO service_role;
-- Internal reader for a future versioned campaign reader. Deliberately
-- does not combine legacy observation deltas with the new event journal.
CREATE FUNCTION private.cwl_grind_donation_totals(p_clan uuid,p_tag text,p_start date,p_end date)
RETURNS TABLE(player_tag text,amount bigint) LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT e.player_tag,sum(private.cwl_grind_counter_window_amount(e.amount,e.interval_from,e.interval_to,p_start,p_end))::bigint
 FROM public.cwl_grind_donation_events e
 WHERE e.clan_id=p_clan AND e.source_clash_tag=p_tag
 AND e.interval_to>=p_start::timestamp AT TIME ZONE 'Europe/Vienna'
 AND e.interval_to<(p_end+1)::timestamp AT TIME ZONE 'Europe/Vienna'
 GROUP BY e.player_tag
$fn$;
REVOKE ALL ON FUNCTION private.cwl_grind_donation_totals(uuid,text,date,date) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
