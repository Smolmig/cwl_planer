-- EXPERIMENTAL: Games Champion is an account lifetime counter, not a
-- clan-games ledger. Only bounded same-visit observed increases are candidates.
-- Keep last baseline + positive deltas, not an entire profile per poll.
CREATE TABLE private.cwl_grind_games_baseline (
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 player_tag text NOT NULL CHECK(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 observed_at timestamptz NOT NULL,
 counter_value bigint NOT NULL CHECK(counter_value BETWEEN 0 AND 9007199254740991),
 visit_number integer NOT NULL CHECK(visit_number>=1),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag)
);
CREATE TABLE private.cwl_grind_games_deltas (
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL,
 player_tag text NOT NULL,
 interval_start timestamptz NOT NULL,
 observed_at timestamptz NOT NULL,
 positive_delta bigint NOT NULL CHECK(positive_delta>0),
 visit_number integer NOT NULL CHECK(visit_number>=1),
 CHECK(interval_start<observed_at AND observed_at-interval_start<=interval '3 hours'),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag,observed_at)
);
ALTER TABLE private.cwl_grind_games_baseline ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.cwl_grind_games_deltas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_games_baseline,private.cwl_grind_games_deltas FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE(observed_at,counter_value,visit_number) ON private.cwl_grind_games_baseline TO service_role;
GRANT SELECT,INSERT ON private.cwl_grind_games_deltas TO service_role;

-- Trusted caller verifies the exact player profile and current clan. Scope
-- rechecked under lock; raw browser data is never accepted. Baseline only on
-- first poll, reset, visit change or gap; old deltas survive.
CREATE FUNCTION private.cwl_record_grind_games_counter(p_clan uuid,p_tag text,p_player text,p_at timestamptz,p_value bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $games$
DECLARE previous private.cwl_grind_games_baseline%ROWTYPE; visit int; delta bigint:=0; reason text:='baseline'; had_previous boolean;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 IF p_at IS NULL OR p_at>clock_timestamp() OR p_at<clock_timestamp()-interval '3 hours'
 OR p_value IS NULL OR p_value NOT BETWEEN 0 AND 9007199254740991
 OR coalesce(p_tag,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' OR coalesce(p_player,'') !~ '^#[0289PYLQGRJCUV]{3,15}$'
 THEN RAISE EXCEPTION 'invalid games counter' USING ERRCODE='22023';END IF;
 PERFORM 1 FROM public.cwl_clans WHERE id=p_clan AND clash_tag=p_tag FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','no_scope','delta',0);END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('grind-games|'||p_clan::text||'|'||p_tag||'|'||p_player,0));
 SELECT t.observed_visits INTO visit FROM public.cwl_clan_member_tenure t
 WHERE t.clan_id=p_clan AND t.source_clash_tag=p_tag AND t.player_tag=p_player AND t.is_present
 AND t.last_present_at BETWEEN p_at-interval '3 hours' AND clock_timestamp()
 AND t.state_changed_at<=p_at FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','no_scope','delta',0);END IF;
 PERFORM 1 FROM public.cwl_activity_campaigns a
 WHERE a.clan_id=p_clan AND a.clan_tag=p_tag AND a.official IS NULL
 AND p_at>=a.start_date::timestamp AT TIME ZONE 'Europe/Vienna'
 AND p_at<(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna' ORDER BY a.id FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','no_scope','delta',0);END IF;
 SELECT * INTO previous FROM private.cwl_grind_games_baseline b
 WHERE b.clan_id=p_clan AND b.source_clash_tag=p_tag AND b.player_tag=p_player FOR UPDATE;
 had_previous:=FOUND;
 IF had_previous THEN
  IF p_at<=previous.observed_at THEN
   RETURN jsonb_build_object('status',CASE WHEN p_at=previous.observed_at AND p_value<>previous.counter_value THEN 'conflict' ELSE 'duplicate_or_old' END,'delta',0);
  END IF;
  IF visit<>previous.visit_number THEN reason:='new_visit';
  ELSIF p_at-previous.observed_at>interval '3 hours' THEN reason:='gap';
  ELSIF p_value<previous.counter_value THEN reason:='reset';
  ELSIF NOT EXISTS(SELECT 1 FROM public.cwl_activity_campaigns a
   WHERE a.clan_id=p_clan AND a.clan_tag=p_tag AND a.official IS NULL
   AND previous.observed_at>=a.start_date::timestamp AT TIME ZONE 'Europe/Vienna'
   AND p_at<(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna') THEN reason:='boundary';
  ELSE
   delta:=p_value-previous.counter_value;reason:=CASE WHEN delta=0 THEN 'unchanged' ELSE 'increase' END;
   IF delta>0 THEN
    INSERT INTO private.cwl_grind_games_deltas VALUES(p_clan,p_tag,p_player,previous.observed_at,p_at,delta,visit);
   END IF;
  END IF;
 END IF;
 INSERT INTO private.cwl_grind_games_baseline AS b VALUES(p_clan,p_tag,p_player,p_at,p_value,visit)
 ON CONFLICT(clan_id,source_clash_tag,player_tag) DO UPDATE SET observed_at=excluded.observed_at,counter_value=excluded.counter_value,visit_number=excluded.visit_number;
 RETURN jsonb_build_object('status',reason,'delta',delta);
END
$games$;
REVOKE ALL ON FUNCTION private.cwl_record_grind_games_counter(uuid,text,text,timestamptz,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_record_grind_games_counter(uuid,text,text,timestamptz,bigint) TO service_role;

-- A lower bound under the same observed-membership convention, not a
-- provider-certified clan attribution. No baseline is not a confirmed zero.
CREATE FUNCTION private.cwl_grind_games_progress(p_clan uuid,p_tag text,p_player text,p_start date,p_end date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $games$
 WITH rows AS (
  SELECT d.positive_delta FROM private.cwl_grind_games_deltas d
  JOIN public.cwl_clans c ON c.id=d.clan_id AND c.clash_tag=d.source_clash_tag
  WHERE d.clan_id=p_clan AND d.source_clash_tag=p_tag AND d.player_tag=p_player AND p_end>=p_start
  AND d.interval_start>=p_start::timestamp AT TIME ZONE 'Europe/Vienna'
  AND d.observed_at<(p_end+1)::timestamp AT TIME ZONE 'Europe/Vienna'
 )
 SELECT jsonb_build_object('evidence',CASE WHEN count(*)>0 THEN jsonb_build_object('clanGamesPoints',jsonb_build_object('value',sum(positive_delta),'coverage','lower_bound')) ELSE '{}'::jsonb END,
 'membershipPolicy','observed_profile_same_visit_v1','coverage','unknown')
 FROM rows
$games$;
REVOKE ALL ON FUNCTION private.cwl_grind_games_progress(uuid,text,text,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_grind_games_progress(uuid,text,text,date,date) TO service_role;
