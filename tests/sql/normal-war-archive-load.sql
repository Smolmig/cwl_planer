-- Actual archive DDL, service-only capture, and RLS under load.
BEGIN;
SET LOCAL statement_timeout='60s';
INSERT INTO public.cwl_clans VALUES
 ('44444444-4444-4444-8444-444444444444','#PYP'),
 ('55555555-5555-4555-8555-555555555555','#PYP');
INSERT INTO public.cwl_clan_memberships VALUES
 ('44444444-4444-4444-8444-444444444444','dddddddd-1111-4111-8111-111111111111','owner'),
 ('44444444-4444-4444-8444-444444444444','dddddddd-2222-4222-8222-222222222222','editor'),
 ('44444444-4444-4444-8444-444444444444','dddddddd-3333-4333-8333-333333333333','viewer'),
 ('55555555-5555-4555-8555-555555555555','eeeeeeee-1111-4111-8111-111111111111','owner');
-- Insert 480 full reports by the same RPC as the collector (not bypassing its checks).
SET LOCAL ROLE service_role;
DO $capture$
DECLARE i integer; tenant uuid; r jsonb; started timestamptz; t timestamptz:=clock_timestamp();
BEGIN
 FOR i IN 1..240 LOOP
  started:='2024-01-01T10:00Z'::timestamptz+i*interval '2 days';
  r:=public.fixture_large_normal_report(started,'#PYP');
  FOREACH tenant IN ARRAY ARRAY['44444444-4444-4444-8444-444444444444'::uuid,'55555555-5555-4555-8555-555555555555'::uuid] LOOP
   IF public.cwl_capture_normal_war(tenant,r)<>'inserted' THEN RAISE EXCEPTION 'Large archive capture failed'; END IF;
  END LOOP;
 END LOOP;
 IF public.cwl_capture_normal_war(tenant,r)<>'unchanged' THEN RAISE EXCEPTION 'Large archive duplicate not idempotent'; END IF;
 RAISE NOTICE 'PASS: 480 maximal-size normal war captures in % ms',round(extract(epoch FROM clock_timestamp()-t)*1000);
END;
$capture$;
RESET ROLE;
ANALYZE public.cwl_normal_war_details;
SET LOCAL ROLE authenticated;
DO $read$
DECLARE actor text; first_page text[]; second_page text[]; n integer; t timestamptz:=clock_timestamp();
BEGIN
 FOREACH actor IN ARRAY ARRAY['dddddddd-1111-4111-8111-111111111111','dddddddd-2222-4222-8222-222222222222','dddddddd-3333-4333-8333-333333333333'] LOOP
  PERFORM set_config('request.jwt.claim.sub',actor,true);
  IF (SELECT count(*) FROM public.cwl_normal_war_details)<>240
   OR EXISTS(SELECT 1 FROM public.cwl_normal_war_details WHERE clan_id<>'44444444-4444-4444-8444-444444444444')
   THEN RAISE EXCEPTION 'Large archive same-tag tenant leak'; END IF;
  SELECT array_agg(war_key) INTO first_page FROM
    (SELECT war_key FROM public.cwl_normal_war_details WHERE clan_id='44444444-4444-4444-8444-444444444444' AND source_clash_tag='#PYP' ORDER BY ended_at DESC,war_key LIMIT 20) p;
  SELECT array_agg(war_key) INTO second_page FROM
    (SELECT war_key FROM public.cwl_normal_war_details WHERE clan_id='44444444-4444-4444-8444-444444444444' AND source_clash_tag='#PYP' ORDER BY ended_at DESC,war_key OFFSET 20 LIMIT 20) p;
  IF cardinality(first_page)<>20 OR cardinality(second_page)<>20 OR first_page&&second_page THEN RAISE EXCEPTION 'Archive pagination incorrect'; END IF;
  SELECT count(*) INTO n FROM public.cwl_normal_war_details WHERE clan_id='44444444-4444-4444-8444-444444444444' AND source_clash_tag='#PYP'
   AND ended_at>='2024-05-01' AND ended_at<'2024-06-01' AND report->>'result'='draw';
  IF n NOT BETWEEN 15 AND 16 THEN RAISE EXCEPTION 'Archive date/result filter incorrect'; END IF;
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub','eeeeeeee-1111-4111-8111-111111111111',true);
 IF (SELECT count(*) FROM public.cwl_normal_war_details)<>240 OR EXISTS(SELECT 1 FROM public.cwl_normal_war_details WHERE clan_id<>'55555555-5555-4555-8555-555555555555') THEN RAISE EXCEPTION 'Foreign clan read leak'; END IF;
 PERFORM set_config('request.jwt.claim.sub','ffffffff-1111-4111-8111-111111111111',true);
 IF EXISTS(SELECT 1 FROM public.cwl_normal_war_details) THEN RAISE EXCEPTION 'Nonmember archive leak'; END IF;
 RAISE NOTICE 'PASS: owner/editor/viewer, same-tag tenant isolation, page and date/result reads in % ms',round(extract(epoch FROM clock_timestamp()-t)*1000);
END;
$read$;
RESET ROLE;
ROLLBACK;
