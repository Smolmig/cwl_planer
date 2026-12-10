-- Separate post-draw review; never modify the original official receipt.
ALTER TABLE public.cwl_activity_campaigns ADD COLUMN winner_review jsonb;
ALTER TABLE public.cwl_activity_campaigns ADD CONSTRAINT cwl_activity_winner_review_valid CHECK (
 winner_review IS NULL OR (official IS NOT NULL AND jsonb_typeof(winner_review)='object'
 AND coalesce(winner_review->>'status','') IN ('pending','confirmed','not_confirmed')));
-- Owner-only deletion of an undrawn Grind campaign. No new public grants.
-- Existing public RPC delegates to this private authenticated wrapper.
CREATE OR REPLACE FUNCTION private.cwl_activity_manage(
 p_clan uuid,p_action text,p_id uuid DEFAULT NULL::uuid,p_revision bigint DEFAULT NULL::bigint,
 p_title text DEFAULT NULL::text,p_start date DEFAULT NULL::date,p_end date DEFAULT NULL::date,
 p_rules jsonb DEFAULT NULL::jsonb,p_decisions jsonb DEFAULT NULL::jsonb,
 p_witness text DEFAULT NULL::text,p_player text DEFAULT NULL::text,p_discord boolean DEFAULT NULL::boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE actor uuid:=auth.uid(); own text; c public.cwl_activity_campaigns%rowtype; result jsonb;
BEGIN
 IF p_action IN ('draw','review_winner') THEN
  SELECT clash_tag INTO own FROM public.cwl_clans WHERE id=p_clan AND owner_user_id=actor FOR SHARE;
  IF actor IS NULL OR NOT FOUND OR coalesce(own,'') !~ '^#[0289PYLQGRJCUV]{3,15}
  -- Same lock order as draw and publication refresh. Never accept an actor from the client.
  SELECT clash_tag INTO own FROM public.cwl_clans WHERE id=p_clan AND owner_user_id=actor FOR SHARE;
  IF actor IS NULL OR NOT FOUND OR coalesce(own,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' THEN RAISE EXCEPTION 'activity_owner_only' USING ERRCODE='42501'; END IF;
  SELECT * INTO c FROM public.cwl_activity_campaigns WHERE id=p_id AND clan_id=p_clan AND clan_tag=own FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'activity_not_found' USING ERRCODE='42501';END IF;
  IF c.official IS NOT NULL THEN RAISE EXCEPTION 'activity_already_drawn';END IF;
  IF p_revision IS DISTINCT FROM c.revision THEN RAISE EXCEPTION 'activity_revision_conflict' USING ERRCODE='40001';END IF;
  -- FK ON DELETE CASCADE removes only the event's public projection/token.
  DELETE FROM public.cwl_activity_campaigns WHERE id=c.id AND clan_id=p_clan AND clan_tag=own;
  RETURN jsonb_build_object('deleted',true,'id',c.id);
 END IF;
 result:=private.cwl_activity_manage_internal(actor,p_clan,p_action,p_id,p_revision,p_title,p_start,p_end,p_rules,p_decisions,p_witness,p_player,p_discord);
 IF p_action='capabilities' THEN result:=result||jsonb_build_object('deleteAvailable',true,'winnerReviewAvailable',true);END IF;
 IF p_action='read' THEN
  SELECT * INTO c FROM public.cwl_activity_campaigns WHERE id=p_id AND clan_id=p_clan;
  IF c.winner_review IS NOT NULL THEN result:=result||jsonb_build_object('winnerReview',c.winner_review);END IF;
 END IF;
 RETURN result;
END
$function$;
REVOKE ALL ON FUNCTION private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean) TO authenticated;
 THEN RAISE EXCEPTION 'activity_owner_only' USING ERRCODE='42501';END IF;
  SELECT * INTO c FROM public.cwl_activity_campaigns WHERE id=p_id AND clan_id=p_clan AND clan_tag=own FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'activity_not_found' USING ERRCODE='42501';END IF;
  IF p_action='review_winner' THEN
   IF c.official IS NULL OR coalesce(c.winner_review->>'status','') NOT IN ('pending','not_confirmed') OR p_discord IS NULL THEN RAISE EXCEPTION 'winner_review_not_pending';END IF;
   IF p_revision IS DISTINCT FROM c.revision THEN RAISE EXCEPTION 'activity_revision_conflict' USING ERRCODE='40001';END IF;
   IF c.winner_review->>'status'='not_confirmed' AND NOT p_discord THEN RAISE EXCEPTION 'winner_review_not_pending';END IF;
   UPDATE public.cwl_activity_campaigns SET winner_review=jsonb_build_object('status',CASE WHEN p_discord THEN 'confirmed' ELSE 'not_confirmed' END,'reviewedAt',now(),'reviewedBy',actor),
    revision=revision+1,updated_at=now() WHERE id=c.id RETURNING * INTO c;
   result:=private.cwl_activity_manage_internal(actor,p_clan,'read',c.id);
   RETURN result||jsonb_build_object('winnerReview',c.winner_review);
  END IF;
  result:=private.cwl_activity_manage_internal(actor,p_clan,p_action,p_id,p_revision,p_title,p_start,p_end,p_rules,p_decisions,p_witness,p_player,p_discord);
  IF c.official IS NULL AND result->'official' IS NOT NULL AND result->'official'<>'null'::jsonb THEN
   UPDATE public.cwl_activity_campaigns SET winner_review=jsonb_build_object('status','pending') WHERE id=c.id RETURNING * INTO c;
  END IF;
  RETURN result||CASE WHEN c.winner_review IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('winnerReview',c.winner_review) END;
 END IF;
 IF p_action='delete' THEN
  -- Same lock order as draw and publication refresh. Never accept an actor from the client.
  SELECT clash_tag INTO own FROM public.cwl_clans WHERE id=p_clan AND owner_user_id=actor FOR SHARE;
  IF actor IS NULL OR NOT FOUND OR coalesce(own,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' THEN RAISE EXCEPTION 'activity_owner_only' USING ERRCODE='42501'; END IF;
  SELECT * INTO c FROM public.cwl_activity_campaigns WHERE id=p_id AND clan_id=p_clan AND clan_tag=own FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'activity_not_found' USING ERRCODE='42501';END IF;
  IF c.official IS NOT NULL THEN RAISE EXCEPTION 'activity_already_drawn';END IF;
  IF p_revision IS DISTINCT FROM c.revision THEN RAISE EXCEPTION 'activity_revision_conflict' USING ERRCODE='40001';END IF;
  -- FK ON DELETE CASCADE removes only the event's public projection/token.
  DELETE FROM public.cwl_activity_campaigns WHERE id=c.id AND clan_id=p_clan AND clan_tag=own;
  RETURN jsonb_build_object('deleted',true,'id',c.id);
 END IF;
 result:=private.cwl_activity_manage_internal(actor,p_clan,p_action,p_id,p_revision,p_title,p_start,p_end,p_rules,p_decisions,p_witness,p_player,p_discord);
 IF p_action='capabilities' THEN result:=result||jsonb_build_object('deleteAvailable',true);END IF;
 RETURN result;
END
$function$;
REVOKE ALL ON FUNCTION private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean) TO authenticated;

-- Only generic handover status is public, never the Discord verdict or reviewer.
CREATE OR REPLACE FUNCTION public.cwl_grind_public_read(p_public uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $public$
 SELECT p.payload||CASE WHEN a.winner_review IS NOT NULL AND p.payload->'official' IS NOT NULL AND p.payload->'official'<>'null'::jsonb
 THEN jsonb_build_object('prizeStatus',CASE WHEN a.winner_review->>'status'='confirmed' THEN 'confirmed' ELSE 'pending' END)
 ELSE '{}'::jsonb END
 FROM private.cwl_grind_publications p
 JOIN public.cwl_activity_campaigns a ON a.id=p.campaign_id
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE p.public_id=p_public AND p.published
$public$;
REVOKE ALL ON FUNCTION public.cwl_grind_public_read(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_public_read(uuid) TO anon,authenticated;
