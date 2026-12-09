-- Run after synthetic original and targets exist, BEFORE patch.
SET ROLE authenticated;
SET request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
CREATE TEMP TABLE pre_extension_receipt AS
 SELECT q.r->'snapshot' payload,(q.r->'server_receipt'->>'id')::uuid receipt
 FROM (SELECT public.cwl_issue_owned_backup_witness(ARRAY['11111111-1111-4111-8111-111111111111'::uuid]) r) q;
RESET ROLE;
