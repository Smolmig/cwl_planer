BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4190000-0000-4000-8000-000000000001','preset-owner@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4190000-0000-4000-8000-000000000002','Preset fixture','#2PYL','f4190000-0000-4000-8000-000000000001');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4190000-0000-4000-8000-000000000001"}',true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f4190000-0000-4000-8000-000000000002'; metric text; r jsonb; blocked boolean;
 d date:=(statement_timestamp() AT TIME ZONE 'Europe/Vienna')::date+1;
BEGIN
 FOREACH metric IN ARRAY ARRAY['capitalGold','raidAttacks'] LOOP
  blocked:=false;
  BEGIN
   PERFORM public.cwl_activity_manage(c,'create',gen_random_uuid(),NULL,'Rejected new raid goal',d,d+28,
    jsonb_build_array(jsonb_build_object('metric',metric,'minimum',5)),'{}');
  EXCEPTION WHEN OTHERS THEN
   IF SQLERRM<>'legacy_raid_goal' THEN RAISE;END IF;
   blocked:=true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'legacy raid goal accepted %',metric;END IF;
 END LOOP;
 r:=public.cwl_activity_manage(c,'create',gen_random_uuid(),NULL,'Valid donation goal',d,d+28,'[{"metric":"donations","minimum":3600}]','{}');
 IF r->>'title'<>'Valid donation goal' THEN RAISE EXCEPTION 'ordinary goals broken';END IF;
END
$test$;
RESET ROLE;
ROLLBACK;
