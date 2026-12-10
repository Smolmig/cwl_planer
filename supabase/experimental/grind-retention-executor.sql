-- Experimental, disabled-by-default batch executor. Never schedule this file.
-- All deletion decisions are recomputed while holding a serialized writer lock.
-- This function intentionally does not touch CW, ranked, roster, receipts, or audit.
CREATE TABLE private.cwl_grind_retention_config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 enabled boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO private.cwl_grind_retention_config(singleton,enabled) VALUES (true,false)
ON CONFLICT(singleton) DO NOTHING;
ALTER TABLE private.cwl_grind_retention_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_retention_config FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE private.cwl_grind_retention_runs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 executed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 cutoff_at timestamptz NOT NULL,
 dry_run boolean NOT NULL,
 donation_deleted integer NOT NULL,
 battle_deleted integer NOT NULL,
 response_deleted integer NOT NULL,
 status text NOT NULL
);
ALTER TABLE private.cwl_grind_retention_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_retention_runs FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.cwl_grind_retention_execute(p_dry_run boolean DEFAULT true,p_limit integer DEFAULT 100,p_at timestamptz DEFAULT statement_timestamp())
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $run$
DECLARE
 v_enabled boolean; cutoff timestamptz;
 donation_count integer:=0; battle_count integer:=0; response_count integer:=0;
BEGIN
 IF p_at IS NULL OR NOT isfinite(p_at) OR p_at>statement_timestamp()
 OR p_limit IS NULL OR p_limit<1 OR p_limit>500 OR p_dry_run IS NULL
 THEN RAISE EXCEPTION 'retention_invalid_input'; END IF;
 -- Lock prevents two executors from selecting the same batch.
 PERFORM pg_advisory_xact_lock(7112445,1202621);
 SELECT enabled INTO v_enabled FROM private.cwl_grind_retention_config WHERE singleton=true FOR UPDATE;
 IF v_enabled IS DISTINCT FROM true AND p_dry_run IS NOT TRUE THEN
  RAISE EXCEPTION 'retention_disabled' USING ERRCODE='42501';
 END IF;
 cutoff:=p_at-interval '72 hours';
 -- Fail fast if collectors or campaign mutations are currently writing.
 -- Hold event and source locks through classification AND deletion.
 IF NOT p_dry_run THEN
  LOCK TABLE public.cwl_activity_campaigns IN SHARE MODE NOWAIT;
  LOCK TABLE private.cwl_grind_donation_samples,private.cwl_grind_battle_poll_observations,private.cwl_grind_battle_response_coverage IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 END IF;
 -- Reject malformed event timestamps rather than risk prematurely deleting evidence.
 IF EXISTS (
  SELECT 1 FROM public.cwl_activity_campaigns a
  WHERE (a.empty_closure IS NOT NULL AND (a.empty_closure->>'closedAt') IS NULL)
    OR (a.official IS NOT NULL AND a.winner_review->>'status'='unawarded' AND (a.winner_review->>'reviewedAt') IS NULL)
 ) THEN RAISE EXCEPTION 'retention_invalid_event_state'; END IF;

 CREATE TEMP TABLE IF NOT EXISTS grind_retention_candidates(
  kind text NOT NULL, clan_id uuid NOT NULL, tag text NOT NULL, player_tag text NOT NULL,
  observed_at timestamptz NOT NULL, stored_at timestamptz NOT NULL,
  PRIMARY KEY(kind,clan_id,tag,player_tag,observed_at)
 ) ON COMMIT DROP;
 TRUNCATE grind_retention_candidates;
 -- Include only rows fully outside all unresolved / recently finalized event windows.
 -- Child metadata is removed ONLY together with its parent battle observation.
 WITH windows AS MATERIALIZED (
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
          AND (a.winner_review->>'handedAt')::timestamptz>=greatest(
           (a.winner_review->>'reviewedAt')::timestamptz,
           (coalesce(a.replacement_draws->-1,a.official)->>'drawnAt')::timestamptz)
          THEN (a.winner_review->>'handedAt')::timestamptz
        ELSE NULL END safe_final_at
  FROM public.cwl_activity_campaigns a
 ), samples AS (
  SELECT 'donation' kind,d.clan_id,d.source_clash_tag tag,d.player_tag,d.read_started observed_at,
   d.recorded_at stored_at, interval '30 minutes' extension
   FROM private.cwl_grind_donation_samples d
  UNION ALL
  SELECT 'battle',b.clan_id,b.source_clash_tag,b.player_tag,b.observed_at,
   greatest(b.observed_at,r.received_at),interval '3 hours' FROM private.cwl_grind_battle_poll_observations b
   LEFT JOIN private.cwl_grind_battle_response_coverage r USING(clan_id,source_clash_tag,player_tag,observed_at)
 ), eligible AS (
  SELECT s.* FROM samples s WHERE s.stored_at<=cutoff
    AND EXISTS (SELECT 1 FROM windows w WHERE w.clan_id=s.clan_id AND w.clan_tag=s.tag
      AND s.observed_at>=w.lo AND s.observed_at<w.hi+s.extension)
    AND NOT EXISTS (SELECT 1 FROM windows w WHERE w.clan_id=s.clan_id AND w.clan_tag=s.tag
      AND s.observed_at>=w.lo AND s.observed_at<w.hi+s.extension
      AND (w.safe_final_at IS NULL OR w.safe_final_at>cutoff OR w.safe_final_at<w.hi))
 )
 INSERT INTO grind_retention_candidates(kind,clan_id,tag,player_tag,observed_at,stored_at)
 SELECT kind,clan_id,tag,player_tag,observed_at,stored_at FROM eligible
 ORDER BY stored_at,kind,clan_id,tag,player_tag,observed_at LIMIT p_limit
 ON CONFLICT DO NOTHING;

 SELECT count(*) FILTER(WHERE kind='donation'),count(*) FILTER(WHERE kind='battle')
 INTO donation_count,battle_count FROM grind_retention_candidates;
 SELECT count(*) INTO response_count
 FROM private.cwl_grind_battle_response_coverage r
 JOIN grind_retention_candidates c
 ON c.kind='battle' AND c.clan_id=r.clan_id AND c.tag=r.source_clash_tag AND c.player_tag=r.player_tag AND c.observed_at=r.observed_at;

 IF NOT p_dry_run THEN
  -- Delete child first to avoid foreign-key restrictions.
  -- Audit actual row counts, not estimated candidate counts.
  DELETE FROM private.cwl_grind_battle_response_coverage r USING grind_retention_candidates c
   WHERE c.kind='battle' AND r.clan_id=c.clan_id AND r.source_clash_tag=c.tag AND r.player_tag=c.player_tag AND r.observed_at=c.observed_at;
  GET DIAGNOSTICS response_count=ROW_COUNT;
  DELETE FROM private.cwl_grind_battle_poll_observations b USING grind_retention_candidates c
   WHERE c.kind='battle' AND b.clan_id=c.clan_id AND b.source_clash_tag=c.tag AND b.player_tag=c.player_tag AND b.observed_at=c.observed_at;
  GET DIAGNOSTICS battle_count=ROW_COUNT;
  DELETE FROM private.cwl_grind_donation_samples d USING grind_retention_candidates c
   WHERE c.kind='donation' AND d.clan_id=c.clan_id AND d.source_clash_tag=c.tag AND d.player_tag=c.player_tag AND d.read_started=c.observed_at;
  GET DIAGNOSTICS donation_count=ROW_COUNT;
 END IF;
 -- Explicit dry runs are auditable; scheduled no-op cleanup must not grow an audit table forever.
 IF p_dry_run OR donation_count+battle_count+response_count>0 THEN
  INSERT INTO private.cwl_grind_retention_runs(cutoff_at,dry_run,donation_deleted,battle_deleted,response_deleted,status)
  VALUES(cutoff,p_dry_run,CASE WHEN p_dry_run THEN 0 ELSE donation_count END,
  CASE WHEN p_dry_run THEN 0 ELSE battle_count END,
  CASE WHEN p_dry_run THEN 0 ELSE response_count END,
  CASE WHEN p_dry_run THEN 'preview' ELSE 'completed' END);
 END IF;
 RETURN jsonb_build_object('status',CASE WHEN p_dry_run THEN 'preview' ELSE 'completed' END,
  'enabled',v_enabled,'limit',p_limit,'candidates',
  jsonb_build_object('donationSamples',donation_count,'battlePolls',battle_count,'rawResponseMetadata',response_count),
  'deleted',CASE WHEN p_dry_run THEN 0 ELSE donation_count+battle_count+response_count END,
  'cutoff',cutoff);
END
$run$;
REVOKE ALL ON FUNCTION private.cwl_grind_retention_execute(boolean,integer,timestamptz)
 FROM PUBLIC,anon,authenticated,service_role;

-- Scheduler entry point: disabled = no mutation and no recurring audit rows.
-- No cron job is created by installing this experimental module.
CREATE FUNCTION private.cwl_grind_retention_tick()
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $tick$
BEGIN
 IF NOT pg_try_advisory_xact_lock(7112445,1202621) THEN
  RETURN jsonb_build_object('status','busy');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM private.cwl_grind_retention_config WHERE singleton AND enabled FOR UPDATE) THEN
  RETURN jsonb_build_object('status','disabled');
 END IF;
 BEGIN
  RETURN private.cwl_grind_retention_execute(false,500);
 EXCEPTION WHEN lock_not_available THEN
  RETURN jsonb_build_object('status','busy');
 END;
END
$tick$;
REVOKE ALL ON FUNCTION private.cwl_grind_retention_tick() FROM PUBLIC,anon,authenticated,service_role;
