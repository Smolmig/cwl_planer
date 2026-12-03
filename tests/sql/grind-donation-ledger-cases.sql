-- Synthetic persistence test through real service-only RPC.
SET ROLE service_role;
DO $test$
BEGIN
 IF public.cwl_capture_grind_donations('11111111-1111-4111-8111-111111111111','#PYP','2026-11-15 00:00+01','2026-11-15 00:00+01','[{"tag":"#P2P","donations":4500}]')<>'disabled' THEN RAISE EXCEPTION 'Default gate enabled'; END IF;
END;
$test$;
RESET ROLE;
UPDATE private.cwl_grind_donation_release SET enabled=true;
SET ROLE service_role;
DO $test$
DECLARE c uuid:='11111111-1111-4111-8111-111111111111'; t timestamptz:='2026-11-15 00:00+01'; r text;
BEGIN
 IF public.cwl_capture_grind_donations(c,'#PYP',t,t,'[{"tag":"#P2P","donations":4500},{"tag":"#P2Y","donations":0}]')<>'captured' THEN RAISE EXCEPTION 'Baseline failed'; END IF;
 PERFORM public.cwl_capture_grind_donations(c,'#PYP',t+interval '30 min',t+interval '30 min','[{"tag":"#P2P","donations":5300},{"tag":"#P2Y","donations":0}]');
 IF public.cwl_capture_grind_donations(c,'#PYP',t+interval '30 min',t+interval '30 min','[{"tag":"#P2P","donations":5300}]')<>'stale' THEN RAISE EXCEPTION 'Replay changed roster'; END IF;
 PERFORM public.cwl_capture_grind_donations(c,'#PYP',t+interval '1 hour',t+interval '1 hour','[{"tag":"#P2Y","donations":0}]');
 PERFORM public.cwl_capture_grind_donations(c,'#PYP',t+interval '90 min',t+interval '90 min','[{"tag":"#P2P","donations":400},{"tag":"#P2Y","donations":0}]');
 -- Unverified rejoin 400 is baseline only. Subsequent +100 counts.
 PERFORM public.cwl_capture_grind_donations(c,'#PYP',t+interval '2 hours',t+interval '2 hours','[{"tag":"#P2P","donations":500},{"tag":"#P2Y","donations":0}]');
 PERFORM public.cwl_capture_grind_donations(c,'#PYP',t+interval '150 min',t+interval '150 min','[{"tag":"#P2P","donations":0},{"tag":"#P2Y","donations":0}]');
 PERFORM public.cwl_capture_grind_donations(c,'#PYP',t+interval '3 hours',t+interval '3 hours','[{"tag":"#P2P","donations":100},{"tag":"#P2Y","donations":0}]');
 PERFORM public.cwl_capture_grind_donations(c,'#PYP',t+interval '210 min',t+interval '210 min','[{"tag":"#P2Y","donations":0}]');
 -- Same Clash tag under a different tenant starts its own baseline.
 PERFORM public.cwl_capture_grind_donations('22222222-2222-4222-8222-222222222222','#PYP',t,t,'[{"tag":"#P2P","donations":9000}]');
 BEGIN PERFORM public.cwl_capture_grind_donations(c,'#PYQ',t,t,'[{"tag":"#P2P","donations":1}]');RAISE EXCEPTION 'Wrong tag accepted';EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.cwl_capture_grind_donations(c,'#PYP',t+interval '4 hours',t+interval '4 hours','[{"tag":"#P2P","donations":100},{"tag":"#P2P","donations":200}]');RAISE EXCEPTION 'Duplicate accepted';EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN UPDATE public.cwl_grind_donation_events SET amount=99999;RAISE EXCEPTION 'Service direct mutation accepted';EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$test$;
RESET ROLE;
DO $test$
BEGIN
 IF (SELECT amount FROM private.cwl_grind_donation_totals('11111111-1111-4111-8111-111111111111','#PYP','2026-11-15','2026-11-15') WHERE player_tag='#P2P')<>1000 THEN RAISE EXCEPTION 'Unverified reset progress wrong'; END IF;
 IF (SELECT count(*) FROM public.cwl_grind_donation_events WHERE player_tag='#P2Y')<>1 THEN RAISE EXCEPTION 'Unchanged poll journal growth'; END IF;
END;
$test$;
-- Synthetic operator-confirmed semantic flag, NOT actual API proof.
UPDATE private.cwl_grind_donation_release SET rejoin_reset_verified=true;
SET ROLE service_role;
DO $test$
DECLARE c uuid:='11111111-1111-4111-8111-111111111111';t timestamptz:='2026-11-15 04:00+01';
BEGIN
 PERFORM public.cwl_capture_grind_donations(c,'#PYP',t,t,'[{"tag":"#P2P","donations":400},{"tag":"#P2Y","donations":0}]');
 PERFORM public.cwl_capture_grind_donations(c,'#PYP',t+interval '30 min',t+interval '30 min','[{"tag":"#P2P","donations":2000},{"tag":"#P2Y","donations":0}]');
END;
$test$;
RESET ROLE;
DO $test$
DECLARE c uuid:='11111111-1111-4111-8111-111111111111';
BEGIN
 IF (SELECT amount FROM private.cwl_grind_donation_totals(c,'#PYP','2026-11-15','2026-11-15') WHERE player_tag='#P2P')<>3000
 OR (SELECT amount FROM private.cwl_grind_donation_totals('22222222-2222-4222-8222-222222222222','#PYP','2026-11-15','2026-11-15') WHERE player_tag='#P2P')<>0
 OR (SELECT count(*) FROM public.cwl_grind_donation_events WHERE clan_id=c AND reason='verified_rejoin' AND amount=400)<>1
 THEN RAISE EXCEPTION 'Persistent progress or tenant separation wrong'; END IF;
 IF has_table_privilege('authenticated','public.cwl_grind_donation_events','SELECT')
 OR has_table_privilege('service_role','public.cwl_grind_donation_checkpoints','UPDATE')
 OR has_table_privilege('service_role','private.cwl_grind_donation_release','UPDATE')
 OR has_function_privilege('authenticated','public.cwl_capture_grind_donations(uuid,text,timestamptz,timestamptz,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected grants'; END IF;
 RAISE NOTICE 'PASS: 3000 persisted donations, repeat/reset/rejoin, same-tag tenant isolation, no unchanged event growth, gated service RPC';
END;
$test$;
UPDATE private.cwl_grind_donation_release SET enabled=false,rejoin_reset_verified=false;
