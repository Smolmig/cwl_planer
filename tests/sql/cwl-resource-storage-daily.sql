BEGIN;
DO $test$
DECLARE d date:=(clock_timestamp() AT TIME ZONE 'UTC')::date; r jsonb;
BEGIN
 IF private.cwl_resource_storage_status(299999999,500000000)<>'normal' OR
 private.cwl_resource_storage_status(300000000,500000000)<>'watch' OR
 private.cwl_resource_storage_status(400000000,500000000)<>'warning' OR
 private.cwl_resource_storage_status(450000000,500000000)<>'critical' OR
 private.cwl_resource_storage_status(1,0)<>'unknown' THEN RAISE EXCEPTION 'threshold mismatch';END IF;
 INSERT INTO private.cwl_resource_storage_daily SELECT d-n,now()-n*interval '1 day',100,10,500000000 FROM generate_series(1,100) n;
 r:=private.cwl_sample_storage_health();
 IF (r->>'databaseBytes')::bigint<=0 OR (r->>'cronBytes')::bigint<0 OR r->>'assumedLimitBytes'<>'500000000' THEN RAISE EXCEPTION 'missing sample';END IF;
 PERFORM private.cwl_sample_storage_health();
 IF (SELECT count(*) FROM private.cwl_resource_storage_daily)<>90 OR (SELECT min(sampled_day) FROM private.cwl_resource_storage_daily)<>d-89 THEN RAISE EXCEPTION 'retention mismatch';END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) x(role) WHERE
 has_table_privilege(x.role,'private.cwl_resource_storage_daily','SELECT') OR has_table_privilege(x.role,'private.cwl_resource_storage_daily','INSERT') OR
 has_function_privilege(x.role,'private.cwl_sample_storage_health()','EXECUTE')) THEN RAISE EXCEPTION 'sample exposed';END IF;
END
$test$;
ROLLBACK;
