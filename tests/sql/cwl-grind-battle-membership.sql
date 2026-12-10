BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4170000-0000-4000-8000-000000000021','battle-roster@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
 ('f4170000-0000-4000-8000-000000000022','Points one','#2PYL','f4170000-0000-4000-8000-000000000021'),
 ('f4170000-0000-4000-8000-000000000023','Points two','#8PYL','f4170000-0000-4000-8000-000000000021');
INSERT INTO public.cwl_activity_campaigns(clan_id,clan_tag,title,start_date,end_date,rules)
SELECT 'f4170000-0000-4000-8000-000000000022','#2PYL','membership fixture',
 (statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date-2,
 (statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date+1,'[{"metric":"rankedAttacks","minimum":5}]';
UPDATE private.cwl_grind_battle_control SET enabled=true;
SET LOCAL ROLE service_role;
DO $test$
DECLARE c uuid:='f4170000-0000-4000-8000-000000000022'; other uuid:='f4170000-0000-4000-8000-000000000023';
 t timestamptz:=date_trunc('second',clock_timestamp())-interval '12 hours';p text:='#G9QL';
BEGIN
 INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES(c,'#2PYL',p,t,t,t,t,true),(other,'#8PYL',p,t,t,t,t,true);
 UPDATE public.cwl_clan_member_tenure SET last_observed_at=t+interval '1 hour',last_present_at=t+interval '1 hour'
 WHERE clan_id=c;
 UPDATE public.cwl_clan_member_tenure SET last_observed_at=t+interval '2 hours',state_changed_at=t+interval '2 hours',is_present=false WHERE clan_id=c;
 UPDATE public.cwl_clan_member_tenure SET last_observed_at=t+interval '3 hours' WHERE clan_id=c;
 UPDATE public.cwl_clan_member_tenure SET last_observed_at=t+interval '4 hours',last_present_at=t+interval '4 hours',
 state_changed_at=t+interval '4 hours',is_present=true,observed_visits=2 WHERE clan_id=c;
 UPDATE public.cwl_clan_member_tenure SET last_observed_at=t+interval '5 hours',last_present_at=t+interval '5 hours' WHERE clan_id=c;
 UPDATE public.cwl_clan_member_tenure SET last_observed_at=t+interval '9 hours',last_present_at=t+interval '9 hours' WHERE clan_id=c;
 UPDATE public.cwl_clan_member_tenure SET last_observed_at=t+interval '9 hours' WHERE clan_id=c;
 IF (SELECT count(*) FROM private.cwl_grind_battle_roster_points WHERE clan_id=c)<>7 THEN RAISE EXCEPTION 'point history or duplicate mismatch';END IF;
 IF EXISTS(SELECT 1 FROM private.cwl_grind_battle_roster_points WHERE clan_id=other) THEN RAISE EXCEPTION 'unrelated clan captured';END IF;
 IF private.cwl_grind_battle_membership_at(c,'#2PYL',p,t+interval '30 minutes')<>'bracketed_present'
 OR private.cwl_grind_battle_membership_at(c,'#2PYL',p,t+interval '90 minutes')<>'transition'
 OR private.cwl_grind_battle_membership_at(c,'#2PYL',p,t+interval '150 minutes')<>'bracketed_absent'
 OR private.cwl_grind_battle_membership_at(c,'#2PYL',p,t+interval '210 minutes')<>'transition'
 OR private.cwl_grind_battle_membership_at(c,'#2PYL',p,t+interval '270 minutes')<>'bracketed_present'
 OR private.cwl_grind_battle_membership_at(c,'#2PYL',p,t+interval '7 hours')<>'gap'
 OR private.cwl_grind_battle_membership_at(c,'#2PYL',p,t-interval '1 second')<>'unobserved'
 OR private.cwl_grind_battle_membership_at(c,'#2PYL',p,t+interval '10 hours')<>'unobserved'
 OR private.cwl_grind_battle_membership_at(other,'#8PYL',p,t+interval '30 minutes')<>'unobserved'
 THEN RAISE EXCEPTION 'membership classification mismatch';END IF;
 PERFORM private.cwl_record_grind_battle_evidence(c,'#2PYL',p,jsonb_build_array(
  jsonb_build_object('playerTag',p,'timestamp',to_char((t+interval '30 minutes') AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'mode','RANKED','stars',3,'destruction',100,'opponentTag',null),
  jsonb_build_object('playerTag',p,'timestamp',to_char((t+interval '150 minutes') AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'mode','RANKED','stars',2,'destruction',75,'opponentTag',null)
 ));
 IF (SELECT count(*) FROM private.cwl_grind_battle_membership_review(c,'#2PYL',p,t,t+interval '4 hours') WHERE scope_status='bracketed_present')<>1
 OR (SELECT count(*) FROM private.cwl_grind_battle_membership_review(c,'#2PYL',p,t,t+interval '4 hours') WHERE scope_status='bracketed_absent')<>1
 THEN RAISE EXCEPTION 'review mismatch';END IF;
 INSERT INTO private.cwl_grind_battle_roster_points VALUES(c,'#2PYL',p,t+interval '1 hour',false,1);
 IF private.cwl_grind_battle_membership_at(c,'#2PYL',p,t+interval '30 minutes')<>'conflict' THEN RAISE EXCEPTION 'conflict ignored';END IF;
 IF has_table_privilege('authenticated','private.cwl_grind_battle_roster_points','SELECT')
 OR has_table_privilege('anon','private.cwl_grind_battle_roster_points','SELECT')
 OR has_table_privilege('service_role','private.cwl_grind_battle_roster_points','UPDATE')
 OR has_function_privilege('authenticated','private.cwl_grind_battle_membership_at(uuid,text,text,timestamptz)','execute')
 THEN RAISE EXCEPTION 'point privileges';END IF;
END
$test$;
RESET ROLE;
ROLLBACK;
