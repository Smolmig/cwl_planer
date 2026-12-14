-- Run only against the disposable localhost database constructed by CI.
-- This fixture invokes no draw, real publication RPC, or delivery confirmation.
-- A synthetic cached publication is inserted and rolled back to test name continuity.
\set ON_ERROR_STOP on
CREATE TEMP TABLE grind_name_original AS
 SELECT pg_get_functiondef(oid) body, proacl::text acl, proowner, prosecdef, proconfig
 FROM pg_proc WHERE oid='private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)'::regprocedure;
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('f4310000-0000-4000-8000-000000000001','name-fixture-owner@example.invalid'),
 ('f4310000-0000-4000-8000-000000000009','name-fixture-other@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
 ('f4310000-0000-4000-8000-000000000002','Name fixture','#2PYL','f4310000-0000-4000-8000-000000000001'),
 ('f4310000-0000-4000-8000-000000000008','Foreign fixture','#2QPR','f4310000-0000-4000-8000-000000000009');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules,decisions)
 VALUES ('f4310000-0000-4000-8000-000000000004','f4310000-0000-4000-8000-000000000002','#2PYL','Synthetic name fixture',
 (now() AT TIME ZONE 'Europe/Vienna')::date-2,(now() AT TIME ZONE 'Europe/Vienna')::date+1,'[{"metric":"donations","minimum":500}]','{}');
INSERT INTO public.cwl_profile_snapshots(clan_id,revision,created_at,profile_json) VALUES
 ('f4310000-0000-4000-8000-000000000002',1,now()-interval '2 hours','{"cwlLive":{"clanTag":"#2PYL"},"members":[{"playerTag":"#G9QL","name":"Earlier"}]}'),
 ('f4310000-0000-4000-8000-000000000002',2,now()-interval '1 hour','{"cwlLive":{"clanTag":"#2PYL"},"members":[{"playerTag":"#G9QL","name":"Verified name","note":"private-marker"}]}'),
 ('f4310000-0000-4000-8000-000000000008',1,now()-interval '1 minute','{"cwlLive":{"clanTag":"#2PYL"},"members":[{"playerTag":"#G9QL","name":"Foreign name"}]}'),
 ('f4310000-0000-4000-8000-000000000002',3,now()-interval '2 minutes','{"cwlLive":{"clanTag":"#2QPR"},"members":[{"playerTag":"#G9QL","name":"Wrong clan tag"}]}'),
 ('f4310000-0000-4000-8000-000000000002',4,now()+interval '1 minute','{"cwlLive":{"clanTag":"#2PYL"},"members":[{"playerTag":"#G9QL","name":"Future name"}]}');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present,observed_visits)
 VALUES('f4310000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '5 days',now()-interval '1 hour',now(),now()-interval '30 minutes',false,1);
INSERT INTO public.cwl_clan_absence_observations(clan_id,source_clash_tag,player_tag,prior_visit_number,leave_observed_at,last_absent_observed_at)
 VALUES('f4310000-0000-4000-8000-000000000002','#2PYL','#G9QL',1,now()-interval '30 minutes',now());
CREATE TEMP TABLE grind_name_input AS
 SELECT 'f4310000-0000-4000-8000-000000000003'::uuid pub,
 'f4310000-0000-4000-8000-000000000002'::uuid clan,
 '{"id":"f4310000-0000-4000-8000-000000000004","title":"Synthetic fixture","rows":[{"tag":"#G9QL","name":"#G9QL","status":"qualified","qualification":{"baseTickets":5},"checks":[]}],"pool":[{"tag":"#G9QL","tickets":5}],"rules":[]}'::jsonb input;
CREATE TEMP TABLE grind_name_before AS
 SELECT private.cwl_grind_public_payload(pub,clan,'#2PYL',input,now()) payload FROM grind_name_input;
\ir ../../supabase/experimental/grind-event-names.sql
\ir ../../supabase/experimental/grind-event-names.sql
DO $test$
DECLARE p jsonb; old jsonb; old_participant jsonb; new_participant jsonb; args record; refreshed jsonb;
BEGIN
 SELECT * INTO args FROM grind_name_input;
 SELECT payload INTO old FROM grind_name_before;
 p:=private.cwl_grind_public_payload(args.pub,args.clan,'#2PYL',args.input,now());
 old_participant:=old->'participants'->0;
 new_participant:=p->'participants'->0;
 IF new_participant->>'name' IS DISTINCT FROM 'Verified name' OR new_participant->>'away' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'historical identity or verified absence not projected';END IF;
 IF (new_participant - ARRAY['name','away']) IS DISTINCT FROM (old_participant - ARRAY['name','away'])
 OR (p-'participants') IS DISTINCT FROM (old-'participants')
 THEN RAISE EXCEPTION 'unrelated progress, ticket or receipt changed';END IF;
 IF p::text LIKE '%private-marker%' OR p::text LIKE '%Foreign name%' OR p::text LIKE '%Future name%'
 THEN RAISE EXCEPTION 'private or foreign evidence leaked';END IF;
 refreshed:=private.cwl_grind_public_payload(args.pub,args.clan,'#2PYL',jsonb_set(args.input,'{rows,0,name}','"Current name"'::jsonb),now());
 IF refreshed#>>'{participants,0,name}' IS DISTINCT FROM 'Current name' THEN RAISE EXCEPTION 'current name must win';END IF;
 refreshed:=private.cwl_grind_public_payload(args.pub,args.clan,'#2PYL',args.input,now()+interval '4 hours');
 IF refreshed#>>'{participants,0,away}' IS NOT NULL THEN RAISE EXCEPTION 'stale absence displayed';END IF;

 -- Once a name has been published, ordinary snapshot rotation must not erase it.
 INSERT INTO private.cwl_grind_publications(campaign_id,public_id,published,refreshed_at,payload)
 VALUES ((args.input->>'id')::uuid,args.pub,true,now(),p);
 INSERT INTO public.cwl_profile_snapshots(clan_id,revision,created_at,profile_json) VALUES
 (args.clan,5,now(),'{"cwlLive":{"clanTag":"#2PYL"},"members":[{"playerTag":"#G9QL","name":"Ambiguous A"},{"playerTag":"#G9QL","name":"Ambiguous B"}]}');
 refreshed:=private.cwl_grind_public_payload(args.pub,args.clan,'#2PYL',args.input,now());
 IF refreshed#>>'{participants,0,name}' IS DISTINCT FROM 'Name nicht erfasst' THEN RAISE EXCEPTION 'cached name hid ambiguous evidence';END IF;
 DELETE FROM public.cwl_profile_snapshots WHERE clan_id=args.clan AND revision IN (1,2,5);
 refreshed:=private.cwl_grind_public_payload(args.pub,args.clan,'#2PYL',args.input,now());
 IF refreshed IS DISTINCT FROM p THEN RAISE EXCEPTION 'snapshot rotation changed the verified public projection';END IF;
 refreshed:=private.cwl_grind_public_payload(gen_random_uuid(),args.clan,'#2PYL',args.input,now());
 IF refreshed#>>'{participants,0,name}' IS DISTINCT FROM 'Name nicht erfasst' THEN RAISE EXCEPTION 'cached name escaped public-link scope';END IF;
 UPDATE private.cwl_grind_publications SET published=false WHERE campaign_id=(args.input->>'id')::uuid;
 refreshed:=private.cwl_grind_public_payload(args.pub,args.clan,'#2PYL',args.input,now());
 IF refreshed#>>'{participants,0,name}' IS DISTINCT FROM 'Name nicht erfasst' THEN RAISE EXCEPTION 'withdrawn cache reused';END IF;
 IF has_function_privilege('anon','private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)','execute')
 OR has_function_privilege('authenticated','private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)','execute')
 OR has_function_privilege('service_role','private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)','execute')
 OR has_table_privilege('anon','public.cwl_profile_snapshots','select')
 THEN RAISE EXCEPTION 'unexpected projection or snapshot access';END IF;
 IF EXISTS (SELECT 1 FROM grind_name_original o JOIN pg_proc f ON f.oid='private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)'::regprocedure
 WHERE o.acl IS DISTINCT FROM f.proacl::text OR o.proowner IS DISTINCT FROM f.proowner OR o.prosecdef IS DISTINCT FROM f.prosecdef OR o.proconfig IS DISTINCT FROM f.proconfig)
 THEN RAISE EXCEPTION 'function security attributes changed';END IF;
END $test$;
ROLLBACK;
DO $test$ BEGIN
 IF EXISTS (SELECT 1 FROM grind_name_original o JOIN pg_proc f ON f.oid='private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)'::regprocedure
 WHERE o.body IS DISTINCT FROM pg_get_functiondef(f.oid) OR o.acl IS DISTINCT FROM f.proacl::text OR o.proowner IS DISTINCT FROM f.proowner OR o.prosecdef IS DISTINCT FROM f.prosecdef OR o.proconfig IS DISTINCT FROM f.proconfig)
 THEN RAISE EXCEPTION 'rollback did not restore original function';END IF;
 IF EXISTS (SELECT 1 FROM public.cwl_clans WHERE id='f4310000-0000-4000-8000-000000000002') THEN RAISE EXCEPTION 'fixture survived rollback';END IF;
END $test$;
DROP TABLE grind_name_original;
