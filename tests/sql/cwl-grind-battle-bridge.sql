BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4170000-0000-4000-8000-000000000041','battle-bridge@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4170000-0000-4000-8000-000000000042','Battle bridge','#2PYL','f4170000-0000-4000-8000-000000000041');
INSERT INTO public.cwl_activity_campaigns(clan_id,clan_tag,title,start_date,end_date,rules)
SELECT 'f4170000-0000-4000-8000-000000000042','#2PYL','Event',(now() AT TIME ZONE 'Europe/Vienna')::date-1,(now() AT TIME ZONE 'Europe/Vienna')::date+1,'[{"metric":"donations","minimum":1}]';
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
VALUES ('f4170000-0000-4000-8000-000000000042','#2PYL','#G9QL',now()-interval '2 hours',now(),now(),now()-interval '2 hours',true);
SET LOCAL ROLE service_role;
DO $test$ BEGIN
 IF public.cwl_grind_battle_claim()->>'claimed'<>'false' THEN RAISE EXCEPTION 'disabled bridge';END IF;
 IF public.cwl_grind_battle_record(gen_random_uuid(),'f4170000-0000-4000-8000-000000000042','#2PYL','#G9QL','[]','clean')->>'skipped'<>'lease_unavailable' THEN RAISE EXCEPTION 'unleased write';END IF;
END $test$;
RESET ROLE;
UPDATE private.cwl_grind_battle_control SET enabled=true;
SET LOCAL ROLE service_role;
DO $test$
DECLARE c uuid:='f4170000-0000-4000-8000-000000000042'; tok uuid; scopes jsonb; blocked boolean:=false;
BEGIN
 tok:=(public.cwl_grind_battle_claim()->>'token')::uuid;
 scopes:=public.cwl_grind_battle_scopes(tok);
 IF jsonb_array_length(scopes)<>1 OR scopes#>>'{0,player_tag}'<>'#G9QL' THEN RAISE EXCEPTION 'scope bridge';END IF;
 BEGIN PERFORM public.cwl_grind_battle_scopes(gen_random_uuid());EXCEPTION WHEN insufficient_privilege THEN blocked:=true;END;
 IF NOT blocked THEN RAISE EXCEPTION 'wrong lease read';END IF;
 IF public.cwl_grind_battle_record(tok,c,'#2PYL','#G9QL','[]','clean')->>'inserted'<>'0' THEN RAISE EXCEPTION 'empty successful poll';END IF;
 IF NOT EXISTS(SELECT 1 FROM private.cwl_grind_battle_poll_status WHERE clan_id=c AND last_quality='clean') THEN RAISE EXCEPTION 'missing status';END IF;
 IF NOT public.cwl_grind_battle_finish(tok,'#G9QL') THEN RAISE EXCEPTION 'finish bridge';END IF;
 IF public.cwl_grind_battle_record(tok,c,'#2PYL','#G9QL','[]','clean')->>'skipped'<>'lease_unavailable' THEN RAISE EXCEPTION 'reused lease';END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON p.pronamespace=n.oid WHERE n.nspname='public' AND p.proname IN ('cwl_grind_battle_claim','cwl_grind_battle_finish','cwl_grind_battle_scopes','cwl_grind_battle_record') AND (has_function_privilege('anon',p.oid,'execute') OR has_function_privilege('authenticated',p.oid,'execute'))) THEN RAISE EXCEPTION 'bridge exposed';END IF;
END $test$;
RESET ROLE;
ROLLBACK;
