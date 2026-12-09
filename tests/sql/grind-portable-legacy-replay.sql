SET ROLE authenticated;
SET request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
DO $test$
DECLARE p jsonb;w uuid;v jsonb;r jsonb;t uuid:='88888888-8888-4888-8888-888888888888';
BEGIN
 SELECT payload,receipt INTO p,w FROM pre_extension_receipt;
 IF (p#>'{clans,0,tables,cwl_clan_donation_observations,0}') ? 'interval_start' THEN RAISE EXCEPTION 'not legacy';END IF;
 v:=public.cwl_restore_witnessed_pristine_clan(w,p,t,1,NULL,false,NULL);
 r:=public.cwl_restore_witnessed_pristine_clan(w,p,t,1,v->>'target_fingerprint',true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN');
 IF r->>'applied'<>'true' OR NOT EXISTS(SELECT 1 FROM public.cwl_clan_donation_observations WHERE clan_id=t AND interval_start IS NULL) THEN RAISE EXCEPTION 'legacy replay failed';END IF;
END
$test$;
RESET ROLE;
