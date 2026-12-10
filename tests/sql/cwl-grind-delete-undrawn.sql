BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4270000-0000-4000-8000-000000000001','delete-owner@example.invalid'),('f4270000-0000-4000-8000-000000000009','delete-other@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4270000-0000-4000-8000-000000000001"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4270000-0000-4000-8000-000000000002','Delete fixture','#2PYL','f4270000-0000-4000-8000-000000000001'),('f4270000-0000-4000-8000-000000000008','Other fixture','#8PYL','f4270000-0000-4000-8000-000000000009');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('f4270000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '5 days',now(),now(),now()-interval '5 days',true);
INSERT INTO public.cwl_clan_donation_observations(clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start)
 VALUES('f4270000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '2 days',1000,now()-interval '2 days 30 minutes');
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules,decisions)
 SELECT v.id::uuid,'f4270000-0000-4000-8000-000000000002','#2PYL',v.title,(now() AT TIME ZONE 'Europe/Vienna')::date-4,(now() AT TIME ZONE 'Europe/Vienna')::date+v.until,'[{"metric":"donations","minimum":500}]','{}'
 FROM (VALUES('f4270000-0000-4000-8000-000000000003','Active',2),('f4270000-0000-4000-8000-000000000004','Drawn',-1),('f4270000-0000-4000-8000-000000000005','Other undrawn',-1)) v(id,title,until);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4270000-0000-4000-8000-000000000002'; a uuid:='f4270000-0000-4000-8000-000000000003'; b uuid:='f4270000-0000-4000-8000-000000000004'; p uuid; r jsonb; drawn jsonb;
BEGIN
 IF public.cwl_activity_manage(c,'capabilities')->>'deleteAvailable'<>'true' THEN RAISE EXCEPTION 'missing capability';END IF;
 p:=(public.cwl_grind_publication_manage(c,a,'publish')->>'publicId')::uuid;
 IF public.cwl_grind_public_read(p) IS NULL THEN RAISE EXCEPTION 'publication missing';END IF;
 BEGIN PERFORM public.cwl_activity_manage(c,'delete',a,0);RAISE EXCEPTION 'stale delete';EXCEPTION WHEN serialization_failure THEN NULL;END;
 BEGIN PERFORM public.cwl_activity_manage('f4270000-0000-4000-8000-000000000008','delete',a,1);RAISE EXCEPTION 'wrong clan';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4270000-0000-4000-8000-000000000009"}',true);
 BEGIN PERFORM public.cwl_activity_manage(c,'delete',a,1);RAISE EXCEPTION 'outsider delete';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4270000-0000-4000-8000-000000000001"}',true);
 r:=public.cwl_activity_manage(c,'read',b);
 drawn:=public.cwl_activity_manage(c,'draw',b,1,p_witness=>r->>'witness');
 BEGIN PERFORM public.cwl_activity_manage(c,'delete',b,(drawn->>'revision')::bigint);RAISE EXCEPTION 'drawn deleted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'activity_already_drawn' THEN RAISE;END IF;END;
 IF public.cwl_activity_manage(c,'read',b)->'official' IS DISTINCT FROM drawn->'official' THEN RAISE EXCEPTION 'receipt changed';END IF;
 r:=public.cwl_activity_manage(c,'delete',a,1);
 IF r->>'deleted'<>'true' OR r->>'id'<>a::text OR public.cwl_grind_public_read(p) IS NOT NULL THEN RAISE EXCEPTION 'deletion/link mismatch';END IF;
 IF jsonb_array_length(public.cwl_activity_manage(c,'list'))<>2 THEN RAISE EXCEPTION 'other campaigns lost';END IF;
 PERFORM set_config('test.deleted_grind_public_id',p::text,true);
END $test$;
RESET ROLE;
DO $test$
BEGIN
 IF EXISTS(SELECT 1 FROM private.cwl_grind_publications WHERE campaign_id='f4270000-0000-4000-8000-000000000003') THEN RAISE EXCEPTION 'publication retained';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.cwl_clan_donation_observations WHERE clan_id='f4270000-0000-4000-8000-000000000002' AND positive_delta=1000) THEN RAISE EXCEPTION 'shared evidence lost';END IF;
 IF has_function_privilege('anon','public.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean)','execute') THEN RAISE EXCEPTION 'anon delete capability';END IF;
END $test$;
SET LOCAL ROLE anon;
DO $test$ BEGIN IF public.cwl_grind_public_read(current_setting('test.deleted_grind_public_id')::uuid) IS NOT NULL THEN RAISE EXCEPTION 'revoked token readable';END IF;END $test$;
RESET ROLE;
ROLLBACK;
