BEGIN;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f3550000-0000-4000-8000-000000000011"}',true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE c uuid:='f3550000-0000-4000-8000-000000000012';campaign_id uuid:='f3550000-0000-4000-8000-000000000014';r jsonb;o jsonb;stored jsonb;
BEGIN
 SELECT official INTO stored FROM public.cwl_activity_campaigns WHERE cwl_activity_campaigns.id=campaign_id;
 r:=public.cwl_activity_manage(c,'read',campaign_id);
 IF stored IS NULL OR r->'official' IS DISTINCT FROM stored OR stored#>>'{winner,tag}' IS DISTINCT FROM '#Q9QL'
  OR stored#>>'{pool,0,tickets}' IS DISTINCT FROM '4' OR (stored->>'ticket')::int NOT BETWEEN 0 AND 3
  OR NOT (r->'rules' @> '[{"metric":"qualificationPolicy","minimum":{"requiredCategories":[],"minimumOptionalCategories":1}}]'::jsonb)
 THEN RAISE EXCEPTION 'restored weighted draw or policy differs';END IF;
 o:=public.cwl_activity_manage(c,'draw',campaign_id,2,p_witness=>stored->>'witness');
 IF o->'official' IS DISTINCT FROM stored THEN RAISE EXCEPTION 'restore replay generated a new outcome';END IF;
END
$test$;
RESET ROLE;
ROLLBACK;
