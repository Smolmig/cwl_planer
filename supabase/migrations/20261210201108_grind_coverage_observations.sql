-- Installed 2026-12-10; portable schema statements. Production drift and ACL guards were executed around this migration.
BEGIN;
-- Experimental: capture evidence quality, not new scoring rules.
-- Existing collector requests and writer semantics remain unchanged.
-- No retroactive sample creation. Scope is only exact-time, open events.
CREATE TABLE private.cwl_grind_donation_samples (
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 player_tag text NOT NULL CHECK(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 read_started timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL CHECK(recorded_at>=read_started),
 counter integer CHECK(counter BETWEEN 0 AND 9999999),
 visit_number integer NOT NULL CHECK(visit_number>=1),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag,read_started)
);
ALTER TABLE private.cwl_grind_donation_samples ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_donation_samples FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON private.cwl_grind_donation_samples TO service_role;
CREATE TABLE private.cwl_grind_battle_poll_observations (
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 player_tag text NOT NULL CHECK(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 observed_at timestamptz NOT NULL,
 quality text NOT NULL CHECK(quality IN ('clean','partial')),
 normalized_count integer NOT NULL CHECK(normalized_count BETWEEN 0 AND 200),
 accepted_count integer NOT NULL CHECK(accepted_count BETWEEN 0 AND normalized_count),
 oldest_normalized_at timestamptz,
 newest_normalized_at timestamptz,
 CHECK((normalized_count=0 AND oldest_normalized_at IS NULL AND newest_normalized_at IS NULL)
 OR (normalized_count>0 AND oldest_normalized_at IS NOT NULL AND newest_normalized_at IS NOT NULL AND oldest_normalized_at<=newest_normalized_at AND newest_normalized_at<=observed_at)),
 PRIMARY KEY(clan_id,source_clash_tag,player_tag,observed_at)
);
ALTER TABLE private.cwl_grind_battle_poll_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_battle_poll_observations FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON private.cwl_grind_battle_poll_observations TO service_role;

-- Scope checks use a separate helper shared by both writers. No caller-supplied actor.
CREATE FUNCTION private.cwl_grind_coverage_scope(p_clan uuid,p_tag text,p_at timestamptz,p_source text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $scope$
 SELECT EXISTS(
  SELECT 1 FROM public.cwl_activity_campaigns a JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
  WHERE a.clan_id=p_clan AND a.clan_tag=p_tag AND a.official IS NULL AND a.empty_closure IS NULL
  AND a.start_at IS NOT NULL AND p_at>=a.start_at-interval '30 minutes'
  AND p_at<a.end_at+CASE WHEN p_source='donations' THEN interval '30 minutes' ELSE interval '3 hours' END
  AND EXISTS(SELECT 1 FROM jsonb_array_elements(a.rules) r WHERE
   (p_source='donations' AND r->>'metric'='donations') OR
   (p_source='battle' AND r->>'metric' IN ('homeAttacks','homeStars','homeTriples','rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars')))
 )
$scope$;
REVOKE ALL ON FUNCTION private.cwl_grind_coverage_scope(uuid,text,timestamptz,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_grind_coverage_scope(uuid,text,timestamptz,text) TO service_role;

-- The existing timestamped writer already rejects stale reads and serializes
-- normal/fast calls. Append samples only after it accepts a full roster.
DO $patch$
DECLARE f regprocedure:='public.cwl_observe_clan_roster_evidence_at(uuid,text,jsonb,timestamptz,boolean)'::regprocedure;
 d text:=pg_get_functiondef(f);
 a text:='DECLARE latest timestamptz;';
 b text:='DECLARE latest timestamptz; accepted_count integer; sample_recorded timestamptz;';
 c text:=' RETURN public.cwl_observe_clan_roster_evidence(p_clan,p_clash_tag,p_members);';
 e text:=$body$
 accepted_count:=public.cwl_observe_clan_roster_evidence(p_clan,p_clash_tag,p_members);
 sample_recorded:=clock_timestamp();
 IF accepted_count=jsonb_array_length(p_members) AND private.cwl_grind_coverage_scope(p_clan,p_clash_tag,p_read_started,'donations') THEN
  INSERT INTO private.cwl_grind_donation_samples(clan_id,source_clash_tag,player_tag,read_started,recorded_at,counter,visit_number)
  SELECT p_clan,p_clash_tag,t.player_tag,p_read_started,greatest(sample_recorded,p_read_started),m.donations,t.observed_visits
  FROM jsonb_to_recordset(p_members) m(tag text,donations integer)
  JOIN public.cwl_clan_member_tenure t ON t.clan_id=p_clan AND t.source_clash_tag=p_clash_tag AND t.player_tag=m.tag AND t.is_present
  ON CONFLICT DO NOTHING;
 END IF;
 RETURN accepted_count;$body$;
BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 OR (length(d)-length(replace(d,c,'')))/length(c)<>1 THEN RAISE EXCEPTION 'coverage roster anchor changed';END IF;
 EXECUTE replace(replace(d,a,b),c,e);
END $patch$;

-- Store one compact record of each accepted poll, including empty and partial
-- responses. Normalized rows are NOT the full provider log, and neither a
-- clean response nor the oldest normalized row proves a complete history.
DO $patch$
DECLARE f regprocedure:='private.cwl_record_grind_battle_campaign_evidence(uuid,text,text,jsonb,text)'::regprocedure;
 d text:=pg_get_functiondef(f);
 a text:=$a$   WHERE excluded.last_poll_at>=old.last_poll_at;
 END IF;$a$;
 b text:=$b$   WHERE excluded.last_poll_at>=old.last_poll_at;
  IF private.cwl_grind_coverage_scope(p_clan,p_tag,at_time,'battle') THEN
   INSERT INTO private.cwl_grind_battle_poll_observations(clan_id,source_clash_tag,player_tag,observed_at,quality,normalized_count,accepted_count,oldest_normalized_at,newest_normalized_at)
   SELECT p_clan,p_tag,p_player,at_time,p_poll_quality,jsonb_array_length(p_rows),jsonb_array_length(accepted),
    min((x->>'timestamp')::timestamptz),max((x->>'timestamp')::timestamptz)
   FROM jsonb_array_elements(p_rows) x ON CONFLICT DO NOTHING;
  END IF;
 END IF;$b$;
BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'coverage battle anchor changed';END IF;
 EXECUTE replace(d,a,b);
END $patch$;

COMMIT;
