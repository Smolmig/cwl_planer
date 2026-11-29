-- #268: staging-only archive storage. Do not apply or enable in production
-- until the 22-area backup/restore contract, live evidence and UI are verified.
BEGIN;
CREATE TABLE public.cwl_normal_war_details(
 clan_id uuid NOT NULL REFERENCES public.cwl_clans(id) ON DELETE CASCADE,
 source_clash_tag text NOT NULL CHECK(source_clash_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'),
 war_key text NOT NULL CHECK(length(war_key) BETWEEN 1 AND 100),
 started_at timestamptz NOT NULL,
 ended_at timestamptz NOT NULL CHECK(ended_at>started_at),
 report jsonb NOT NULL CHECK(jsonb_typeof(report)='object' AND octet_length(report::text)<=262144),
 captured_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(clan_id,source_clash_tag,war_key),
 UNIQUE(clan_id,source_clash_tag,started_at),
 CHECK((report->>'source_clash_tag'=source_clash_tag
 AND report->>'war_key'=war_key
 AND report->>'state'='warEnded'
 AND report->'format_version'='1'::jsonb
 AND report->'complete'='true'::jsonb
 AND report->>'source'='api'
 AND report->'attacksPerMember'='2'::jsonb) IS TRUE)
);
CREATE INDEX cwl_normal_war_details_latest_idx
 ON public.cwl_normal_war_details(clan_id,source_clash_tag,ended_at DESC,war_key);
ALTER TABLE public.cwl_normal_war_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cwl_normal_war_details FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.cwl_normal_war_details TO authenticated;
CREATE POLICY cwl_normal_war_member_read ON public.cwl_normal_war_details
 FOR SELECT TO authenticated USING(
 private.cwl_is_member(clan_id) AND EXISTS(
  SELECT 1 FROM public.cwl_clans c WHERE c.id=clan_id AND c.clash_tag=source_clash_tag
 ));
-- Even the collector cannot modify the switch or write directly.
CREATE TABLE private.cwl_normal_war_archive_release(
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO private.cwl_normal_war_archive_release VALUES(true,false);
ALTER TABLE private.cwl_normal_war_archive_release ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_normal_war_archive_release FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.cwl_capture_normal_war(p_clan uuid,p_report jsonb)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 v_tag text; v_key text; v_start timestamptz; v_end timestamptz; v_existing jsonb;
 v_size integer; v_side jsonb; v_other jsonb; v_member jsonb; v_attack jsonb;
 v_tags text[]:=ARRAY[]::text[]; v_positions integer[]; v_orders integer[]:=ARRAY[]::integer[];
 v_used integer; v_pos integer; v_order integer; v_stars integer; v_cmp numeric;
BEGIN
 -- Release switch is locked during capture. No caller-supplied enable flag.
 PERFORM 1 FROM private.cwl_normal_war_archive_release WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN 'disabled'; END IF;
 IF p_clan IS NULL OR p_report IS NULL OR pg_catalog.jsonb_typeof(p_report)<>'object'
 OR pg_catalog.octet_length(p_report::text)>262144
 OR p_report->'format_version' IS DISTINCT FROM '1'::jsonb
 OR p_report->'complete' IS DISTINCT FROM 'true'::jsonb
 OR p_report->>'source' IS DISTINCT FROM 'api'
 OR p_report->>'state' IS DISTINCT FROM 'warEnded'
 OR p_report->'attacksPerMember' IS DISTINCT FROM '2'::jsonb
 OR COALESCE(p_report->>'result','') NOT IN ('win','loss','draw')
 OR COALESCE(p_report->>'teamSize','') !~ '^(5|10|15|20|25|30|35|40|45|50)$'
 THEN RAISE EXCEPTION 'Invalid complete normal war report' USING ERRCODE='22023'; END IF;
 v_tag:=p_report->>'source_clash_tag';
 v_key:=p_report->>'war_key';
 v_size:=(p_report->>'teamSize')::integer;
 v_start:=(p_report->>'started_at')::timestamptz;
 v_end:=(p_report->>'ended_at')::timestamptz;
 IF v_tag IS NULL OR v_tag !~ '^#[0289PYLQGRJCUV]{3,15}$'
 OR p_report#>>'{clan,tag}' IS DISTINCT FROM v_tag
 OR COALESCE(p_report#>>'{opponent,tag}','') !~ '^#[0289PYLQGRJCUV]{3,15}$'
 OR p_report#>>'{opponent,tag}'=v_tag
 OR COALESCE(p_report->>'startTime','') !~ '^[0-9]{8}T[0-9]{6}(\.[0-9]+)?Z$'
 OR v_key IS DISTINCT FROM ('normal:'||(p_report->>'startTime')||':'||(p_report#>>'{opponent,tag}'))
 OR v_start IS NULL OR v_end IS NULL OR v_end<=v_start OR v_end>pg_catalog.now()-interval '60 seconds'
 OR COALESCE(p_report->>'endTime','') !~ '^[0-9]{8}T[0-9]{6}(\.[0-9]+)?Z$'
 OR pg_catalog.to_char(v_start AT TIME ZONE 'UTC','YYYYMMDD"T"HH24MISS') IS DISTINCT FROM left(p_report->>'startTime',15)
 OR pg_catalog.to_char(v_end AT TIME ZONE 'UTC','YYYYMMDD"T"HH24MISS') IS DISTINCT FROM left(p_report->>'endTime',15)
 THEN RAISE EXCEPTION 'Invalid final war identity' USING ERRCODE='22023'; END IF;
 FOR v_side IN SELECT p_report->'clan' UNION ALL SELECT p_report->'opponent' LOOP
  IF pg_catalog.jsonb_typeof(v_side->'members') IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'Missing archive roster' USING ERRCODE='22023'; END IF;
  IF pg_catalog.jsonb_array_length(v_side->'members')<>v_size
  OR COALESCE(v_side->>'attacks','') !~ '^[0-9]{1,3}$'
  OR COALESCE(v_side->>'stars','') !~ '^[0-9]{1,3}$'
  THEN RAISE EXCEPTION 'Invalid archive roster or score' USING ERRCODE='22023'; END IF;
 END LOOP;
 -- Validate both sides before permanently storing the immutable report.
 -- Separate shape checks precede array traversal and numeric casts.
 FOR v_side IN SELECT p_report->'clan' UNION ALL SELECT p_report->'opponent' LOOP
  v_other:=CASE WHEN v_side->>'tag'=v_tag THEN p_report->'opponent' ELSE p_report->'clan' END;
  IF pg_catalog.jsonb_typeof(v_side->'destructionPercentage') IS DISTINCT FROM 'number'
   OR pg_catalog.jsonb_typeof(v_side->'stars') IS DISTINCT FROM 'number'
   OR pg_catalog.jsonb_typeof(v_side->'attacks') IS DISTINCT FROM 'number'
   OR COALESCE(v_side->>'name','')='' THEN
   RAISE EXCEPTION 'Invalid archive side' USING ERRCODE='22023';
  END IF;
  IF (v_side->>'destructionPercentage')::numeric NOT BETWEEN 0 AND 100
   OR (v_side->>'stars')::integer NOT BETWEEN 0 AND v_size*3
   OR (v_side->>'attacks')::integer NOT BETWEEN 0 AND v_size*2 THEN
   RAISE EXCEPTION 'Invalid archive score' USING ERRCODE='22023';
  END IF;
  v_positions:=ARRAY[]::integer[]; v_used:=0;
  FOR v_member IN SELECT value FROM pg_catalog.jsonb_array_elements(v_side->'members') LOOP
   IF COALESCE(v_member->>'tag','') !~ '^#[0289PYLQGRJCUV]{3,15}
 PERFORM 1 FROM public.cwl_clans WHERE id=p_clan AND clash_tag=v_tag FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Archive clan link changed' USING ERRCODE='42501'; END IF;
 INSERT INTO public.cwl_normal_war_details(clan_id,source_clash_tag,war_key,started_at,ended_at,report)
 VALUES(p_clan,v_tag,v_key,v_start,v_end,p_report)
 ON CONFLICT DO NOTHING;
 IF FOUND THEN RETURN 'inserted'; END IF;
 SELECT report INTO v_existing FROM public.cwl_normal_war_details
 WHERE clan_id=p_clan AND source_clash_tag=v_tag AND started_at=v_start;
 IF v_existing IS DISTINCT FROM p_report THEN RETURN 'conflict'; END IF;
 RETURN 'unchanged';
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) TO service_role;
CREATE FUNCTION public.cwl_capture_normal_war(p_clan uuid,p_report jsonb)
 RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=''
 BEGIN ATOMIC
  SELECT private.cwl_capture_normal_war(p_clan,p_report);
 END;
REVOKE ALL ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) TO service_role;
COMMIT;

    OR v_member->>'tag'=ANY(v_tags)
    OR COALESCE(v_member->>'name','')=''
    OR pg_catalog.jsonb_typeof(v_member->'mapPosition') IS DISTINCT FROM 'number'
    OR COALESCE(v_member->>'mapPosition','') !~ '^[0-9]{1,2}
 PERFORM 1 FROM public.cwl_clans WHERE id=p_clan AND clash_tag=v_tag FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Archive clan link changed' USING ERRCODE='42501'; END IF;
 INSERT INTO public.cwl_normal_war_details(clan_id,source_clash_tag,war_key,started_at,ended_at,report)
 VALUES(p_clan,v_tag,v_key,v_start,v_end,p_report)
 ON CONFLICT DO NOTHING;
 IF FOUND THEN RETURN 'inserted'; END IF;
 SELECT report INTO v_existing FROM public.cwl_normal_war_details
 WHERE clan_id=p_clan AND source_clash_tag=v_tag AND started_at=v_start;
 IF v_existing IS DISTINCT FROM p_report THEN RETURN 'conflict'; END IF;
 RETURN 'unchanged';
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) TO service_role;
CREATE FUNCTION public.cwl_capture_normal_war(p_clan uuid,p_report jsonb)
 RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=''
 BEGIN ATOMIC
  SELECT private.cwl_capture_normal_war(p_clan,p_report);
 END;
REVOKE ALL ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) TO service_role;
COMMIT;

    OR pg_catalog.jsonb_typeof(v_member->'townHallLevel') IS DISTINCT FROM 'number'
    OR COALESCE(v_member->>'townHallLevel','') !~ '^[0-9]{1,2}
 PERFORM 1 FROM public.cwl_clans WHERE id=p_clan AND clash_tag=v_tag FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Archive clan link changed' USING ERRCODE='42501'; END IF;
 INSERT INTO public.cwl_normal_war_details(clan_id,source_clash_tag,war_key,started_at,ended_at,report)
 VALUES(p_clan,v_tag,v_key,v_start,v_end,p_report)
 ON CONFLICT DO NOTHING;
 IF FOUND THEN RETURN 'inserted'; END IF;
 SELECT report INTO v_existing FROM public.cwl_normal_war_details
 WHERE clan_id=p_clan AND source_clash_tag=v_tag AND started_at=v_start;
 IF v_existing IS DISTINCT FROM p_report THEN RETURN 'conflict'; END IF;
 RETURN 'unchanged';
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) TO service_role;
CREATE FUNCTION public.cwl_capture_normal_war(p_clan uuid,p_report jsonb)
 RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=''
 BEGIN ATOMIC
  SELECT private.cwl_capture_normal_war(p_clan,p_report);
 END;
REVOKE ALL ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) TO service_role;
COMMIT;

    OR pg_catalog.jsonb_typeof(v_member->'attacks') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_typeof(v_member->'missed') IS DISTINCT FROM 'number'
    OR COALESCE(v_member->>'missed','') !~ '^[012]
 PERFORM 1 FROM public.cwl_clans WHERE id=p_clan AND clash_tag=v_tag FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Archive clan link changed' USING ERRCODE='42501'; END IF;
 INSERT INTO public.cwl_normal_war_details(clan_id,source_clash_tag,war_key,started_at,ended_at,report)
 VALUES(p_clan,v_tag,v_key,v_start,v_end,p_report)
 ON CONFLICT DO NOTHING;
 IF FOUND THEN RETURN 'inserted'; END IF;
 SELECT report INTO v_existing FROM public.cwl_normal_war_details
 WHERE clan_id=p_clan AND source_clash_tag=v_tag AND started_at=v_start;
 IF v_existing IS DISTINCT FROM p_report THEN RETURN 'conflict'; END IF;
 RETURN 'unchanged';
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) TO service_role;
CREATE FUNCTION public.cwl_capture_normal_war(p_clan uuid,p_report jsonb)
 RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=''
 BEGIN ATOMIC
  SELECT private.cwl_capture_normal_war(p_clan,p_report);
 END;
REVOKE ALL ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) TO service_role;
COMMIT;
 THEN
    RAISE EXCEPTION 'Invalid archive member' USING ERRCODE='22023';
   END IF;
   v_pos:=(v_member->>'mapPosition')::integer;
   IF v_pos NOT BETWEEN 1 AND v_size OR v_pos=ANY(v_positions)
    OR (v_member->>'townHallLevel')::integer NOT BETWEEN 3 AND 30
    OR pg_catalog.jsonb_array_length(v_member->'attacks')>2
    OR (v_member->>'missed')::integer<>2-pg_catalog.jsonb_array_length(v_member->'attacks') THEN
    RAISE EXCEPTION 'Invalid archive roster or misses' USING ERRCODE='22023';
   END IF;
   v_tags:=pg_catalog.array_append(v_tags,v_member->>'tag');
   v_positions:=pg_catalog.array_append(v_positions,v_pos);
   FOR v_attack IN SELECT value FROM pg_catalog.jsonb_array_elements(v_member->'attacks') LOOP
    IF v_attack->>'attackerTag' IS DISTINCT FROM v_member->>'tag'
     OR NOT EXISTS(SELECT 1 FROM pg_catalog.jsonb_array_elements(v_other->'members') AS defender WHERE defender->>'tag'=v_attack->>'defenderTag')
     OR pg_catalog.jsonb_typeof(v_attack->'stars') IS DISTINCT FROM 'number'
     OR COALESCE(v_attack->>'stars','') !~ '^[0-3]
 PERFORM 1 FROM public.cwl_clans WHERE id=p_clan AND clash_tag=v_tag FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Archive clan link changed' USING ERRCODE='42501'; END IF;
 INSERT INTO public.cwl_normal_war_details(clan_id,source_clash_tag,war_key,started_at,ended_at,report)
 VALUES(p_clan,v_tag,v_key,v_start,v_end,p_report)
 ON CONFLICT DO NOTHING;
 IF FOUND THEN RETURN 'inserted'; END IF;
 SELECT report INTO v_existing FROM public.cwl_normal_war_details
 WHERE clan_id=p_clan AND source_clash_tag=v_tag AND started_at=v_start;
 IF v_existing IS DISTINCT FROM p_report THEN RETURN 'conflict'; END IF;
 RETURN 'unchanged';
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) TO service_role;
CREATE FUNCTION public.cwl_capture_normal_war(p_clan uuid,p_report jsonb)
 RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=''
 BEGIN ATOMIC
  SELECT private.cwl_capture_normal_war(p_clan,p_report);
 END;
REVOKE ALL ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) TO service_role;
COMMIT;

     OR pg_catalog.jsonb_typeof(v_attack->'destructionPercentage') IS DISTINCT FROM 'number'
     OR pg_catalog.jsonb_typeof(v_attack->'order') IS DISTINCT FROM 'number'
     OR COALESCE(v_attack->>'order','') !~ '^[0-9]{1,3}
 PERFORM 1 FROM public.cwl_clans WHERE id=p_clan AND clash_tag=v_tag FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Archive clan link changed' USING ERRCODE='42501'; END IF;
 INSERT INTO public.cwl_normal_war_details(clan_id,source_clash_tag,war_key,started_at,ended_at,report)
 VALUES(p_clan,v_tag,v_key,v_start,v_end,p_report)
 ON CONFLICT DO NOTHING;
 IF FOUND THEN RETURN 'inserted'; END IF;
 SELECT report INTO v_existing FROM public.cwl_normal_war_details
 WHERE clan_id=p_clan AND source_clash_tag=v_tag AND started_at=v_start;
 IF v_existing IS DISTINCT FROM p_report THEN RETURN 'conflict'; END IF;
 RETURN 'unchanged';
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) TO service_role;
CREATE FUNCTION public.cwl_capture_normal_war(p_clan uuid,p_report jsonb)
 RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=''
 BEGIN ATOMIC
  SELECT private.cwl_capture_normal_war(p_clan,p_report);
 END;
REVOKE ALL ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) TO service_role;
COMMIT;
 THEN
     RAISE EXCEPTION 'Invalid archive attack' USING ERRCODE='22023';
    END IF;
    v_order:=(v_attack->>'order')::integer;
    IF v_order NOT BETWEEN 1 AND v_size*4 OR v_order=ANY(v_orders)
     OR (v_attack->>'destructionPercentage')::numeric NOT BETWEEN 0 AND 100 THEN
     RAISE EXCEPTION 'Invalid archive attack order or score' USING ERRCODE='22023';
    END IF;
    v_orders:=pg_catalog.array_append(v_orders,v_order); v_used:=v_used+1;
   END LOOP;
  END LOOP;
  SELECT COALESCE(sum(best),0) INTO v_stars FROM (
   SELECT attack->>'defenderTag',max((attack->>'stars')::integer) AS best
   FROM pg_catalog.jsonb_array_elements(v_side->'members') AS member
   CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(member->'attacks') AS attack
   GROUP BY attack->>'defenderTag'
  ) scored;
  IF v_used<>(v_side->>'attacks')::integer OR v_stars<>(v_side->>'stars')::integer THEN
   RAISE EXCEPTION 'Archive aggregate contradicts documented attacks' USING ERRCODE='22023';
  END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_catalog.unnest(v_orders) AS attack_order WHERE attack_order>cardinality(v_orders)) THEN
  RAISE EXCEPTION 'Archive attack order has a gap' USING ERRCODE='22023';
 END IF;
 v_cmp:=CASE
  WHEN (p_report#>>'{clan,stars}')::integer<>(p_report#>>'{opponent,stars}')::integer
   THEN (p_report#>>'{clan,stars}')::integer-(p_report#>>'{opponent,stars}')::integer
  ELSE (p_report#>>'{clan,destructionPercentage}')::numeric-(p_report#>>'{opponent,destructionPercentage}')::numeric END;
 IF p_report->>'result' IS DISTINCT FROM CASE WHEN v_cmp>0 THEN 'win' WHEN v_cmp<0 THEN 'loss' ELSE 'draw' END THEN
  RAISE EXCEPTION 'Archive result contradicts score' USING ERRCODE='22023';
 END IF;
 -- Recheck the live link while locking its row, including concurrent relink.
 PERFORM 1 FROM public.cwl_clans WHERE id=p_clan AND clash_tag=v_tag FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Archive clan link changed' USING ERRCODE='42501'; END IF;
 INSERT INTO public.cwl_normal_war_details(clan_id,source_clash_tag,war_key,started_at,ended_at,report)
 VALUES(p_clan,v_tag,v_key,v_start,v_end,p_report)
 ON CONFLICT DO NOTHING;
 IF FOUND THEN RETURN 'inserted'; END IF;
 SELECT report INTO v_existing FROM public.cwl_normal_war_details
 WHERE clan_id=p_clan AND source_clash_tag=v_tag AND started_at=v_start;
 IF v_existing IS DISTINCT FROM p_report THEN RETURN 'conflict'; END IF;
 RETURN 'unchanged';
END;
$fn$;
REVOKE ALL ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_capture_normal_war(uuid,jsonb) TO service_role;
CREATE FUNCTION public.cwl_capture_normal_war(p_clan uuid,p_report jsonb)
 RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=''
 BEGIN ATOMIC
  SELECT private.cwl_capture_normal_war(p_clan,p_report);
 END;
REVOKE ALL ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_capture_normal_war(uuid,jsonb) TO service_role;
COMMIT;
