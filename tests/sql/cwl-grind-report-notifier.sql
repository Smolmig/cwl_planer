BEGIN;
-- Supabase's non-superuser role creator has ADMIN but not SET by default.
-- Grant the fixture runner SET only inside this rolled-back test transaction.
GRANT cwl_grind_report_notifier TO CURRENT_USER WITH SET TRUE;
DO $test$
BEGIN
 IF has_function_privilege('anon','cwl_report_notify.has_open_reports()','execute')
 OR has_function_privilege('authenticated','cwl_report_notify.has_open_reports()','execute')
 OR has_function_privilege('service_role','cwl_report_notify.has_open_reports()','execute')
 OR has_table_privilege('cwl_grind_report_notifier','private.cwl_grind_problem_reports','SELECT')
 OR NOT has_function_privilege('cwl_grind_report_notifier','cwl_report_notify.has_open_reports()','execute')
 THEN RAISE EXCEPTION 'notification privilege mismatch'; END IF;
END $test$;
SET LOCAL ROLE cwl_grind_report_notifier;
DO $test$ BEGIN
 IF cwl_report_notify.has_open_reports() THEN RAISE EXCEPTION 'empty fixture should be false'; END IF;
END $test$;
RESET ROLE;
INSERT INTO auth.users(id,email) VALUES('f4530000-0000-4000-8000-000000000001','notify-fixture@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4530000-0000-4000-8000-000000000002','Notify fixture','#2PYL','f4530000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules,decisions)
VALUES('f4530000-0000-4000-8000-000000000003','f4530000-0000-4000-8000-000000000002','#2PYL','Notify fixture',current_date,current_date+7,'[{"metric":"donations","minimum":500}]','{}');
INSERT INTO private.cwl_grind_problem_reports(campaign_id,request_id,area,description,public_refreshed_at)
VALUES('f4530000-0000-4000-8000-000000000003',gen_random_uuid(),'general','Private fixture text',now());
SET LOCAL ROLE cwl_grind_report_notifier;
DO $test$ BEGIN
 IF NOT cwl_report_notify.has_open_reports() THEN RAISE EXCEPTION 'open report not detected'; END IF;
 BEGIN PERFORM description FROM private.cwl_grind_problem_reports; RAISE EXCEPTION 'private content readable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
UPDATE private.cwl_grind_problem_reports SET resolved_at=now() WHERE campaign_id='f4530000-0000-4000-8000-000000000003';
SET LOCAL ROLE cwl_grind_report_notifier;
DO $test$ BEGIN
 IF cwl_report_notify.has_open_reports() THEN RAISE EXCEPTION 'resolved report triggered notification'; END IF;
END $test$;
RESET ROLE;
ROLLBACK;
