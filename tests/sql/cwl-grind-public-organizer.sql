BEGIN;
DO $test$
DECLARE c uuid:='f4490000-0000-4000-8000-000000000002'; p uuid:='f4490000-0000-4000-8000-000000000004'; result jsonb; projection jsonb; at_time timestamptz:=now();
BEGIN
 result:='{"title":"Organizer fixture","start":"2026-01-01","end":"2026-01-31","rules":[{"metric":"donations","minimum":100}],"decisions":{"#G9QL":{"organizer":true,"note":"never-publish-private-note"},"#Q9QL":{"excluded":true},"#8PYL":{"organizer":true},"#9PYL":{"organizer":true}},"rows":[{"tag":"#G9QL","name":"Organizer","status":"excluded","checks":[{"metric":"donations","minimum":100,"value":150,"status":"met"}]},{"tag":"#Q9QL","name":"Excluded","status":"excluded","checks":[]},{"tag":"#8PYL","name":"Inconsistent","status":"qualified","checks":[]},{"tag":"#9PYL","name":"In pool","status":"excluded","checks":[]},{"tag":"#2G9Q","name":"Unknown","status":"unknown","checks":[]}],"pool":[{"tag":"#8PYL","name":"Inconsistent","tickets":2},{"tag":"#9PYL","name":"In pool","tickets":1}]}'::jsonb;
 projection:=private.cwl_grind_public_payload(p,c,'#2PYL',result,at_time);
 IF projection->>'totalTickets'<>'3' OR jsonb_array_length(projection->'participants')<>5
 OR (SELECT x->'organizer' FROM jsonb_array_elements(projection->'participants') x WHERE x->>'name'='Organizer') IS DISTINCT FROM 'true'::jsonb
 OR (SELECT x->>'tickets' FROM jsonb_array_elements(projection->'participants') x WHERE x->>'name'='Organizer') IS DISTINCT FROM '0'
 OR (SELECT x#>>'{checks,0,value}' FROM jsonb_array_elements(projection->'participants') x WHERE x->>'name'='Organizer') IS DISTINCT FROM '150'
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(projection->'participants') x WHERE x->>'name'<>'Organizer' AND x->'organizer' IS DISTINCT FROM 'false'::jsonb)
 OR projection ? 'decisions' OR projection::text LIKE '%never-publish-private-note%' OR projection::text LIKE '%#G9QL%'
 THEN RAISE EXCEPTION 'organizer projection incorrect %',projection; END IF;
END $test$;
ROLLBACK;
