-- Event-bound, single-account cross-clan evidence. Never read a second app tenant.
-- The authorized extra source is the public Clash API, not another cwl_clans row.
CREATE TABLE private.cwl_grind_player_exceptions (
 campaign_id uuid PRIMARY KEY REFERENCES public.cwl_activity_campaigns(id) ON DELETE CASCADE,
 player_tag text NOT NULL CHECK(player_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 extra_clan_tag text NOT NULL CHECK(extra_clan_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 authorized_from timestamptz NOT NULL,
 enabled boolean NOT NULL DEFAULT true
);
CREATE TABLE private.cwl_grind_exception_facts (
 campaign_id uuid NOT NULL REFERENCES private.cwl_grind_player_exceptions(campaign_id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('profile','battle','war','raid')),
 identity text NOT NULL CHECK(length(identity) BETWEEN 1 AND 120),
 variant text NOT NULL,
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND octet_length(data::text)<=2048),
 first_seen timestamptz NOT NULL,
 last_seen timestamptz NOT NULL,
 PRIMARY KEY(campaign_id,kind,identity,variant)
);
ALTER TABLE private.cwl_grind_player_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.cwl_grind_exception_facts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_player_exceptions,private.cwl_grind_exception_facts FROM PUBLIC,anon,authenticated;
GRANT SELECT ON private.cwl_grind_player_exceptions TO service_role;
GRANT SELECT,INSERT,UPDATE ON private.cwl_grind_exception_facts TO service_role;

-- Precisely this event and player; an installation without this event is a no-op.
-- Authorized historical interval starts at the first independently observed
-- UF2 arrival (11 Dec 16:35:03 Vienna); no fabricated donations or profile samples.
INSERT INTO private.cwl_grind_player_exceptions(campaign_id,player_tag,extra_clan_tag,authorized_from)
SELECT a.id,'#Q8Q2JJJ00','#2JGC2J8VG','2026-12-11 15:35:03+00'::timestamptz
FROM public.cwl_activity_campaigns a JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
WHERE a.clan_tag='#99JP2RL2' AND a.title='Grind-Verlosung'
 AND a.start_at='2026-12-11 11:00:00+00'::timestamptz
 AND a.end_at='2026-12-28 19:00:00+00'::timestamptz AND a.official IS NULL AND a.empty_closure IS NULL
 AND (SELECT count(*) FROM public.cwl_activity_campaigns x WHERE x.clan_tag=a.clan_tag AND x.start_at=a.start_at AND x.end_at=a.end_at AND x.title=a.title)=1;

CREATE FUNCTION public.cwl_grind_exception_scopes()
RETURNS TABLE(campaign_id uuid,player_tag text,extra_clan_tag text,start_at timestamptz,end_at timestamptz)
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT e.campaign_id,e.player_tag,e.extra_clan_tag,a.start_at,a.end_at
 FROM private.cwl_grind_player_exceptions e JOIN public.cwl_activity_campaigns a ON a.id=e.campaign_id
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE current_user='service_role' AND e.enabled AND a.official IS NULL AND a.empty_closure IS NULL
 AND now()>=a.start_at AND now()<a.end_at+interval '30 minutes'
$$;
REVOKE ALL ON FUNCTION public.cwl_grind_exception_scopes() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cwl_grind_exception_scopes() TO service_role;

-- Only the service collector can supply independently verified, single-player
-- evidence. The event, source and player are server-side scoped.
CREATE FUNCTION public.cwl_grind_exception_record(p_campaign uuid,p_player text,p_source text,p_at timestamptz,p_facts jsonb)
RETURNS integer LANGUAGE plpgsql SET search_path='' AS $$
DECLARE s record; f jsonb; d jsonb; k text; ident text; t timestamptz; t_end timestamptz; n int:=0;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'collector only' USING ERRCODE='42501'; END IF;
 IF p_at IS NULL OR p_at>clock_timestamp()+interval '5 seconds' OR p_at<clock_timestamp()-interval '2 minutes'
 OR jsonb_typeof(p_facts) IS DISTINCT FROM 'array' OR jsonb_array_length(p_facts)>220 OR octet_length(p_facts::text)>262144
 THEN RAISE EXCEPTION 'invalid exception batch';END IF;
 SELECT * INTO s FROM public.cwl_grind_exception_scopes() x
 WHERE x.campaign_id=p_campaign AND x.player_tag=p_player AND x.extra_clan_tag=p_source;
 IF NOT FOUND THEN RETURN 0; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('grind-exception|'||p_campaign::text,0));
 FOR f IN SELECT value FROM jsonb_array_elements(p_facts) LOOP
  k:=f->>'kind'; ident:=f->>'identity'; d:=f->'data';
  IF k IS NULL OR ident IS NULL OR length(ident) NOT BETWEEN 1 AND 120 OR jsonb_typeof(d) IS DISTINCT FROM 'object'
   OR octet_length(d::text)>2048 THEN RAISE EXCEPTION 'invalid exception fact'; END IF;
  IF k='profile' THEN
   IF jsonb_typeof(d->'present') IS DISTINCT FROM 'boolean' OR d-ARRAY['present','donations','games']<>'{}'::jsonb
    OR (d->>'donations' IS NOT NULL AND (d->>'donations' !~ '^[0-9]{1,15}$'))
    OR (d->>'games' IS NOT NULL AND (d->>'games' !~ '^[0-9]{1,15}$'))
    OR (d->>'present'='false' AND (d->>'donations' IS NOT NULL OR d->>'games' IS NOT NULL))
    THEN RAISE EXCEPTION 'invalid profile fact'; END IF;
   ident:=p_at::text;
  ELSIF k='battle' THEN
   t:=ident::timestamptz;
   IF t<s.start_at OR t>=s.end_at OR t>p_at THEN CONTINUE; END IF;
   IF d-ARRAY['mode','stars','destruction','opponentTag']<>'{}'::jsonb
    OR coalesce(d->>'mode','') NOT IN ('HOME_VILLAGE','RANKED','LEGEND')
    OR coalesce(d->>'stars','') !~ '^[0-3]$' OR jsonb_typeof(d->'destruction') IS DISTINCT FROM 'number'
    OR (d->>'destruction')::numeric NOT BETWEEN 0 AND 100
    OR (d->>'opponentTag' IS NOT NULL AND d->>'opponentTag' !~ '^#[0289PYLQGRJCUV]{3,15}$')
   THEN RAISE EXCEPTION 'invalid battle fact'; END IF;
   ident:=t::text;
  ELSIF k='war' THEN
   t:=(d->>'start')::timestamptz;t_end:=(d->>'end')::timestamptz;
   IF t<s.start_at OR t>=s.end_at THEN CONTINUE;END IF;
   IF t IS NULL OR t_end IS NULL OR t>=t_end OR t>p_at OR jsonb_typeof(d->'finalized') IS DISTINCT FROM 'boolean'
    OR (d->>'finalized'='true' AND t_end>p_at) OR jsonb_typeof(d->'attacks') IS DISTINCT FROM 'array'
    OR jsonb_array_length(d->'attacks')>2 OR EXISTS(SELECT 1 FROM jsonb_array_elements(d->'attacks') a WHERE a#>>'{}' !~ '^[0-3]$')
    OR d-ARRAY['start','end','finalized','attacks']<>'{}'::jsonb
   THEN RAISE EXCEPTION 'invalid war fact'; END IF;
  ELSIF k='raid' THEN
   t:=ident::timestamptz;t_end:=(d->>'end')::timestamptz;
   IF t_end<=s.start_at OR t>=s.end_at OR t_end>=s.end_at THEN CONTINUE;END IF;
   IF t_end IS NULL OR t>=t_end OR t>p_at OR jsonb_typeof(d->'finalized') IS DISTINCT FROM 'boolean'
    OR (d->>'finalized'='true' AND t_end>p_at)
    OR coalesce(d->>'attacks','') !~ '^[0-9]{1,3}$' OR coalesce(d->>'limit','') !~ '^[0-9]{1,3}$'
    OR (d->>'limit')::int NOT BETWEEN 1 AND 100 OR (d->>'attacks')::int>(d->>'limit')::int
    OR coalesce(d->>'capitalGold','0') !~ '^[0-9]{1,15}$'
    OR d-ARRAY['end','finalized','attacks','limit','capitalGold']<>'{}'::jsonb
   THEN RAISE EXCEPTION 'invalid raid fact'; END IF;
   ident:=t::text;
  ELSE RAISE EXCEPTION 'invalid exception kind';END IF;
  INSERT INTO private.cwl_grind_exception_facts AS old(campaign_id,kind,identity,variant,data,first_seen,last_seen)
  VALUES(p_campaign,k,ident,encode(sha256(convert_to(d::text,'UTF8')),'hex'),d,p_at,p_at)
  ON CONFLICT(campaign_id,kind,identity,variant) DO UPDATE SET last_seen=greatest(old.last_seen,excluded.last_seen);
  n:=n+1;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.cwl_grind_exception_record(uuid,text,text,timestamptz,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cwl_grind_exception_record(uuid,text,text,timestamptz,jsonb) TO service_role;

-- First historical interval is an explicit organizer-authorized backfill,
-- conditional on the first direct API poll confirming presence in UF2.
-- Subsequent periods require observed brackets, not inferred visits.
CREATE FUNCTION private.cwl_grind_exception_present_at(p_campaign uuid,p_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 WITH e AS (SELECT * FROM private.cwl_grind_player_exceptions WHERE campaign_id=p_campaign AND enabled),
 p AS (SELECT first_seen AS at,bool_and(data->>'present'='true') present
 FROM private.cwl_grind_exception_facts WHERE campaign_id=p_campaign AND kind='profile' GROUP BY first_seen),
 first_p AS (SELECT * FROM p ORDER BY at LIMIT 1),
 b AS (SELECT * FROM p WHERE at<=p_at ORDER BY at DESC LIMIT 1),
 a AS (SELECT * FROM p WHERE at>=p_at ORDER BY at LIMIT 1)
 SELECT coalesce((SELECT p_at>=e.authorized_from AND
  (EXISTS(SELECT 1 FROM b,a WHERE b.present AND a.present AND a.at-b.at<=interval '3 hours')
   OR EXISTS(SELECT 1 FROM first_p f WHERE f.present AND p_at<f.at)) FROM e),false)
$$;

CREATE FUNCTION private.cwl_grind_exception_metrics(p_campaign uuid,p_hi timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH scope AS (
 SELECT a.id,a.clan_id,a.clan_tag,a.start_at lo,least(p_hi,a.end_at) hi,a.raid_by_end,e.player_tag
 FROM private.cwl_grind_player_exceptions e JOIN public.cwl_activity_campaigns a ON a.id=e.campaign_id
 WHERE e.campaign_id=p_campaign AND e.enabled AND a.start_at IS NOT NULL AND a.end_at IS NOT NULL
 ), samples AS (
 SELECT f.first_seen at, f.data->>'present'='true' present,(f.data->>'donations')::bigint donations,(f.data->>'games')::bigint games
 FROM private.cwl_grind_exception_facts f,scope s WHERE f.campaign_id=s.id AND f.kind='profile'
 ), seq AS (
 SELECT *,lag(at) OVER w prev_at,lag(present) OVER w prev_present,lag(donations) OVER w prev_donations,lag(games) OVER w prev_games
 FROM samples WINDOW w AS(ORDER BY at)
 ), counters AS (
 SELECT coalesce(sum(greatest(donations-prev_donations,0)) FILTER(WHERE donations IS NOT NULL AND prev_donations IS NOT NULL),0)::bigint donations,
 coalesce(sum(greatest(games-prev_games,0)) FILTER(WHERE games IS NOT NULL AND prev_games IS NOT NULL),0)::bigint games
 FROM seq,scope s WHERE present AND prev_present AND prev_at>=s.lo AND at<s.hi AND at-prev_at<=interval '3 hours'
 ), main_battles AS (
 SELECT r.battle_at,r.scope_status FROM scope s CROSS JOIN LATERAL
 private.cwl_grind_battle_membership_review(s.clan_id,s.clan_tag,s.player_tag,s.lo,s.hi) r
 ), battles AS (
 SELECT f.identity::timestamptz at,min(f.data->>'mode') mode,min((f.data->>'stars')::int) stars
 FROM private.cwl_grind_exception_facts f,scope s
 WHERE f.campaign_id=s.id AND f.kind='battle' AND f.identity::timestamptz>=s.lo AND f.identity::timestamptz<s.hi
 AND private.cwl_grind_exception_present_at(s.id,f.identity::timestamptz)
 AND NOT EXISTS(SELECT 1 FROM main_battles m WHERE m.battle_at=f.identity::timestamptz AND m.scope_status IN ('bracketed_present','conflict','battle_conflict'))
 GROUP BY f.identity HAVING count(DISTINCT (f.data->>'mode',f.data->>'stars',f.data->>'destruction'))=1
 AND count(DISTINCT nullif(f.data->>'opponentTag',''))<=1
 ), battle_counts AS (
 SELECT CASE mode WHEN 'HOME_VILLAGE' THEN 'home' WHEN 'RANKED' THEN 'ranked' ELSE 'legend' END prefix,
 count(*)::bigint attacks,sum(stars)::bigint stars,count(*) FILTER(WHERE stars=3)::bigint triples
 FROM battles WHERE mode<>'HOME_VILLAGE' OR stars>=1 GROUP BY mode
 ), final_wars AS (
 SELECT f.identity,(array_agg(f.data ORDER BY f.last_seen DESC,f.variant))[1] data
 FROM private.cwl_grind_exception_facts f,scope s
 WHERE f.campaign_id=s.id AND f.kind='war' AND f.data->>'finalized'='true'
 AND (f.data->>'start')::timestamptz>=s.lo AND (f.data->>'start')::timestamptz<s.hi
 AND NOT EXISTS(SELECT 1 FROM public.cwl_stat_wars w WHERE w.clan_id=s.clan_id AND w.source_clash_tag=s.clan_tag AND w.war_key=f.identity AND w.finalized)
 GROUP BY f.identity HAVING count(*)=1
 ), war_counts AS (
 SELECT count(*)::bigint attacks,coalesce(sum((a#>>'{}')::int),0)::bigint stars,count(*) FILTER(WHERE a#>>'{}'='3')::bigint triples
 FROM final_wars w CROSS JOIN LATERAL jsonb_array_elements(w.data->'attacks') a
 ), final_raids AS (
 SELECT f.identity::timestamptz start_at,(array_agg(f.data ORDER BY f.last_seen DESC,f.variant))[1] data
 FROM private.cwl_grind_exception_facts f,scope s
 WHERE f.campaign_id=s.id AND f.kind='raid' AND f.data->>'finalized'='true'
 AND (f.data->>'end')::timestamptz<s.hi
 AND (CASE WHEN s.raid_by_end THEN (f.data->>'end')::timestamptz>s.lo ELSE f.identity::timestamptz>=s.lo END)
 AND NOT EXISTS(SELECT 1 FROM private.cwl_grind_raid_observations r WHERE r.clan_id=s.clan_id AND r.source_clash_tag=s.clan_tag
  AND r.start_at=f.identity::timestamptz AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.members) m WHERE m->>'tag'=s.player_tag))
 GROUP BY f.identity HAVING count(*)=1
 ), raid_counts AS (
 SELECT count(*) FILTER(WHERE data->>'attacks'=data->>'limit')::bigint weekends,
 coalesce(sum((data->>'attacks')::bigint) FILTER(WHERE start_at>=s.lo),0)::bigint attacks,
 coalesce(sum((data->>'capitalGold')::bigint) FILTER(WHERE start_at>=s.lo),0)::bigint gold
 FROM final_raids,scope s
 ), metrics AS (
 SELECT 'donations' key,donations value FROM counters UNION ALL SELECT 'clanGamesPoints',games FROM counters
 UNION ALL SELECT prefix||m.suffix,m.value FROM battle_counts b CROSS JOIN LATERAL
 (VALUES('Attacks',b.attacks),('Stars',b.stars),('Triples',b.triples)) m(suffix,value) WHERE prefix<>'legend' OR m.suffix<>'Triples'
 UNION ALL SELECT 'cwAttacks',attacks FROM war_counts UNION ALL SELECT 'cwStars',stars FROM war_counts UNION ALL SELECT 'cwTriples',triples FROM war_counts
 UNION ALL SELECT 'raidCompletedWeekends',weekends FROM raid_counts UNION ALL SELECT 'raidAttacks',attacks FROM raid_counts UNION ALL SELECT 'capitalGold',gold FROM raid_counts
 )
 SELECT coalesce(jsonb_object_agg(key,value) FILTER(WHERE value>0),'{}'::jsonb) FROM metrics
$$;

-- Merge before the original qualification and ticket computation. All other
-- rows, thresholds, decisions and campaign witnesses follow the same path.
CREATE FUNCTION private.cwl_grind_exception_merge(p_campaign uuid,p_hi timestamptz,p_players jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE e record; extras jsonb; x jsonb; m record; ev jsonb; out_rows jsonb:='[]'; found_player boolean:=false;
BEGIN
 SELECT * INTO e FROM private.cwl_grind_player_exceptions WHERE campaign_id=p_campaign AND enabled;
 IF NOT FOUND THEN RETURN p_players;END IF;
 extras:=private.cwl_grind_exception_metrics(p_campaign,p_hi);
 FOR x IN SELECT value FROM jsonb_array_elements(p_players) LOOP
  IF x->>'tag'=e.player_tag THEN
   found_player:=true; ev:=coalesce(x->'evidence','{}'::jsonb);
   FOR m IN SELECT key,value FROM jsonb_each(extras) LOOP
    ev:=jsonb_set(ev,ARRAY[m.key],jsonb_build_object('value',coalesce((ev->m.key->>'value')::bigint,0)+(m.value#>>'{}')::bigint,'coverage','lower_bound'),true);
   END LOOP;
   x:=jsonb_set(x,'{evidence}',ev,true);
  END IF;
  out_rows:=out_rows||jsonb_build_array(x);
 END LOOP;
 IF NOT found_player THEN
  SELECT coalesce(jsonb_object_agg(key,jsonb_build_object('value',value,'coverage','lower_bound')),'{}'::jsonb) INTO ev FROM jsonb_each(extras);
  out_rows:=out_rows||jsonb_build_array(jsonb_build_object('tag',e.player_tag,'name','LordMav','discord',null,'evidence',ev));
 END IF;
 RETURN out_rows;
END $$;

-- Live progress is separate from finalized score. An ended/expired fact is
-- never previewed; the existing main-clan live projection is preserved.
CREATE FUNCTION private.cwl_grind_exception_live(p_result jsonb,p_campaign uuid,p_public uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE s record; ref text; player_live jsonb; all_live jsonb; war_fact jsonb; raid_fact jsonb; n bigint; stars bigint; triples bigint;
BEGIN
 SELECT e.player_tag,a.start_at,a.end_at,a.raid_by_end,a.rules INTO s
 FROM private.cwl_grind_player_exceptions e JOIN public.cwl_activity_campaigns a ON a.id=e.campaign_id
 WHERE e.campaign_id=p_campaign AND e.enabled AND a.official IS NULL AND a.empty_closure IS NULL AND now()>=a.start_at AND now()<a.end_at;
 IF NOT FOUND THEN RETURN p_result;END IF;
 ref:=private.cwl_grind_public_player_ref(p_public,s.player_tag);
 all_live:=coalesce(p_result#>'{live,players}','{}'::jsonb);
 player_live:=coalesce(all_live->ref,'{}'::jsonb);
 SELECT f.data INTO war_fact FROM private.cwl_grind_exception_facts f
 WHERE f.campaign_id=p_campaign AND f.kind='war' AND f.data->>'finalized'='false'
 AND f.last_seen>now()-interval '12 minutes' AND (f.data->>'start')::timestamptz>=s.start_at
 AND (f.data->>'end')::timestamptz>now()
 AND NOT EXISTS(SELECT 1 FROM private.cwl_grind_exception_facts z WHERE z.campaign_id=f.campaign_id AND z.kind=f.kind AND z.identity=f.identity AND z.data->>'finalized'='true')
 ORDER BY f.last_seen DESC,f.variant LIMIT 1;
 IF war_fact IS NOT NULL THEN
  SELECT count(*),coalesce(sum((x#>>'{}')::int),0),count(*) FILTER(WHERE x#>>'{}'='3') INTO n,stars,triples FROM jsonb_array_elements(war_fact->'attacks') x;
  IF s.rules @> '[{"metric":"cwStars"}]'::jsonb THEN player_live:=jsonb_set(player_live,'{cwStars}',to_jsonb(coalesce((player_live->>'cwStars')::bigint,0)+stars),true);END IF;
  IF s.rules @> '[{"metric":"cwAttacks"}]'::jsonb THEN player_live:=jsonb_set(player_live,'{cwAttacks}',to_jsonb(coalesce((player_live->>'cwAttacks')::bigint,0)+n),true);END IF;
  IF s.rules @> '[{"metric":"cwTriples"}]'::jsonb THEN player_live:=jsonb_set(player_live,'{cwTriples}',to_jsonb(coalesce((player_live->>'cwTriples')::bigint,0)+triples),true);END IF;
 END IF;
 SELECT f.data INTO raid_fact FROM private.cwl_grind_exception_facts f
 WHERE f.campaign_id=p_campaign AND f.kind='raid' AND f.data->>'finalized'='false'
 AND f.last_seen>now()-interval '12 minutes' AND f.identity::timestamptz<=now()
 AND (f.data->>'end')::timestamptz>now() AND (f.data->>'end')::timestamptz<s.end_at
 AND (s.raid_by_end OR f.identity::timestamptz>=s.start_at)
 ORDER BY f.last_seen DESC,f.variant LIMIT 1;
 IF raid_fact IS NOT NULL AND s.rules @> '[{"metric":"raidCompletedWeekends"}]'::jsonb
 AND NOT (coalesce(player_live#>>'{raidCompletedWeekends,attacks}','-1')=coalesce(player_live#>>'{raidCompletedWeekends,limit}','-2') AND player_live#>>'{raidCompletedWeekends,inside}'='true')
 THEN player_live:=jsonb_set(player_live,'{raidCompletedWeekends}',jsonb_build_object('attacks',(raid_fact->>'attacks')::int,'limit',(raid_fact->>'limit')::int,'inside',true),true);
 END IF;
 IF player_live='{}'::jsonb THEN RETURN p_result;END IF;
 RETURN p_result||jsonb_build_object('live',jsonb_build_object('at',now(),'players',jsonb_set(all_live,ARRAY[ref],player_live,true)));
END $$;

CREATE FUNCTION private.cwl_grind_exception_current(p_campaign uuid,p_player text,p_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce((SELECT f.data->>'present'='true' FROM private.cwl_grind_player_exceptions e
 JOIN public.cwl_activity_campaigns a ON a.id=e.campaign_id JOIN private.cwl_grind_exception_facts f ON f.campaign_id=e.campaign_id
 WHERE e.campaign_id=p_campaign AND e.player_tag=p_player AND e.enabled AND f.kind='profile'
 AND p_at>=a.start_at AND p_at<a.end_at AND f.first_seen BETWEEN p_at-interval '15 minutes' AND p_at
 ORDER BY f.first_seen DESC,f.variant LIMIT 1),false)
$$;
REVOKE ALL ON FUNCTION private.cwl_grind_exception_present_at(uuid,timestamptz),private.cwl_grind_exception_metrics(uuid,timestamptz),private.cwl_grind_exception_merge(uuid,timestamptz,jsonb),private.cwl_grind_exception_live(jsonb,uuid,uuid),private.cwl_grind_exception_current(uuid,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

-- Guarded, surgical integration into the deployed v1.71 evaluator and
-- publication read path. Fail atomically if the expected source has changed.
DO $patch$
DECLARE src text; next_src text;
BEGIN
 SELECT pg_get_functiondef('private.cwl_activity_manage_internal_timed(uuid,uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean,timestamptz,timestamptz)'::regprocedure) INTO src;
 next_src:=replace(src,' for player in select value from jsonb_array_elements(players) loop',
 ' IF c.start_at IS NOT NULL THEN players:=private.cwl_grind_exception_merge(c.id,least(c.end_at,now()),players);END IF;'||chr(10)||' for player in select value from jsonb_array_elements(players) loop');
 IF next_src=src THEN RAISE EXCEPTION 'exception evaluator anchor missing';END IF; EXECUTE next_src;
 SELECT pg_get_functiondef('private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)'::regprocedure) INTO src;
 next_src:=replace(src,'''awayLong'',CASE WHEN t.last_observed_at IS NULL', '''awayLong'',CASE WHEN private.cwl_grind_exception_current((p_result->>''id'')::uuid,p.r->>''tag'',p_at) THEN false WHEN t.last_observed_at IS NULL');
 IF next_src=src THEN RAISE EXCEPTION 'exception publication anchor missing';END IF; EXECUTE next_src;
 SELECT pg_get_functiondef('public.cwl_grind_public_read(uuid)'::regprocedure) INTO src;
 next_src:=replace(src,' SELECT p.payload||case when a.raid_by_end then',' SELECT private.cwl_grind_exception_live(p.payload||case when a.raid_by_end then');
 IF next_src=src THEN RAISE EXCEPTION 'exception live read start missing';END IF;
 src:=next_src;
 next_src:=replace(src,' FROM private.cwl_grind_publications p',' ,a.id,p.public_id)'||chr(10)||' FROM private.cwl_grind_publications p');
 IF next_src=src THEN RAISE EXCEPTION 'exception live read end missing';END IF; EXECUTE next_src;
END $patch$;
