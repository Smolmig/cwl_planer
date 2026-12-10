-- Owner-only read-only diagnosis. Never put this in public event snapshots,
-- official receipts or the scoring witness. No participant decisions are changed.
CREATE FUNCTION public.cwl_grind_coverage_review(p_clan uuid,p_id uuid,p_witness text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $review$
DECLARE actor uuid:=auth.uid(); own text; c public.cwl_activity_campaigns%rowtype;
 result jsonb; player jsonb; diag jsonb; rows jsonb:='[]'; need_donation boolean; need_battle boolean;
BEGIN
 SELECT clash_tag INTO own FROM public.cwl_clans WHERE id=p_clan AND owner_user_id=actor FOR SHARE;
 IF actor IS NULL OR NOT FOUND THEN RAISE EXCEPTION 'activity_owner_only' USING ERRCODE='42501';END IF;
 SELECT * INTO c FROM public.cwl_activity_campaigns WHERE id=p_id AND clan_id=p_clan AND clan_tag=own FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'activity_not_found' USING ERRCODE='42501';END IF;
 IF c.official IS NOT NULL OR c.empty_closure IS NOT NULL OR c.start_at IS NULL OR c.end_at>now() THEN RAISE EXCEPTION 'coverage_review_unavailable';END IF;
 result:=private.cwl_activity_manage_internal(actor,p_clan,'read',c.id);
 IF p_witness IS NULL OR p_witness IS DISTINCT FROM result->>'witness' THEN RAISE EXCEPTION 'activity_evidence_changed' USING ERRCODE='40001';END IF;
 IF jsonb_array_length(result->'rows')>500 THEN RAISE EXCEPTION 'coverage_review_limit';END IF;
 FOR player IN SELECT value FROM jsonb_array_elements(result->'rows') WHERE value->>'status'='unknown' OR value#>>'{qualification,bonusPending}'='true' LOOP
  SELECT coalesce(bool_or(x->>'metric'='donations'),false),
   coalesce(bool_or(x->>'metric' IN ('homeAttacks','homeStars','homeTriples','rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars')),false)
  INTO need_donation,need_battle FROM jsonb_array_elements(coalesce(player->'checks','[]')||coalesce(player#>'{qualification,bonusResults}','[]')) x
  WHERE x->>'status'='unknown';
  diag:=jsonb_build_object('tag',player->>'tag','name',player->>'name','status',player->>'status','bonusPending',coalesce(player#>'{qualification,bonusPending}','false'::jsonb));
  IF need_donation THEN diag:=diag||jsonb_build_object('donations',private.cwl_grind_donation_bounds(p_clan,own,player->>'tag',c.start_at,c.end_at));END IF;
  IF need_battle THEN diag:=diag||jsonb_build_object('battle',private.cwl_grind_battle_coverage_review(p_clan,own,player->>'tag',c.start_at,c.end_at));END IF;
  rows:=rows||jsonb_build_array(diag);
 END LOOP;
 RETURN jsonb_build_object('id',c.id,'revision',c.revision,'witness',result->>'witness','checkedAt',clock_timestamp(),'rows',rows,'diagnosticOnly',true);
END
$review$;
REVOKE ALL ON FUNCTION public.cwl_grind_coverage_review(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_coverage_review(uuid,uuid,text) TO authenticated;
