BEGIN;
DO $test$
DECLARE c uuid:='f4310000-0000-4000-8000-000000000002'; a uuid:='f4310000-0000-4000-8000-000000000003'; owner uuid:='f4310000-0000-4000-8000-000000000001'; p uuid:='f4310000-0000-4000-8000-000000000004'; result jsonb; projection jsonb; before jsonb; after jsonb;
BEGIN
 INSERT INTO auth.users(id,email) VALUES(owner,'membership-fixture@example.invalid');
 INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES(c,'Membership fixture','#2PYL',owner);
 INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES(c,'#2PYL','#G9QL',now()-interval '5 days',now(),now(),now()-interval '5 days',true),
 (c,'#2PYL','#Q9QL',now()-interval '5 days',now()-interval '2 days',now(),now()-interval '1 day',false);
 result:='{"title":"Membership fixture","start":"2026-01-01","end":"2026-01-31","rules":[{"metric":"donations","minimum":100}],"rows":[{"tag":"#G9QL","name":"Current","status":"unknown","checks":[]},{"tag":"#Q9QL","name":"Former","status":"qualified","checks":[]},{"tag":"#8PYL","name":"Unknown","status":"unknown","checks":[]}],"pool":[{"tag":"#Q9QL","name":"Former","tickets":3}]}'::jsonb;
 projection:=private.cwl_grind_public_payload(p,c,'#2PYL',result,now());
 IF projection->>'totalTickets'<>'3' OR jsonb_array_length(projection->'participants')<>3
 OR (SELECT x->'currentMember' FROM jsonb_array_elements(projection->'participants') x WHERE x->>'name'='Current') IS DISTINCT FROM 'true'::jsonb
 OR (SELECT x->'currentMember' FROM jsonb_array_elements(projection->'participants') x WHERE x->>'name'='Former') IS DISTINCT FROM 'false'::jsonb
 OR (SELECT x->'currentMember' FROM jsonb_array_elements(projection->'participants') x WHERE x->>'name'='Unknown') IS DISTINCT FROM 'null'::jsonb
 THEN RAISE EXCEPTION 'membership projection incorrect';END IF;
 result:=result||jsonb_build_object('official',jsonb_build_object('rows',result->'rows','pool',result->'pool','winner',result#>'{pool,0}','ticket',2,'drawnAt',now()));
 before:=private.cwl_grind_public_payload(p,c,'#2PYL',result,now());
 UPDATE public.cwl_clan_member_tenure SET is_present=true WHERE clan_id=c AND player_tag='#Q9QL';
 after:=private.cwl_grind_public_payload(p,c,'#2PYL',result,now());
 IF before->'official' IS DISTINCT FROM after->'official' OR after->>'totalTickets'<>'3' OR jsonb_array_length(after->'participants')<>3
 OR (SELECT x->'currentMember' FROM jsonb_array_elements(after->'participants') x WHERE x->>'name'='Former') IS DISTINCT FROM 'true'::jsonb
 THEN RAISE EXCEPTION 'membership changed frozen draw';END IF;
END $test$;
ROLLBACK;
