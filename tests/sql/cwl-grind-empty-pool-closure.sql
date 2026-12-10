BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4360000-0000-4000-8000-000000000001','closure-owner@example.invalid'),('f4360000-0000-4000-8000-000000000009','closure-other@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4360000-0000-4000-8000-000000000001"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4360000-0000-4000-8000-000000000002','Closure fixture','#2PYL','f4360000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES('f4360000-0000-4000-8000-000000000002','#2PYL','#G9QL',now()-interval '5 days',now(),now(),now()-interval '5 days',true);
INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules)
 SELECT 'f4360000-0000-4000-8000-000000000003','f4360000-0000-4000-8000-000000000002','#2PYL','Closure ended',
 ((now()-interval '3 days') AT TIME ZONE 'Europe/Vienna')::date,((now()-interval '1 day') AT TIME ZONE 'Europe/Vienna')::date,
 now()-interval '3 days',now()-interval '1 day','[{"metric":"donations","minimum":100}]';
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4360000-0000-4000-8000-000000000002'; a uuid:='f4360000-0000-4000-8000-000000000003'; r jsonb; o jsonb; p uuid; snapshot jsonb;
BEGIN
 r:=public.cwl_activity_manage(c,'read',a);
 IF r->>'unknown'<>'1' THEN RAISE EXCEPTION 'expected unresolved participant %',r;END IF;
 BEGIN PERFORM public.cwl_activity_manage(c,'close_empty',a,1,p_witness=>r->>'witness');RAISE EXCEPTION 'unresolved closure accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'activity_empty_not_ready' THEN RAISE;END IF;END;
 r:=public.cwl_activity_manage(c,'save',a,1,'Closure ended',(r->>'start')::date,(r->>'end')::date,r->'rules','{"#G9QL":{"resolution":"exclude","note":"Fixture reviewed"}}');
 IF r->>'unknown'<>'0' OR jsonb_array_length(r->'pool')<>0 THEN RAISE EXCEPTION 'expected resolved empty pool %',r;END IF;
 p:=(public.cwl_grind_publication_manage(c,a,'publish')->>'publicId')::uuid;
 BEGIN PERFORM public.cwl_activity_manage(c,'close_empty',a,2,p_witness=>'wrong');RAISE EXCEPTION 'stale evidence accepted';EXCEPTION WHEN serialization_failure THEN NULL;END;
 o:=public.cwl_activity_manage(c,'close_empty',a,2,p_witness=>r->>'witness');
 IF o->>'closedAt' IS NULL OR o->>'revision'<>'3' OR o->'official'<>'null'::jsonb THEN RAISE EXCEPTION 'closure receipt invalid';END IF;
 snapshot:=public.cwl_grind_public_read(p);
 IF snapshot->>'closedAt' IS NULL OR snapshot->>'totalTickets'<>'0' OR snapshot->'official'<>'null'::jsonb OR snapshot ? 'witness' THEN RAISE EXCEPTION 'public closure invalid %',snapshot;END IF;
 IF public.cwl_activity_manage(c,'read',a) IS DISTINCT FROM o OR public.cwl_activity_manage(c,'close_empty',a,2,p_witness=>r->>'witness') IS DISTINCT FROM o THEN RAISE EXCEPTION 'closure retry changed result';END IF;
 BEGIN PERFORM public.cwl_activity_manage(c,'draw',a,3,p_witness=>r->>'witness');RAISE EXCEPTION 'closed draw accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'activity_already_closed' THEN RAISE;END IF;END;
 BEGIN PERFORM public.cwl_activity_manage(c,'delete',a,3);RAISE EXCEPTION 'closed delete accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'activity_already_drawn' THEN RAISE;END IF;END;
 BEGIN PERFORM public.cwl_activity_manage(c,'save',a,3,'Changed',(r->>'start')::date,(r->>'end')::date,r->'rules','{}');RAISE EXCEPTION 'closed save accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'activity_already_closed' THEN RAISE;END IF;END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"f4360000-0000-4000-8000-000000000009"}',true);
 BEGIN PERFORM public.cwl_activity_manage(c,'close_empty',a,3,p_witness=>r->>'witness');RAISE EXCEPTION 'outsider allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $test$;
RESET ROLE;
ROLLBACK;
