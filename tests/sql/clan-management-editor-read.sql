-- Run by clan-management-editor-read.sh on a disposable database. Rolls back.
-- a1 owner A, a2 vice A (viewer in B), a3 viewer A, a4 stranger, a5 owner B.
BEGIN;
INSERT INTO auth.users(id) VALUES ('00000000-0000-0000-0000-0000000000a1'),('00000000-0000-0000-0000-0000000000a2'),('00000000-0000-0000-0000-0000000000a3'),('00000000-0000-0000-0000-0000000000a4'),('00000000-0000-0000-0000-0000000000a5');
SELECT set_config('test.uid','00000000-0000-0000-0000-0000000000a1',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('10000000-0000-0000-0000-000000000001','T','#2PYL','00000000-0000-0000-0000-0000000000a1');
INSERT INTO public.cwl_clan_management_rules(clan_id) VALUES('10000000-0000-0000-0000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('10000000-0000-0000-0000-000000000001','#2PYL','#2PYQ',now(),now(),now(),now(),true),('10000000-0000-0000-0000-000000000001','#2PYL','#2PYR',now(),now(),now(),now(),true);
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta)
 VALUES('10000000-0000-0000-0000-000000000001','#2PYL','#2PYQ',now()-interval '1 hour',7);
INSERT INTO public.cwl_clan_absence_observations(clan_id,source_clash_tag,player_tag,prior_visit_number,leave_observed_at,last_absent_observed_at)
 VALUES('10000000-0000-0000-0000-000000000001','#2PYL','#2PYQ',1,now()-interval '2 days',now()-interval '1 day');
INSERT INTO public.cwl_clan_review_decisions(clan_id,source_clash_tag,player_tag,review_kind,disposition,evidence_fingerprint)
 VALUES('10000000-0000-0000-0000-000000000001','#2PYL','#2PYQ','loyalty','acknowledged','x1');
INSERT INTO public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,source,finalized)
 VALUES('10000000-0000-0000-0000-000000000001','normal:test','normal',now()-interval '1 day',5,'api',true);
INSERT INTO public.cwl_stat_attacks(clan_id,war_key,attacker_tag,attack_order,stars,destruction)
 VALUES('10000000-0000-0000-0000-000000000001','normal:test','#2PYQ',1,3,100);
INSERT INTO public.cwl_clan_cw_missed_decisions(clan_id,source_clash_tag,war_key,player_tag,decision,actor_id)
 VALUES('10000000-0000-0000-0000-000000000001','#2PYL','normal:test','#2PYQ','excused','00000000-0000-0000-0000-0000000000a1');
SELECT set_config('test.uid','00000000-0000-0000-0000-0000000000a5',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('20000000-0000-0000-0000-000000000002','T','#2PYC','00000000-0000-0000-0000-0000000000a5');
INSERT INTO public.cwl_clan_management_rules(clan_id) VALUES('20000000-0000-0000-0000-000000000002');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('20000000-0000-0000-0000-000000000002','#2PYC','#2PYQ',now(),now(),now(),now(),true),('20000000-0000-0000-0000-000000000002','#2PYC','#2PYR',now(),now(),now(),now(),true);
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta)
 VALUES('20000000-0000-0000-0000-000000000002','#2PYC','#2PYQ',now()-interval '1 hour',7);
INSERT INTO public.cwl_clan_absence_observations(clan_id,source_clash_tag,player_tag,prior_visit_number,leave_observed_at,last_absent_observed_at)
 VALUES('20000000-0000-0000-0000-000000000002','#2PYC','#2PYQ',1,now()-interval '2 days',now()-interval '1 day');
INSERT INTO public.cwl_clan_review_decisions(clan_id,source_clash_tag,player_tag,review_kind,disposition,evidence_fingerprint)
 VALUES('20000000-0000-0000-0000-000000000002','#2PYC','#2PYQ','loyalty','acknowledged','x1');
INSERT INTO public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,source,finalized)
 VALUES('20000000-0000-0000-0000-000000000002','normal:test','normal',now()-interval '1 day',5,'api',true);
INSERT INTO public.cwl_stat_attacks(clan_id,war_key,attacker_tag,attack_order,stars,destruction)
 VALUES('20000000-0000-0000-0000-000000000002','normal:test','#2PYQ',1,3,100);
INSERT INTO public.cwl_clan_cw_missed_decisions(clan_id,source_clash_tag,war_key,player_tag,decision,actor_id)
 VALUES('20000000-0000-0000-0000-000000000002','#2PYC','normal:test','#2PYQ','excused','00000000-0000-0000-0000-0000000000a5');
INSERT INTO public.cwl_clan_memberships(clan_id,user_id,role) VALUES
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a2','editor'),('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a3','viewer'),('20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000a2','viewer');
SET LOCAL ROLE authenticated;
DO $$
DECLARE who record; c record; t text; n int; expected int;
BEGIN
 FOR who IN SELECT * FROM (VALUES ('a1',true,false,true),('a2',true,false,false),('a3',false,false,false),('a4',false,false,false),('a5',false,true,true)) v(u,read_a,read_b,owner) LOOP
  PERFORM set_config('test.uid','00000000-0000-0000-0000-0000000000'||who.u,true);
  FOR c IN SELECT * FROM (VALUES ('10000000-0000-0000-0000-000000000001'::uuid,'#2PYL',who.read_a),('20000000-0000-0000-0000-000000000002'::uuid,'#2PYC',who.read_b)) x(id,tag,may) LOOP
   FOREACH t IN ARRAY ARRAY['cwl_clan_member_tenure','cwl_clan_management_rules','cwl_clan_donation_observations','cwl_clan_absence_observations','cwl_clan_review_decisions','cwl_clan_cw_missed_decisions'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE clan_id=$1',t) INTO n USING c.id;
    ASSERT (n>0)=c.may, who.u||' '||t||' '||c.tag||' read';
   END LOOP;
   SELECT coalesce(sum(attack_count),0) INTO n FROM public.cwl_promotion_attack_evidence(c.id,14);
   expected:=CASE WHEN c.may THEN 1 ELSE 0 END;
   ASSERT n=expected, who.u||' '||c.tag||' attack evidence';
   SELECT coalesce(sum(observed_positive_donations),0) INTO n FROM public.cwl_clan_loyalty_evidence(c.id,c.tag,30);
   ASSERT n=7*expected, who.u||' '||c.tag||' loyalty evidence';
   -- Only the leader of that clan changes rules or decisions.
   UPDATE public.cwl_clan_management_rules SET revision=revision+1 WHERE clan_id=c.id;
   GET DIAGNOSTICS n=ROW_COUNT; ASSERT n=(who.owner AND c.may)::int, who.u||' '||c.tag||' rules write';
   UPDATE public.cwl_clan_review_decisions SET revision=revision+1 WHERE clan_id=c.id;
   GET DIAGNOSTICS n=ROW_COUNT; ASSERT n=(who.owner AND c.may)::int, who.u||' '||c.tag||' decision write';
  END LOOP;
 END LOOP;
 PERFORM set_config('test.uid','00000000-0000-0000-0000-0000000000a2',true);
 BEGIN
  INSERT INTO public.cwl_clan_review_decisions(clan_id,source_clash_tag,player_tag,review_kind,disposition,evidence_fingerprint)
   VALUES('10000000-0000-0000-0000-000000000001','#2PYL','#2PYR','loyalty','acknowledged','x2');
  RAISE 'editor decision insert must fail';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  INSERT INTO public.cwl_clan_cw_missed_decisions(clan_id,source_clash_tag,war_key,player_tag,decision)
   VALUES('10000000-0000-0000-0000-000000000001','#2PYL','normal:test','#2PYQ','reopened');
  RAISE 'editor CW decision insert must fail';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
SELECT 'clan-management-editor-read OK' AS result;
ROLLBACK;
