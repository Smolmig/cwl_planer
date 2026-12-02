-- Isolated fixture, after applying the reviewed candidate. Real worker bodies,
-- fake receipt/export dependencies; this tests the gate, not complete restores.
DO $test$
DECLARE
 target uuid:='00000000-0000-4000-8000-000000000001';
 other uuid:='00000000-0000-4000-8000-000000000002';
 receipt uuid:='00000000-0000-4000-8000-000000000098';
 actor uuid:='00000000-0000-4000-8000-000000000099';
 source_one jsonb:='{"clans":[{"source_clan_id":"00000000-0000-4000-8000-000000000011","clash_tag":"#PYP"}]}';
 source_multi jsonb:='{"clans":[{"source_clan_id":"00000000-0000-4000-8000-000000000011","clash_tag":"#PYP"},{"source_clan_id":"00000000-0000-4000-8000-000000000012","clash_tag":"#PYP"}]}';
 t text;
 apply boolean;
 multi boolean;
 blocked boolean;
 cases integer:=0;
BEGIN
 PERFORM set_config('fixture.actor',actor::text,true);
 FOREACH t IN ARRAY ARRAY['cwl_goldpass_raffles','cwl_activity_campaigns','cwl_activity_member_marks','cwl_activity_account_links','cwl_strategic_assignments','cwl_strategic_recompute_claims','cwl_normal_war_details','cwl_grind_donation_checkpoints','cwl_grind_donation_events'] LOOP
  EXECUTE format('INSERT INTO public.%I VALUES ($1)',t) USING target;
  FOREACH apply IN ARRAY ARRAY[false,true] LOOP
   FOREACH multi IN ARRAY ARRAY[false,true] LOOP
    blocked:=false;
    BEGIN
     IF multi THEN
      PERFORM private.cwl_restore_witnessed_multi_member_worker(receipt,source_multi,0,ARRAY[target,other],target,1,repeat('a',64),apply,'RESTORE_ORIGINAL_TO_EMPTY_CLAN');
     ELSE
      PERFORM private.cwl_restore_witnessed_pristine_clan_worker(receipt,source_one,target,1,repeat('a',64),apply,'RESTORE_ORIGINAL_TO_EMPTY_CLAN');
     END IF;
    EXCEPTION WHEN serialization_failure THEN
     IF SQLERRM<>'Replacement clan already contains raffle, member metadata or strategic planning data' THEN RAISE; END IF;
     blocked:=true;
    END;
    IF NOT blocked THEN RAISE EXCEPTION 'Missing guard: %, apply %, multi %',t,apply,multi; END IF;
    cases:=cases+1;
   END LOOP;
  END LOOP;
  EXECUTE format('DELETE FROM public.%I WHERE clan_id=$1',t) USING target;
  EXECUTE format('INSERT INTO public.%I VALUES ($1)',t) USING other;
 END LOOP;
 -- A clean target must pass the guard even if another clan has all nine data types.
 FOREACH apply IN ARRAY ARRAY[false,true] LOOP
  FOREACH multi IN ARRAY ARRAY[false,true] LOOP
   blocked:=false;
   BEGIN
    IF multi THEN
     PERFORM private.cwl_restore_witnessed_multi_member_worker(receipt,source_multi,0,ARRAY[target,other],target,1,repeat('a',64),apply,'RESTORE_ORIGINAL_TO_EMPTY_CLAN');
    ELSE
     PERFORM private.cwl_restore_witnessed_pristine_clan_worker(receipt,source_one,target,1,repeat('a',64),apply,'RESTORE_ORIGINAL_TO_EMPTY_CLAN');
    END IF;
   EXCEPTION WHEN raise_exception THEN
    IF SQLERRM<>'fixture passed new guard; stop before legacy restore' THEN RAISE; END IF;
    blocked:=true;
   END;
   IF NOT blocked THEN RAISE EXCEPTION 'Clean target did not reach sentinel'; END IF;
   cases:=cases+1;
  END LOOP;
 END LOOP;
 -- Non-owner cannot inspect the target occupancy or start a restore.
 PERFORM set_config('fixture.actor','00000000-0000-4000-8000-000000000077',true);
 blocked:=false;
 BEGIN
  PERFORM private.cwl_restore_witnessed_pristine_clan_worker(receipt,source_one,target,1,NULL,false,NULL);
 EXCEPTION WHEN insufficient_privilege THEN blocked:=true;
 END;
 IF NOT blocked THEN RAISE EXCEPTION 'Foreign target accepted'; END IF;
 IF cases<>40 THEN RAISE EXCEPTION 'Unexpected case count %',cases; END IF;
 RAISE NOTICE '40 feature-guard cases and one foreign-owner case passed';
END;
$test$;
