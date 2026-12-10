BEGIN;
DO $test$
DECLARE c uuid:='f4350000-0000-4000-8000-000000000002'; owner uuid:='f4350000-0000-4000-8000-000000000001'; p uuid:='f4350000-0000-4000-8000-000000000004'; result jsonb; projection jsonb; before jsonb; after jsonb; at_time timestamptz:=now();
BEGIN
 INSERT INTO auth.users(id,email) VALUES(owner,'membership-delay@example.invalid');
 INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES(c,'Membership fixture','#2PYL',owner);
 INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present,observed_visits)
 VALUES(c,'#2PYL','#G9QL',now()-interval '6 days',now(),now(),now()-interval '6 days',true,1),
 (c,'#2PYL','#Q9QL',now()-interval '6 days',now()-interval '4 days',now(),now()-interval '4 days',false,1),
 (c,'#2PYL','#8PYL',now()-interval '6 days',now()-interval '1 day',now(),now()-interval '1 day',false,1),
 (c,'#2PYL','#9PYL',now()-interval '6 days',now()-interval '5 days',now()-interval '4 hours',now()-interval '5 days',false,1);
 INSERT INTO public.cwl_clan_absence_observations(clan_id,source_clash_tag,player_tag,prior_visit_number,leave_observed_at,last_absent_observed_at,observed_absent_snapshots,current_streak_seconds,max_streak_seconds)
 VALUES(c,'#2PYL','#Q9QL',1,now()-interval '4 days',now(),200,259200,259200),
 (c,'#2PYL','#8PYL',1,now()-interval '1 day',now(),40,86400,86400),
 (c,'#2PYL','#9PYL',1,now()-interval '5 days',now()-interval '4 hours',200,259200,259200);
 result:='{"title":"Membership fixture","start":"2026-01-01","end":"2026-01-31","rules":[{"metric":"donations","minimum":100}],"rows":[{"tag":"#G9QL","name":"Current","status":"unknown","checks":[]},{"tag":"#Q9QL","name":"Former","status":"qualified","checks":[]},{"tag":"#8PYL","name":"Recent","status":"unknown","checks":[]},{"tag":"#9PYL","name":"Stale","status":"unknown","checks":[]},{"tag":"#2G9Q","name":"Unknown","status":"unknown","checks":[]}],"pool":[{"tag":"#Q9QL","name":"Former","tickets":3}]}'::jsonb;
 projection:=private.cwl_grind_public_payload(p,c,'#2PYL',result,at_time);
 IF projection->>'totalTickets'<>'3' OR jsonb_array_length(projection->'participants')<>5
 OR (SELECT x->'awayLong' FROM jsonb_array_elements(projection->'participants') x WHERE x->>'name'='Current') IS DISTINCT FROM 'false'::jsonb
 OR (SELECT x->'awayLong' FROM jsonb_array_elements(projection->'participants') x WHERE x->>'name'='Former') IS DISTINCT FROM 'true'::jsonb
 OR (SELECT x->'awayLong' FROM jsonb_array_elements(projection->'participants') x WHERE x->>'name'='Recent') IS DISTINCT FROM 'false'::jsonb
 OR (SELECT x->'awayLong' FROM jsonb_array_elements(projection->'participants') x WHERE x->>'name'='Stale') IS DISTINCT FROM 'null'::jsonb
 OR (SELECT x->'awayLong' FROM jsonb_array_elements(projection->'participants') x WHERE x->>'name'='Unknown') IS DISTINCT FROM 'null'::jsonb
 THEN RAISE EXCEPTION 'delayed membership projection incorrect %',projection;END IF;
 result:=result||jsonb_build_object('official',jsonb_build_object('rows',result->'rows','pool',result->'pool','winner',result#>'{pool,0}','ticket',2,'drawnAt',now()));
 before:=private.cwl_grind_public_payload(p,c,'#2PYL',result,at_time);
 -- Use fixture replacement, not the collector-only tenure update trigger.
 DELETE FROM public.cwl_clan_member_tenure WHERE clan_id=c AND player_tag='#Q9QL';
 INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present,observed_visits)
 VALUES(c,'#2PYL','#Q9QL',now()-interval '6 days',now(),now(),now(),true,2);
 after:=private.cwl_grind_public_payload(p,c,'#2PYL',result,at_time);
 IF before->'official' IS DISTINCT FROM after->'official' OR after->>'totalTickets'<>'3' OR jsonb_array_length(after->'participants')<>5
 OR (SELECT x->'awayLong' FROM jsonb_array_elements(after->'participants') x WHERE x->>'name'='Former') IS DISTINCT FROM 'false'::jsonb
 THEN RAISE EXCEPTION 'return changed frozen draw';END IF;
END $test$;
ROLLBACK;
