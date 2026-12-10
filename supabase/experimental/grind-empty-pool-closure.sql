-- Additive, experimental. No mutation of existing campaigns, no fake draw.
-- A completed zero-ticket campaign retains its final evaluated snapshot.
ALTER TABLE public.cwl_activity_campaigns ADD COLUMN empty_closure jsonb;
ALTER TABLE public.cwl_activity_campaigns ADD CONSTRAINT cwl_activity_empty_closure_valid CHECK (
 empty_closure IS NULL OR (official IS NULL AND jsonb_typeof(empty_closure)='object'
 AND empty_closure->'pool'='[]'::jsonb AND empty_closure->>'closedAt' IS NOT NULL
 AND empty_closure->>'unknown'='0' AND empty_closure->>'qualified'='0'));

DO $patch$
DECLARE f regprocedure:='private.cwl_activity_manage_internal_timed(uuid,uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean,timestamptz,timestamptz)'::regprocedure;
 d text:=pg_get_functiondef(f);
 a text:='  if c.official is not null then';
 b text:=$body$  if c.empty_closure is not null then
   if p_action<>'read' then raise exception 'activity_already_closed';end if;
   return c.empty_closure;
  end if;
  if c.official is not null then$body$;
BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'closure evaluator anchor changed';END IF;
 EXECUTE replace(d,a,b);
END $patch$;

-- Preserve the private/public separation; only the timestamp is projected.
DO $patch$
DECLARE f regprocedure:='private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)'::regprocedure;
 d text:=pg_get_functiondef(f);
 a text:=$a$ FROM source
$function$$a$;
 b text:=$b$ ||CASE WHEN p_result->>'closedAt' IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('closedAt',p_result->'closedAt') END
 FROM source
$function$$b$;
BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'closure projection anchor changed';END IF;
 EXECUTE replace(d,a,b);
END $patch$;

-- Closed snapshots need no scheduled refresh. A later manual republication
-- can still use the frozen evaluator result.
DO $patch$
DECLARE f regprocedure:='private.cwl_grind_refresh_publications(integer)'::regprocedure;
 d text:=pg_get_functiondef(f);
 a text:='WHERE p.published AND (p.payload';
 b text:='WHERE p.published AND a.empty_closure IS NULL AND (p.payload';
BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'closure refresh anchor changed';END IF;
 EXECUTE replace(d,a,b);
END $patch$;
CREATE OR REPLACE FUNCTION private.cwl_activity_manage(
 p_clan uuid,p_action text,p_id uuid DEFAULT NULL::uuid,p_revision bigint DEFAULT NULL::bigint,
 p_title text DEFAULT NULL::text,p_start date DEFAULT NULL::date,p_end date DEFAULT NULL::date,
 p_rules jsonb DEFAULT NULL::jsonb,p_decisions jsonb DEFAULT NULL::jsonb,
 p_witness text DEFAULT NULL::text,p_player text DEFAULT NULL::text,p_discord boolean DEFAULT NULL::boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE actor uuid:=auth.uid(); own text; c public.cwl_activity_campaigns%rowtype; result jsonb; replacement jsonb; prior jsonb; final_at timestamptz; pub private.cwl_grind_publications%rowtype;
BEGIN
 IF p_action IN ('draw','review_winner','replace_winner','close_unawarded','close_empty') THEN
  SELECT clash_tag INTO own FROM public.cwl_clans WHERE id=p_clan AND owner_user_id=actor FOR SHARE;
  IF actor IS NULL OR NOT FOUND OR coalesce(own,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' THEN RAISE EXCEPTION 'activity_owner_only' USING ERRCODE='42501';END IF;
  SELECT * INTO c FROM public.cwl_activity_campaigns WHERE id=p_id AND clan_id=p_clan AND clan_tag=own FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'activity_not_found' USING ERRCODE='42501';END IF;
  IF p_action='close_empty' THEN
   IF c.empty_closure IS NOT NULL THEN
    RETURN c.empty_closure;
   END IF;
   IF p_revision IS DISTINCT FROM c.revision THEN RAISE EXCEPTION 'activity_revision_conflict' USING ERRCODE='40001';END IF;
   IF c.official IS NOT NULL OR now()<coalesce(c.end_at+interval '30 minutes',(c.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna') THEN RAISE EXCEPTION 'activity_empty_not_ready';END IF;
   result:=private.cwl_activity_manage_internal(actor,p_clan,'read',c.id);
   IF jsonb_typeof(result->'pool') IS DISTINCT FROM 'array' OR jsonb_array_length(result->'pool')<>0
    OR jsonb_typeof(result->'rows') IS DISTINCT FROM 'array' OR jsonb_array_length(result->'rows')=0
    OR (result->>'unknown') IS DISTINCT FROM '0' OR coalesce(result->>'pendingBonus','0')<>'0'
    OR (result->>'qualified') IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'activity_empty_not_ready';END IF;
   IF p_witness IS NULL OR p_witness IS DISTINCT FROM result->>'witness' THEN RAISE EXCEPTION 'activity_evidence_changed' USING ERRCODE='40001';END IF;
   final_at:=clock_timestamp();
   result:=result||jsonb_build_object('closedAt',final_at,'revision',c.revision+1,'ready',false,'emptyCloseAvailable',false);
   UPDATE public.cwl_activity_campaigns SET empty_closure=result,revision=revision+1,updated_at=now() WHERE id=c.id;
   SELECT * INTO pub FROM private.cwl_grind_publications WHERE campaign_id=c.id AND published FOR UPDATE;
   IF FOUND THEN
    UPDATE private.cwl_grind_publications SET payload=private.cwl_grind_public_payload(pub.public_id,c.clan_id,c.clan_tag,result,final_at),refreshed_at=final_at WHERE campaign_id=c.id;
   END IF;
   RETURN result;
  END IF;
  IF p_action IN ('replace_winner','close_unawarded') THEN
   IF p_revision IS DISTINCT FROM c.revision THEN RAISE EXCEPTION 'activity_revision_conflict' USING ERRCODE='40001';END IF;
   IF c.official IS NULL OR coalesce(c.winner_review->>'status','')<>'not_confirmed' THEN RAISE EXCEPTION 'winner_replacement_not_pending';END IF;
   IF p_title IS NULL OR p_title NOT IN ('unclaimed','declined','ineligible') THEN RAISE EXCEPTION 'winner_replacement_reason_required';END IF;
   prior:=coalesce(c.replacement_draws->-1,c.official);
   IF p_action='close_unawarded' THEN
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(prior->'pool') e
      WHERE e->>'tag'<>prior#>>'{winner,tag}'
      AND NOT (coalesce(prior#>>'{winner,groupKey}','')<>'' AND coalesce(e->>'groupKey','')=prior#>>'{winner,groupKey}'))
    THEN RAISE EXCEPTION 'winner_replacement_pool_not_empty';END IF;
    UPDATE public.cwl_activity_campaigns SET winner_review=jsonb_build_object('status','unawarded','reviewedAt',now(),'reviewedBy',actor,'reason',p_title),
     revision=revision+1,updated_at=now() WHERE id=c.id RETURNING * INTO c;
    result:=private.cwl_activity_manage_internal(actor,p_clan,'read',c.id);
    RETURN result||jsonb_build_object('winnerReview',c.winner_review,'replacementDraws',c.replacement_draws);
   END IF;
   replacement:=private.cwl_grind_next_draw(prior,actor,p_title);
   UPDATE public.cwl_activity_campaigns SET replacement_draws=replacement_draws||jsonb_build_array(replacement),
    winner_review=jsonb_build_object('status','pending'),revision=revision+1,updated_at=now() WHERE id=c.id RETURNING * INTO c;
   result:=private.cwl_activity_manage_internal(actor,p_clan,'read',c.id);
   RETURN result||jsonb_build_object('winnerReview',c.winner_review,'replacementDraws',c.replacement_draws);
  END IF;
  IF p_action='review_winner' THEN
   IF c.official IS NULL OR coalesce(c.winner_review->>'status','') NOT IN ('pending','not_confirmed') OR p_discord IS NULL THEN RAISE EXCEPTION 'winner_review_not_pending';END IF;
   IF p_revision IS DISTINCT FROM c.revision THEN RAISE EXCEPTION 'activity_revision_conflict' USING ERRCODE='40001';END IF;
   IF c.winner_review->>'status'='not_confirmed' AND NOT p_discord THEN RAISE EXCEPTION 'winner_review_not_pending';END IF;
   UPDATE public.cwl_activity_campaigns SET winner_review=jsonb_build_object('status',CASE WHEN p_discord THEN 'confirmed' ELSE 'not_confirmed' END,'reviewedAt',now(),'reviewedBy',actor),
    revision=revision+1,updated_at=now() WHERE id=c.id RETURNING * INTO c;
   result:=private.cwl_activity_manage_internal(actor,p_clan,'read',c.id);
   RETURN result||jsonb_build_object('winnerReview',c.winner_review,'replacementDraws',c.replacement_draws);
  END IF;
  result:=private.cwl_activity_manage_internal(actor,p_clan,p_action,p_id,p_revision,p_title,p_start,p_end,p_rules,p_decisions,p_witness,p_player,p_discord);
  IF c.official IS NULL AND result->'official' IS NOT NULL AND result->'official'<>'null'::jsonb THEN
   UPDATE public.cwl_activity_campaigns SET winner_review=jsonb_build_object('status','pending') WHERE id=c.id RETURNING * INTO c;
  END IF;
  RETURN result||CASE WHEN c.winner_review IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('winnerReview',c.winner_review,'replacementDraws',c.replacement_draws) END;
 END IF;
 IF p_action='delete' THEN
  -- Same lock order as draw and publication refresh. Never accept an actor from the client.
  SELECT clash_tag INTO own FROM public.cwl_clans WHERE id=p_clan AND owner_user_id=actor FOR SHARE;
  IF actor IS NULL OR NOT FOUND OR coalesce(own,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' THEN RAISE EXCEPTION 'activity_owner_only' USING ERRCODE='42501'; END IF;
  SELECT * INTO c FROM public.cwl_activity_campaigns WHERE id=p_id AND clan_id=p_clan AND clan_tag=own FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'activity_not_found' USING ERRCODE='42501';END IF;
  IF c.official IS NOT NULL OR c.empty_closure IS NOT NULL THEN RAISE EXCEPTION 'activity_already_drawn';END IF;
  IF p_revision IS DISTINCT FROM c.revision THEN RAISE EXCEPTION 'activity_revision_conflict' USING ERRCODE='40001';END IF;
  -- FK ON DELETE CASCADE removes only the event's public projection/token.
  DELETE FROM public.cwl_activity_campaigns WHERE id=c.id AND clan_id=p_clan AND clan_tag=own;
  RETURN jsonb_build_object('deleted',true,'id',c.id);
 END IF;
 result:=private.cwl_activity_manage_internal(actor,p_clan,p_action,p_id,p_revision,p_title,p_start,p_end,p_rules,p_decisions,p_witness,p_player,p_discord);
 IF p_action='capabilities' THEN result:=result||jsonb_build_object('deleteAvailable',true,'winnerReviewAvailable',true,'emptyCloseAvailable',true);END IF;
 IF p_action='read' THEN
  SELECT * INTO c FROM public.cwl_activity_campaigns WHERE id=p_id AND clan_id=p_clan;
  IF c.winner_review IS NOT NULL THEN result:=result||jsonb_build_object('winnerReview',c.winner_review,'replacementDraws',c.replacement_draws);END IF;
 END IF;
 RETURN result;
END
$function$;
REVOKE ALL ON FUNCTION private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean) TO authenticated;


