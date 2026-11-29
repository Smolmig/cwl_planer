-- Synthetic large witnessed file, 240 maximal war reports, 48,000 attacks.
-- One transaction rolls back all test data after the actual authenticated RPCs.
BEGIN;
SET LOCAL statement_timeout='90s';
INSERT INTO public.cwl_clans VALUES
 ('f1111111-1111-4111-8111-111111111111','Load source','#PYP','33333333-3333-4333-8333-333333333333'),
 ('f2222222-2222-4222-8222-222222222222','Load target','#PYP','33333333-3333-4333-8333-333333333333');
INSERT INTO public.cwl_clan_memberships SELECT id,owner_user_id,'owner' FROM public.cwl_clans WHERE id IN ('f1111111-1111-4111-8111-111111111111','f2222222-2222-4222-8222-222222222222');
INSERT INTO public.cwl_cloud_profiles(clan_id,profile_json,data_version,revision) VALUES
 ('f1111111-1111-4111-8111-111111111111',public.synthetic_empty_profile('Load source'),9,1),
 ('f2222222-2222-4222-8222-222222222222',public.synthetic_empty_profile('Load target'),9,1);
WITH reports AS MATERIALIZED (
 SELECT public.fixture_large_normal_report('2024-01-01T10:00Z'::timestamptz+i*interval '2 days',
   CASE WHEN i%2=0 THEN '#PYP' ELSE '#PYG' END) AS r
 FROM generate_series(1,240) i
)
INSERT INTO public.cwl_normal_war_details(clan_id,source_clash_tag,war_key,started_at,ended_at,report,captured_at)
SELECT 'f1111111-1111-4111-8111-111111111111',r->>'source_clash_tag',r->>'war_key',(r->>'started_at')::timestamptz,(r->>'ended_at')::timestamptz,r,(r->>'ended_at')::timestamptz+interval '1 minute' FROM reports;
UPDATE private.cwl_portable_backup_v2_release SET enabled=true;
SET LOCAL request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE load_witness AS SELECT public.cwl_backup_v2_export(ARRAY['f1111111-1111-4111-8111-111111111111'::uuid]) AS w;
DO $export$
DECLARE w jsonb;
BEGIN
 SELECT load_witness.w INTO w FROM load_witness;
 IF jsonb_array_length(w#>'{snapshot,clans,0,tables,cwl_normal_war_details}')<>240 THEN RAISE EXCEPTION 'Large export lost reports'; END IF;
 RAISE NOTICE 'PASS: 240 report export, % bytes',octet_length(w::text);
END;
$export$;
RESET ROLE;
DELETE FROM public.cwl_cloud_profiles WHERE clan_id='f1111111-1111-4111-8111-111111111111';
DELETE FROM public.cwl_clan_memberships WHERE clan_id='f1111111-1111-4111-8111-111111111111';
DELETE FROM public.cwl_clans WHERE id='f1111111-1111-4111-8111-111111111111';
SET LOCAL ROLE authenticated;
DO $restore$
DECLARE w jsonb; p jsonb; result jsonb; rid uuid; t timestamptz:=clock_timestamp();
BEGIN
 SELECT load_witness.w INTO w FROM load_witness; rid:=(w#>>'{server_receipt,id}')::uuid;
 p:=public.cwl_backup_v2_restore(rid,w->'snapshot',ARRAY['f2222222-2222-4222-8222-222222222222'::uuid],ARRAY[1]::bigint[]);
 result:=public.cwl_backup_v2_restore(rid,w->'snapshot',ARRAY['f2222222-2222-4222-8222-222222222222'::uuid],ARRAY[1]::bigint[],ARRAY[p#>>'{previews,0,target_fingerprint}'],true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN_V2');
 IF result->>'applied' IS DISTINCT FROM 'true' OR result#>>'{results,0,restored_table_count}' IS DISTINCT FROM '22' THEN RAISE EXCEPTION 'Large restore failed'; END IF;
 RAISE NOTICE 'PASS: witnessed large restore preview and apply in % ms',round(extract(epoch FROM clock_timestamp()-t)*1000);
END;
$restore$;
RESET ROLE;
DO $check$
DECLARE expected jsonb; actual jsonb; target uuid:='f2222222-2222-4222-8222-222222222222';
BEGIN
 SELECT jsonb_agg(value-'clan_id' ORDER BY value->>'source_clash_tag',value->>'war_key') INTO expected FROM load_witness CROSS JOIN LATERAL jsonb_array_elements(w#>'{snapshot,clans,0,tables,cwl_normal_war_details}');
 SELECT jsonb_agg(to_jsonb(d)-'clan_id' ORDER BY source_clash_tag,war_key) INTO actual FROM public.cwl_normal_war_details d WHERE clan_id=target;
 IF expected IS DISTINCT FROM actual OR jsonb_array_length(actual)<>240 OR (SELECT count(*) FROM public.cwl_normal_war_details WHERE clan_id=target AND source_clash_tag='#PYG')<>120 THEN RAISE EXCEPTION 'Large restore report contents differ'; END IF;
 RAISE NOTICE 'PASS: 240 reports and historical tags restored byte-for-byte in JSONB';
END;
$check$;
ROLLBACK;
