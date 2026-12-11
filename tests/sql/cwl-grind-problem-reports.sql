BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4500000-0000-4000-8000-000000000001','report-owner@example.invalid'),('f4500000-0000-4000-8000-000000000009','report-other@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4500000-0000-4000-8000-000000000002','Report fixture','#2PYL','f4500000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules,decisions)
VALUES('f4500000-0000-4000-8000-000000000003','f4500000-0000-4000-8000-000000000002','#2PYL','Report fixture',current_date,current_date+7,'[{"metric":"donations","minimum":500}]','{}');
INSERT INTO private.cwl_grind_publications(campaign_id,public_id,published,refreshed_at,payload)
VALUES('f4500000-0000-4000-8000-000000000003','f4500000-0000-4000-8000-000000000004',true,now(),'{"participants":[{"id":"000000000000000000000001","name":"Example"}]}');
DO $acl$ BEGIN
 IF has_table_privilege('anon','private.cwl_grind_problem_reports','SELECT') OR has_function_privilege('anon','public.cwl_grind_report_manage(uuid,uuid,text,uuid)','execute') THEN RAISE EXCEPTION 'anonymous read access';END IF;
END $acl$;
SET LOCAL ROLE anon;
DO $test$
DECLARE p uuid:='f4500000-0000-4000-8000-000000000004'; k uuid:=gen_random_uuid(); a jsonb; b jsonb;
BEGIN

 IF public.cwl_grind_report_submit(gen_random_uuid(),k,NULL,'general','Valid report')->>'status'<>'unavailable' THEN RAISE EXCEPTION 'unknown event accepted';END IF;
 IF public.cwl_grind_report_submit(p,k,'000000000000000000000002','general','Valid report')->>'status'<>'invalid' THEN RAISE EXCEPTION 'unknown player accepted';END IF;
 IF public.cwl_grind_report_submit(p,k,NULL,'general','a')->>'status'<>'invalid' THEN RAISE EXCEPTION 'short report accepted';END IF;
 IF public.cwl_grind_report_submit(p,k,NULL,'evil','Valid report')->>'status'<>'invalid' THEN RAISE EXCEPTION 'unknown area accepted';END IF;
 IF public.cwl_grind_report_submit(p,k,NULL,'general',repeat('x',1201))->>'status'<>'invalid' THEN RAISE EXCEPTION 'oversize accepted';END IF;
 a:=public.cwl_grind_report_submit(p,k,'000000000000000000000001','donations','Missing donations <script>');
 b:=public.cwl_grind_report_submit(p,k,'000000000000000000000001','donations','Missing donations <script>');
 IF a->>'status'<>'accepted' OR a IS DISTINCT FROM b OR a ? 'description' OR a ? 'playerName' THEN RAISE EXCEPTION 'bad receipt';END IF;
 IF public.cwl_grind_report_submit(p,k,NULL,'general','Changed content')->>'status'<>'invalid' THEN RAISE EXCEPTION 'request id collision';END IF;
 IF public.cwl_grind_report_submit(p,gen_random_uuid(),'000000000000000000000001','donations','Missing donations <script>') IS DISTINCT FROM a THEN RAISE EXCEPTION 'duplicate not suppressed';END IF;
 PERFORM set_config('test.report_receipt',a->>'receipt',true);
END $test$;
RESET ROLE;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4500000-0000-4000-8000-000000000009"}',true);
SET LOCAL ROLE authenticated;
DO $test$ BEGIN
 BEGIN PERFORM public.cwl_grind_report_manage('f4500000-0000-4000-8000-000000000002','f4500000-0000-4000-8000-000000000003');RAISE EXCEPTION 'outsider allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4500000-0000-4000-8000-000000000001"}',true);
DO $test$
DECLARE c uuid:='f4500000-0000-4000-8000-000000000002'; a uuid:='f4500000-0000-4000-8000-000000000003'; r jsonb; receipt uuid:=current_setting('test.report_receipt')::uuid;
BEGIN
 r:=public.cwl_grind_report_manage(c,a);
 IF jsonb_array_length(r)<>1 OR r#>>'{0,playerName}'<>'Example' OR r#>>'{0,description}'<>'Missing donations <script>' OR r#>>'{0,area}'<>'donations' THEN RAISE EXCEPTION 'owner list incorrect';END IF;
 IF public.cwl_grind_report_manage(c,a,'resolve',receipt)#>>'{0,resolvedAt}' IS NULL THEN RAISE EXCEPTION 'resolve failed';END IF;
 IF public.cwl_grind_report_manage(c,a,'reopen',receipt)#>>'{0,resolvedAt}' IS NOT NULL THEN RAISE EXCEPTION 'reopen failed';END IF;
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$
DECLARE p uuid:='f4500000-0000-4000-8000-000000000004'; i int;
BEGIN
 FOR i IN 1..19 LOOP IF public.cwl_grind_report_submit(p,gen_random_uuid(),NULL,'general','Unique report '||i)->>'status'<>'accepted' THEN RAISE EXCEPTION 'unexpected throttle';END IF; END LOOP;
 IF public.cwl_grind_report_submit(p,gen_random_uuid(),NULL,'general','One more report')->>'status'<>'limited' THEN RAISE EXCEPTION 'missing throttle';END IF;
 IF public.cwl_grind_report_submit(p,gen_random_uuid(),NULL,'general','Unique report 1')->>'status'<>'accepted' THEN RAISE EXCEPTION 'duplicate retry blocked by throttle';END IF;
END $test$;
RESET ROLE;
UPDATE private.cwl_grind_publications SET published=false WHERE campaign_id='f4500000-0000-4000-8000-000000000003';
SET LOCAL ROLE anon;
DO $test$ BEGIN
 IF public.cwl_grind_report_submit('f4500000-0000-4000-8000-000000000004',gen_random_uuid(),NULL,'general','Valid report')->>'status'<>'unavailable' THEN RAISE EXCEPTION 'withdrawn link accepted';END IF;
END $test$;
RESET ROLE;
ROLLBACK;
