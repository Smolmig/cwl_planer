BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4520000-0000-4000-8000-000000000001','retention-fixture@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4520000-0000-4000-8000-000000000002','Retention fixture','#2PYL','f4520000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules,decisions)
SELECT ('f4520000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,
 'f4520000-0000-4000-8000-000000000002','#2PYL','Retention fixture '||i,
 current_date-70, current_date+days,'[{"metric":"donations","minimum":500}]','{}'
FROM (VALUES (3,-45),(4,-20),(5,7)) v(i,days);
INSERT INTO private.cwl_grind_problem_reports(id,campaign_id,request_id,created_at,area,description,public_refreshed_at,resolved_at)
SELECT ('f4520000-0000-4000-8001-'||lpad(i::text,12,'0'))::uuid,
 ('f4520000-0000-4000-8000-'||lpad(c::text,12,'0'))::uuid,
 gen_random_uuid(),now()-age*interval '1 day','general','Fixture report '||i,now()-age*interval '1 day',
 CASE WHEN resolved_age IS NOT NULL THEN now()-resolved_age*interval '1 day' END
FROM (VALUES (1,3,44,10),(2,3,44,NULL),(3,3,2,NULL),(4,3,44,2),(5,4,19,10),(6,4,19,NULL),(7,5,40,10),(8,5,40,NULL)) v(i,c,age,resolved_age);
DO $test$
DECLARE r jsonb;
BEGIN
 IF has_function_privilege('anon','private.cwl_grind_report_retention(boolean,timestamptz)','execute')
 OR has_function_privilege('authenticated','private.cwl_grind_report_retention(boolean,timestamptz)','execute')
 OR has_function_privilege('service_role','private.cwl_grind_report_retention(boolean,timestamptz)','execute')
 THEN RAISE EXCEPTION 'retention executor exposed'; END IF;
 r:=private.cwl_grind_report_retention();
 IF r->>'mode'<>'preview' OR r->>'eligibleBefore'<>'3' OR r->>'deleted'<>'0' THEN RAISE EXCEPTION 'preview wrong %',r; END IF;
 IF (SELECT count(*) FROM private.cwl_grind_problem_reports)<>8 THEN RAISE EXCEPTION 'preview mutated rows';END IF;
 r:=private.cwl_grind_report_retention(true);
 IF r->>'deleted'<>'3' THEN RAISE EXCEPTION 'cleanup wrong %',r; END IF;
 IF EXISTS(SELECT 1 FROM private.cwl_grind_problem_reports WHERE id IN ('f4520000-0000-4000-8001-000000000001','f4520000-0000-4000-8001-000000000002','f4520000-0000-4000-8001-000000000005'))
 OR (SELECT count(*) FROM private.cwl_grind_problem_reports)<>5 THEN RAISE EXCEPTION 'wrong rows removed'; END IF;
 IF (SELECT count(*) FROM public.cwl_activity_campaigns WHERE clan_id='f4520000-0000-4000-8000-000000000002')<>3 THEN RAISE EXCEPTION 'event changed';END IF;
 IF private.cwl_grind_report_retention(true)->>'deleted'<>'0' THEN RAISE EXCEPTION 'non-idempotent cleanup'; END IF;
END $test$;
ROLLBACK;
