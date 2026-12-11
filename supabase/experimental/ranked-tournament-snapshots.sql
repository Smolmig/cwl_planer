-- #403: isolated proposal, NOT a production migration. No event dependency.
-- Only aggregate tournament snapshots; never claim that every row was played
-- during the current clan visit. Never combine with dated Grind battle facts.
CREATE FUNCTION private.cwl_ranked_summary_valid(s jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE e numeric;n numeric;st numeric;tr numeric;d numeric;k text;
BEGIN
 IF jsonb_typeof(s) IS DISTINCT FROM 'object'
 OR NOT (s ?& ARRAY['status','entries','validEntries','starsSum','triples','destructionSum'])
 OR s-ARRAY['status','entries','validEntries','starsSum','triples','destructionSum']<>'{}'::jsonb
 THEN RETURN false;END IF;
 IF s->>'status'='unknown' THEN
  RETURN s->'entries'='null'::jsonb AND s->'validEntries'='null'::jsonb AND s->'starsSum'='null'::jsonb AND s->'triples'='null'::jsonb AND s->'destructionSum'='null'::jsonb;
 END IF;
 IF coalesce(s->>'status','') NOT IN ('observed','partial') THEN RETURN false;END IF;
 FOREACH k IN ARRAY ARRAY['entries','validEntries'] LOOP
  IF jsonb_typeof(s->k) IS DISTINCT FROM 'number' THEN RETURN false;END IF;
 END LOOP;
 e:=(s->>'entries')::numeric;n:=(s->>'validEntries')::numeric;
 IF e<>trunc(e) OR n<>trunc(n) OR n<0 OR e<n OR e>200
 OR ((s->>'status'='observed') IS DISTINCT FROM (n=e)) THEN RETURN false;END IF;
 IF n=0 THEN RETURN s->'starsSum'='null'::jsonb AND s->'triples'='null'::jsonb AND s->'destructionSum'='null'::jsonb;END IF;
 FOREACH k IN ARRAY ARRAY['starsSum','triples','destructionSum'] LOOP
  IF jsonb_typeof(s->k) IS DISTINCT FROM 'number' THEN RETURN false;END IF;
 END LOOP;
 st:=(s->>'starsSum')::numeric;tr:=(s->>'triples')::numeric;d:=(s->>'destructionSum')::numeric;
 RETURN st=trunc(st) AND tr=trunc(tr) AND tr BETWEEN 0 AND n AND st BETWEEN 3*tr AND 2*n+tr AND d BETWEEN 0 AND 100*n;
END $f$;
REVOKE ALL ON FUNCTION private.cwl_ranked_summary_valid(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_ranked_summary_valid(jsonb) TO service_role;
CREATE TABLE private.cwl_ranked_tournament_snapshots(
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 player_tag text NOT NULL CHECK(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 group_tag text NOT NULL CHECK(group_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 season_id text NOT NULL CHECK(season_id ~ '^[0-9]{1,20}(-[0-9]{2}-[0-9]{2})?$'),
 visit_number integer NOT NULL CHECK(visit_number>=1),
 observed_at timestamptz NOT NULL,
 town_hall integer CHECK(town_hall BETWEEN 1 AND 100),
 tier_id bigint CHECK(tier_id BETWEEN 0 AND 9007199254740991),
 attack jsonb NOT NULL CHECK(private.cwl_ranked_summary_valid(attack)),
 defense jsonb NOT NULL CHECK(private.cwl_ranked_summary_valid(defense)),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag,season_id,group_tag,visit_number)
);
COMMENT ON TABLE private.cwl_ranked_tournament_snapshots IS 'Latest observed aggregate per clan/tag/player/season/group/visit; incomplete coverage and modifier context unknown. Not dated attacks or proof of clan-local performance. Never sum snapshots across visits.';
ALTER TABLE private.cwl_ranked_tournament_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_ranked_tournament_snapshots FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE(observed_at,town_hall,tier_id,attack,defense) ON private.cwl_ranked_tournament_snapshots TO service_role;
-- A later collector must verify the player-specific request before invoking.
-- Private function only; no browser endpoint, scheduler or production grants.
CREATE FUNCTION private.cwl_record_ranked_tournament_snapshot(p_clan uuid,p_visit integer,p_snapshot jsonb)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE ct text;pt text;gt text;sid text;at_time timestamptz;th integer;tier bigint;
 a jsonb;d jsonb;v integer;now_at timestamptz:=clock_timestamp();
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501';END IF;
 IF p_clan IS NULL OR p_visit IS NULL OR p_visit<1 OR jsonb_typeof(p_snapshot) IS DISTINCT FROM 'object'
 OR octet_length(p_snapshot::text)>8192 OR p_snapshot->>'status' IS DISTINCT FROM 'observed'
 OR p_snapshot->>'source' IS DISTINCT FROM 'player_leaguegroup_snapshot'
 OR p_snapshot->>'coverage' IS DISTINCT FROM 'unknown' OR p_snapshot->>'modifierContext' IS DISTINCT FROM 'unknown'
 THEN RAISE EXCEPTION 'invalid ranked snapshot' USING ERRCODE='22023';END IF;
 ct:=p_snapshot->>'clanTag';pt:=p_snapshot->>'playerTag';gt:=p_snapshot->>'groupTag';sid:=p_snapshot->>'seasonId';
 IF coalesce(ct,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' OR coalesce(pt,'') !~ '^#[0289PYLQGRJCUV]{3,15}$'
 OR coalesce(gt,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' OR coalesce(sid,'') !~ '^[0-9]{1,20}(-[0-9]{2}-[0-9]{2})?$'
 OR coalesce(p_snapshot->>'observedAt','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
 THEN RAISE EXCEPTION 'invalid ranked identity' USING ERRCODE='22023';END IF;
 at_time:=(p_snapshot->>'observedAt')::timestamptz;
 IF to_char(at_time AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')<>p_snapshot->>'observedAt'
 OR at_time>now_at OR at_time<now_at-interval '15 minutes' THEN RETURN 'stale_observation';END IF;
 IF jsonb_typeof(p_snapshot->'attack') IS DISTINCT FROM 'object' OR jsonb_typeof(p_snapshot->'defense') IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'missing ranked summary' USING ERRCODE='22023';END IF;
 -- Rebuild a whitelist; raw battle data, names and caller-derived averages are not stored.
 SELECT jsonb_object_agg(k,p_snapshot->'attack'->k),jsonb_object_agg(k,p_snapshot->'defense'->k)
 INTO a,d FROM unnest(ARRAY['status','entries','validEntries','starsSum','triples','destructionSum']) k;
 IF NOT private.cwl_ranked_summary_valid(a) OR NOT private.cwl_ranked_summary_valid(d)
 THEN RAISE EXCEPTION 'invalid ranked summary' USING ERRCODE='22023';END IF;
 IF coalesce(p_snapshot->>'townHallLevel','')<>'' THEN
  IF jsonb_typeof(p_snapshot->'townHallLevel') IS DISTINCT FROM 'number' OR p_snapshot->>'townHallLevel' !~ '^[0-9]{1,3}$' THEN RAISE EXCEPTION 'invalid town hall' USING ERRCODE='22023';END IF;
  th:=(p_snapshot->>'townHallLevel')::integer;
 END IF;
 IF coalesce(p_snapshot->>'tierId','')<>'' THEN
  IF jsonb_typeof(p_snapshot->'tierId') IS DISTINCT FROM 'number' OR p_snapshot->>'tierId' !~ '^[0-9]{1,16}$' THEN RAISE EXCEPTION 'invalid tier' USING ERRCODE='22023';END IF;
  tier:=(p_snapshot->>'tierId')::bigint;
 END IF;
 -- Hold source and roster rows across write; reject rejoin races and stale roster.
 PERFORM 1 FROM public.cwl_clans c WHERE c.id=p_clan AND c.clash_tag=ct FOR SHARE;
 IF NOT FOUND THEN RETURN 'scope_unavailable';END IF;
 PERFORM 1 FROM public.cwl_clan_member_tenure t WHERE t.clan_id=p_clan AND t.source_clash_tag=ct AND t.player_tag=pt
  AND t.is_present AND t.observed_visits=p_visit AND t.state_changed_at<=at_time
  AND t.last_present_at>=now_at-interval '3 hours' AND t.last_present_at<=now_at FOR SHARE;
 IF NOT FOUND THEN RETURN 'scope_unavailable';END IF;
 INSERT INTO private.cwl_ranked_tournament_snapshots AS old(clan_id,source_clash_tag,player_tag,group_tag,season_id,visit_number,observed_at,town_hall,tier_id,attack,defense)
 VALUES(p_clan,ct,pt,gt,sid,p_visit,at_time,th,tier,a,d)
 ON CONFLICT(clan_id,source_clash_tag,player_tag,season_id,group_tag,visit_number)
 DO UPDATE SET observed_at=excluded.observed_at,town_hall=excluded.town_hall,tier_id=excluded.tier_id,attack=excluded.attack,defense=excluded.defense
 WHERE excluded.observed_at>old.observed_at;
 GET DIAGNOSTICS v=ROW_COUNT;
 RETURN CASE WHEN v=1 THEN 'stored' ELSE 'unchanged' END;
END $f$;
REVOKE ALL ON FUNCTION private.cwl_record_ranked_tournament_snapshot(uuid,integer,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.cwl_record_ranked_tournament_snapshot(uuid,integer,jsonb) TO service_role;
