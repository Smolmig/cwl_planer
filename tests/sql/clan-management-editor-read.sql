-- Run on a throwaway database with all migrations applied. Rolls back.
BEGIN;
INSERT INTO auth.users(id) VALUES
 ('00000000-0000-0000-0000-0000000000a1'),('00000000-0000-0000-0000-0000000000a2'),
 ('00000000-0000-0000-0000-0000000000a3'),('00000000-0000-0000-0000-0000000000a4');
SELECT set_config('test.uid','00000000-0000-0000-0000-0000000000a1',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id)
 VALUES('10000000-0000-0000-0000-000000000001','T','#2PYL','00000000-0000-0000-0000-0000000000a1');
INSERT INTO public.cwl_clan_memberships(clan_id,user_id,role) VALUES
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a2','editor'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a3','viewer');
INSERT INTO public.cwl_clan_management_rules(clan_id) VALUES('10000000-0000-0000-0000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('10000000-0000-0000-0000-000000000001','#2PYL','#2PYQ',now(),now(),now(),now(),true),
  ('10000000-0000-0000-0000-000000000001','#2PYL','#2PYR',now(),now(),now(),now(),true);
INSERT INTO public.cwl_clan_review_decisions(clan_id,source_clash_tag,player_tag,review_kind,disposition,evidence_fingerprint)
 VALUES('10000000-0000-0000-0000-000000000001','#2PYL','#2PYQ','loyalty','acknowledged','x1');
SET LOCAL ROLE authenticated;
DO $$
DECLARE who record; n int;
BEGIN
 FOR who IN SELECT * FROM (VALUES ('a1',1,1),('a2',1,0),('a3',0,0),('a4',0,0)) v(u,reads,writes) LOOP
  PERFORM set_config('test.uid','00000000-0000-0000-0000-0000000000'||who.u,true);
  SELECT count(*) INTO n FROM public.cwl_clan_management_rules;
  ASSERT n=who.reads, who.u||' rules read';
  SELECT count(*) INTO n FROM public.cwl_clan_review_decisions;
  ASSERT n=who.reads, who.u||' decisions read';
  UPDATE public.cwl_clan_management_rules SET revision=revision+1;
  GET DIAGNOSTICS n=ROW_COUNT; ASSERT n=who.writes, who.u||' rules write';
  UPDATE public.cwl_clan_review_decisions SET revision=revision+1;
  GET DIAGNOSTICS n=ROW_COUNT; ASSERT n=who.writes, who.u||' decisions write';
  PERFORM * FROM public.cwl_promotion_attack_evidence('10000000-0000-0000-0000-000000000001',14);
  PERFORM * FROM public.cwl_clan_loyalty_evidence('10000000-0000-0000-0000-000000000001','#2PYL',30);
 END LOOP;
 -- The vice cannot create a decision either.
 PERFORM set_config('test.uid','00000000-0000-0000-0000-0000000000a2',true);
 BEGIN
  INSERT INTO public.cwl_clan_review_decisions(clan_id,source_clash_tag,player_tag,review_kind,disposition,evidence_fingerprint)
   VALUES('10000000-0000-0000-0000-000000000001','#2PYL','#2PYR','loyalty','acknowledged','x2');
  RAISE 'editor insert must fail';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
SELECT 'clan-management-editor-read OK' AS result;
ROLLBACK;
