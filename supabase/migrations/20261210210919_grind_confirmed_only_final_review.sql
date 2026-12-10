-- Installed 2026-12-10; portable schema statements. Production guards executed around migration.
BEGIN;
-- Explicit owner fallback only. Never automatically exclude unknown players.
-- Require an existing positive pool, elapsed grace period, exact current
-- revision/witness, and explicit confirmation. No draw or frozen result.
CREATE TABLE private.cwl_grind_confirmed_reviews (
 campaign_id uuid NOT NULL REFERENCES public.cwl_activity_campaigns(id) ON DELETE CASCADE,
 prior_revision bigint NOT NULL, resulting_revision bigint NOT NULL,
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(), reviewed_by uuid NOT NULL,
 prior_witness text NOT NULL, affected jsonb NOT NULL CHECK(jsonb_typeof(affected)='array' AND jsonb_array_length(affected)>0),
 PRIMARY KEY(campaign_id,prior_revision),CHECK(resulting_revision=prior_revision+1)
);
ALTER TABLE private.cwl_grind_confirmed_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_confirmed_reviews FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.cwl_grind_confirmed_review(p_clan uuid,p_id uuid,p_revision bigint,p_witness text,p_confirm boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $review$
DECLARE actor uuid:=auth.uid(); own text; c public.cwl_activity_campaigns%rowtype;
 r jsonb; out_result jsonb; p jsonb; changes jsonb:='[]'; next_decisions jsonb; previous jsonb; updated jsonb; tag text; reason text;
 excluded_count integer:=0; bonus_count integer:=0;
BEGIN
 SELECT clash_tag INTO own FROM public.cwl_clans WHERE id=p_clan AND owner_user_id=actor FOR SHARE;
 IF actor IS NULL OR NOT FOUND THEN RAISE EXCEPTION 'activity_owner_only' USING ERRCODE='42501';END IF;
 SELECT * INTO c FROM public.cwl_activity_campaigns WHERE id=p_id AND clan_id=p_clan AND clan_tag=own FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'activity_not_found' USING ERRCODE='42501';END IF;
 IF p_confirm IS DISTINCT FROM true OR c.start_at IS NULL OR c.official IS NOT NULL OR c.empty_closure IS NOT NULL
 OR now()<c.end_at+interval '30 minutes' THEN RAISE EXCEPTION 'confirmed_review_not_ready';END IF;
 IF p_revision IS DISTINCT FROM c.revision THEN RAISE EXCEPTION 'activity_revision_conflict' USING ERRCODE='40001';END IF;
 r:=private.cwl_activity_manage_internal(actor,p_clan,'read',c.id);
 IF p_witness IS NULL OR p_witness IS DISTINCT FROM r->>'witness' THEN RAISE EXCEPTION 'activity_evidence_changed' USING ERRCODE='40001';END IF;
 -- Explicitly prohibit a mass exclusion when no ticket is evidenced.
 IF jsonb_typeof(r->'pool') IS DISTINCT FROM 'array' OR jsonb_array_length(r->'pool')=0
 OR jsonb_array_length(r->'rows')>500
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r->'rows') row
   WHERE row->>'status'='qualified' AND coalesce(row#>>'{decision,resolution}','')<>'qualify'
   AND coalesce(row#>>'{qualification,reviewedQualification}','false')<>'true'
   AND EXISTS(SELECT 1 FROM jsonb_array_elements(r->'pool') entry WHERE entry->>'tag'=row->>'tag'))
 THEN RAISE EXCEPTION 'confirmed_review_not_ready';END IF;
 next_decisions:=c.decisions;
 FOR p IN SELECT value FROM jsonb_array_elements(r->'rows') WHERE value->>'status'='unknown' OR (value->>'status'='qualified' AND value#>>'{qualification,bonusPending}'='true') LOOP
  tag:=p->>'tag'; previous:=coalesce(next_decisions->tag,'{}'::jsonb);
  IF p->>'status'='unknown' THEN
   reason:='Abschlussprüfung: Teilnahme nicht ausreichend belegt.';
   updated:=previous||jsonb_build_object('resolution','exclude','note',coalesce(nullif(trim(previous->>'note'),''),reason));
   excluded_count:=excluded_count+1;
  ELSE
   reason:='Abschlussprüfung: Nur bestätigte Bonuslose übernommen.';
   updated:=previous||jsonb_build_object('bonusConfirmedOnly',true,'note',coalesce(nullif(trim(previous->>'note'),''),reason));
   bonus_count:=bonus_count+1;
  END IF;
  next_decisions:=jsonb_set(next_decisions,ARRAY[tag],updated,true);
  changes:=changes||jsonb_build_array(jsonb_build_object('tag',tag,'reason',reason,'before',previous,'after',updated));
 END LOOP;
 IF jsonb_array_length(changes)=0 THEN RAISE EXCEPTION 'confirmed_review_not_ready';END IF;
 out_result:=private.cwl_activity_manage_internal(actor,p_clan,'save',c.id,c.revision,c.title,c.start_date,c.end_date,c.rules,next_decisions);
 IF (out_result->>'revision')::bigint IS DISTINCT FROM c.revision+1 OR out_result->'official' IS DISTINCT FROM 'null'::jsonb
 OR (out_result->>'unknown') IS DISTINCT FROM '0' OR coalesce(out_result->>'pendingBonus','0')<>'0'
 OR (SELECT coalesce(jsonb_agg(x-'bonusPending' ORDER BY x->>'tag'),'[]') FROM jsonb_array_elements(out_result->'pool') x)
 IS DISTINCT FROM (SELECT coalesce(jsonb_agg(x-'bonusPending' ORDER BY x->>'tag'),'[]') FROM jsonb_array_elements(r->'pool') x)
 THEN RAISE EXCEPTION 'confirmed_review_inconsistent';END IF;
 INSERT INTO private.cwl_grind_confirmed_reviews(campaign_id,prior_revision,resulting_revision,reviewed_by,prior_witness,affected)
 VALUES(c.id,c.revision,c.revision+1,actor,p_witness,changes);
 RETURN out_result||jsonb_build_object('confirmedReview',jsonb_build_object('excludedUnproven',excluded_count,'confirmedBonusOnly',bonus_count,'revision',c.revision+1));
END
$review$;
REVOKE ALL ON FUNCTION public.cwl_grind_confirmed_review(uuid,uuid,bigint,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_confirmed_review(uuid,uuid,bigint,text,boolean) TO authenticated;

COMMIT;
