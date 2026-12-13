-- Prize delivery is a separate owner confirmation, not Discord verification.
-- No automatic draw, no mutation of the original/replacement receipts.
CREATE OR REPLACE FUNCTION public.cwl_grind_confirm_handover(p_clan uuid,p_id uuid,p_revision bigint,p_confirm boolean)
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
 revision=revision+1,updated_at=now() WHERE id=c.id RETURNING * INTO c;
 RETURN private.cwl_activity_manage_internal(actor,p_clan,'read',c.id) || jsonb_build_object('winnerReview',c.winner_review,'replacementDraws',c.replacement_draws);
END
$handover$;
REVOKE ALL ON FUNCTION public.cwl_grind_confirm_handover(uuid,uuid,bigint,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_confirm_handover(uuid,uuid,bigint,boolean) TO authenticated;

-- Advertise capability via existing owner-only wrapper; fail closed if upstream changed.
DO $patch$
DECLARE f regprocedure:='private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean)'::regprocedure;
 d text:=pg_get_functiondef(f);
 a text:=' IF p_action=''read'' THEN';
 b text:=' IF p_action=''capabilities'' THEN result:=result||jsonb_build_object(''handoverAvailable'',true);END IF;'||chr(10)||a;
BEGIN
 IF strpos(d,'jsonb_build_object(''handoverAvailable'',true)')>0 THEN RETURN;END IF;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'handover capability anchor changed';END IF;
 EXECUTE replace(d,a,b);
END $patch$;


-- Publish only the delivery timestamp, not the owner, player tag or review notes.
-- A confirmed Discord review is not proof of actual handover.
DO $patch$
DECLARE d text:=pg_get_functiondef('public.cwl_grind_public_read(uuid)'::regprocedure);
 a text:='||CASE WHEN jsonb_array_length(a.replacement_draws)>0 THEN';
 b text:='||CASE WHEN a.winner_review->>''status''=''confirmed'' AND a.winner_review->>''handedAt'' IS NOT NULL AND a.winner_review->>''handedWinner''=coalesce(a.replacement_draws->-1,a.official)#>>''{winner,tag}'' THEN jsonb_build_object(''prizeHandedAt'',a.winner_review->>''handedAt'') ELSE ''{}''::jsonb END'||chr(10)||' '||a;
BEGIN
 IF strpos(d,'''prizeHandedAt''')>0 THEN RETURN;END IF;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'handover public read anchor changed';END IF;
 EXECUTE replace(d,a,b);
END $patch$;
