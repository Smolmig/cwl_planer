BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4290000-0000-4000-8000-000000000001','roster-owner@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4290000-0000-4000-8000-000000000002','Roster fixture','#2PYL','f4290000-0000-4000-8000-000000000001'),('f4290000-0000-4000-8000-000000000003','Inactive fixture','#8PYL','f4290000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules,decisions)
 SELECT v.id::uuid,'f4290000-0000-4000-8000-000000000002','#2PYL','Active fixture',(now() AT TIME ZONE 'Europe/Vienna')::date-1,(now() AT TIME ZONE 'Europe/Vienna')::date+1,'[{"metric":"donations","minimum":1}]','{}'
 FROM (VALUES('f4290000-0000-4000-8000-000000000004'),('f4290000-0000-4000-8000-000000000005')) v(id);
UPDATE private.cwl_grind_battle_control SET enabled=true WHERE singleton;
SET LOCAL ROLE service_role;
DO $test$ BEGIN IF EXISTS(SELECT 1 FROM public.cwl_grind_fast_roster_scopes()) THEN RAISE EXCEPTION 'fast roster enabled by default';END IF; IF public.cwl_observe_clan_roster_evidence_at('f4290000-0000-4000-8000-000000000002','#2PYL','[{"tag":"#G9QL","role":"member","donations":99}]',clock_timestamp(),true)<>0 THEN RAISE EXCEPTION 'disabled fast writer accepted';END IF; END $test$;
RESET ROLE;
UPDATE private.cwl_grind_battle_control SET fast_roster_enabled=true WHERE singleton;
SET LOCAL ROLE service_role;
DO $test$
DECLARE c uuid:='f4290000-0000-4000-8000-000000000002'; inactive uuid:='f4290000-0000-4000-8000-000000000003'; old timestamptz:=clock_timestamp(); m jsonb:='[{"tag":"#G9QL","role":"member","donations":10}]'; n integer;
BEGIN
 IF (SELECT count(*) FROM public.cwl_grind_fast_roster_scopes() WHERE clan_id=c)<>1 OR EXISTS(SELECT 1 FROM public.cwl_grind_fast_roster_scopes() WHERE clan_id=inactive) THEN RAISE EXCEPTION 'scope mismatch';END IF;
 IF public.cwl_observe_clan_roster_evidence_at(inactive,'#8PYL',m,old,true)<>0 THEN RAISE EXCEPTION 'inactive write';END IF;
 IF public.cwl_observe_clan_roster_evidence_at(c,'#2PYL',m,old,true)<>1 THEN RAISE EXCEPTION 'first sample failed';END IF;
 IF public.cwl_observe_clan_roster_evidence_at(c,'#2PYL','[{"tag":"#G9QL","role":"member","donations":99}]',old,false)<>0 THEN RAISE EXCEPTION 'stale normal sample accepted';END IF;
 IF (SELECT last_donations FROM public.cwl_clan_member_tenure WHERE clan_id=c AND player_tag='#G9QL')<>10 THEN RAISE EXCEPTION 'stale sample changed counter';END IF;
 IF EXISTS(SELECT 1 FROM public.cwl_grind_fast_roster_scopes() WHERE clan_id=c) THEN RAISE EXCEPTION 'redundant scope after fresh sample';END IF;
 IF public.cwl_observe_clan_roster_evidence_at(c,'#2PYL','[{"tag":"#G9QL","role":"member","donations":99}]',clock_timestamp(),true)<>0 THEN RAISE EXCEPTION 'redundant fast sample accepted';END IF;
 IF public.cwl_observe_clan_roster_evidence_at(c,'#2PYL','[{"tag":"#G9QL","role":"member","donations":15}]',clock_timestamp(),false)<>1 THEN RAISE EXCEPTION 'new normal sample failed';END IF;
 IF (SELECT last_donations FROM public.cwl_clan_member_tenure WHERE clan_id=c AND player_tag='#G9QL')<>15 THEN RAISE EXCEPTION 'counter missing';END IF;
 IF (SELECT count(*) FROM private.cwl_grind_battle_roster_points WHERE clan_id=c AND player_tag='#G9QL')<2 THEN RAISE EXCEPTION 'battle brackets missing';END IF;
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF has_column_privilege('service_role','private.cwl_grind_battle_control','fast_roster_enabled','UPDATE') THEN RAISE EXCEPTION 'collector can enable itself';END IF;
 IF has_function_privilege('anon','public.cwl_grind_fast_roster_scopes()','execute') OR has_function_privilege('authenticated','public.cwl_observe_clan_roster_evidence_at(uuid,text,jsonb,timestamptz,boolean)','execute') THEN RAISE EXCEPTION 'public grant';END IF;
END $test$;
ROLLBACK;
