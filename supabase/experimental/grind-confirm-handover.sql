-- Prize delivery is a separate owner confirmation, not Discord verification.
-- No automatic draw, no mutation of the original/replacement receipts.
CREATE FUNCTION public.cwl_grind_confirm_handover(p_clan uuid,p_id uuid,p_revision bigint,p_confirm boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $handover$
DECLARE actor uuid:=auth.uid(); own text; c public.cwl_activity_campaigns%rowtype;
 receipt jsonb; handed_at timestamptz;
BEGIN
 SELECT clash_tag INTO own FROM public.cwl_clans WHERE id=p_clan AND owner_user_id=actor FOR SHARE;
 IF actor IS NULL OR NOT FOUND THEN RAISE EXCEPTION 'activity_owner_only' USING ERRCODE='42501';END IF;
 SELECT * INTO c FROM public.cwl_activity_campaigns WHERE id=p_id AND clan_id=p_clan AND clan_tag=own FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'activity_not_found' USING ERRCODE='42501';END IF;
 IF p_revision IS DISTINCT FROM c.revision THEN RAISE EXCEPTION 'activity_revision_conflict' USING ERRCODE='40001';END IF;
 IF p_confirm IS DISTINCT FROM true OR c.official IS NULL OR c.empty_closure IS NOT NULL
 OR c.winner_review->>'status' IS DISTINCT FROM 'confirmed'
 OR c.winner_review->>'handedAt' IS NOT NULL THEN RAISE EXCEPTION 'handover_not_ready';END IF;
 receipt:=coalesce(c.replacement_draws->-1,c.official);
 handed_at:=clock_timestamp();
 IF receipt#>>'{winner,tag}' IS NULL OR receipt->>'drawnAt' IS NULL OR c.winner_review->>'reviewedAt' IS NULL
 OR handed_at<(receipt->>'drawnAt')::timestamptz OR handed_at<(c.winner_review->>'reviewedAt')::timestamptz
 THEN RAISE EXCEPTION 'handover_not_ready';END IF;
 UPDATE public.cwl_activity_campaigns
 SET winner_review=winner_review||jsonb_build_object('handedAt',handed_at,'handedBy',actor,'handedWinner',receipt#>>'{winner,tag}'),
 revision=revision+1,updated_at=now() WHERE id=c.id;
 RETURN private.cwl_activity_manage_internal(actor,p_clan,'read',c.id) || jsonb_build_object('winnerReview',c.winner_review || jsonb_build_object('handedAt',handed_at,'handedBy',actor,'handedWinner',receipt#>>'{winner,tag}'));
END
$handover$;
REVOKE ALL ON FUNCTION public.cwl_grind_confirm_handover(uuid,uuid,bigint,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_confirm_handover(uuid,uuid,bigint,boolean) TO authenticated;
