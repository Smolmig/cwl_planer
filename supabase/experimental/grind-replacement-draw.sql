-- EXPERIMENTAL, depends on grind-winner-review.sql. Do not deploy before
-- owner UI, public projection/replay, and backup compatibility are complete.
-- Original receipt is immutable; only append subsequent independent receipts.
ALTER TABLE public.cwl_activity_campaigns DROP CONSTRAINT cwl_activity_winner_review_valid;
ALTER TABLE public.cwl_activity_campaigns ADD CONSTRAINT cwl_activity_winner_review_valid CHECK (
 winner_review IS NULL OR (official IS NOT NULL AND jsonb_typeof(winner_review)='object'
 AND coalesce(winner_review->>'status','') IN ('pending','confirmed','not_confirmed','unawarded')));
ALTER TABLE public.cwl_activity_campaigns ADD COLUMN replacement_draws jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.cwl_activity_campaigns ADD CONSTRAINT cwl_activity_replacements_valid CHECK (
 jsonb_typeof(replacement_draws)='array' AND (replacement_draws='[]'::jsonb OR official IS NOT NULL));

CREATE FUNCTION private.cwl_grind_next_draw(p_prior jsonb,p_actor uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $next$
DECLARE remaining jsonb; current_winner jsonb; total bigint; rnd bigint; lim bigint; bytes bytea; ticket bigint; selected jsonb; prior_pool jsonb;
BEGIN
 IF p_actor IS NULL OR p_reason IS NULL OR p_reason NOT IN ('unclaimed','declined','ineligible') THEN RAISE EXCEPTION 'winner_replacement_reason_required';END IF;
 prior_pool:=p_prior->'pool';current_winner:=p_prior->'winner';
 IF jsonb_typeof(prior_pool) IS DISTINCT FROM 'array' OR coalesce(current_winner->>'tag','')='' THEN RAISE EXCEPTION 'invalid_replacement_receipt';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(prior_pool) e WHERE jsonb_typeof(e) IS DISTINCT FROM 'object' OR coalesce(e->>'tag','')='' OR
  (e ? 'tickets' AND (jsonb_typeof(e->'tickets') IS DISTINCT FROM 'number' OR coalesce(e->>'tickets','') !~ '^[1-9][0-9]?$')))
  OR (SELECT count(*) FROM jsonb_array_elements(prior_pool)) IS DISTINCT FROM (SELECT count(DISTINCT e->>'tag') FROM jsonb_array_elements(prior_pool) e)
  OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(prior_pool) e WHERE e=current_winner)
 THEN RAISE EXCEPTION 'invalid_replacement_receipt';END IF;
 -- Legacy unweighted entries mean one ticket. Keep original order and all metadata.
 SELECT coalesce(jsonb_agg(e ORDER BY ord),'[]'::jsonb) INTO remaining
 FROM jsonb_array_elements(prior_pool) WITH ORDINALITY p(e,ord)
 WHERE e->>'tag'<>current_winner->>'tag'
 AND NOT (coalesce(current_winner->>'groupKey','')<>'' AND coalesce(e->>'groupKey','')=current_winner->>'groupKey');
 SELECT coalesce(sum(coalesce((e->>'tickets')::bigint,1)),0) INTO total FROM jsonb_array_elements(remaining) e;
 IF total=0 THEN RAISE EXCEPTION 'winner_replacement_pool_empty';END IF;
 IF total>4294967296 THEN RAISE EXCEPTION 'invalid_replacement_receipt';END IF;
 -- Same unbiased rejection sampling as original server draw.
 lim:=4294967296-(4294967296%total);
 LOOP
  bytes:=extensions.gen_random_bytes(4);
  rnd:=get_byte(bytes,0)::bigint*16777216+get_byte(bytes,1)::bigint*65536+get_byte(bytes,2)::bigint*256+get_byte(bytes,3);
  EXIT WHEN rnd<lim;
 END LOOP;
 ticket:=rnd%total;
 SELECT e INTO selected FROM (
  SELECT e,sum(coalesce((e->>'tickets')::bigint,1)) OVER(ORDER BY ord) cumulative
  FROM jsonb_array_elements(remaining) WITH ORDINALITY p(e,ord)
 ) q WHERE cumulative>ticket ORDER BY cumulative LIMIT 1;
 IF selected IS NULL THEN RAISE EXCEPTION 'invalid_replacement_receipt';END IF;
 RETURN jsonb_build_object('winner',selected,'pool',remaining,'ticket',ticket,'drawnAt',now(),'drawnBy',p_actor,
  'reason',p_reason,'previousWinner',current_winner->>'tag',
  'previousReceiptHash',encode(extensions.digest(p_prior::text,'sha256'),'hex'),
  'witness',encode(extensions.digest(jsonb_build_object('prior',p_prior,'pool',remaining)::text,'sha256'),'hex'));
END
$next$;
REVOKE ALL ON FUNCTION private.cwl_grind_next_draw(jsonb,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Owner-only deletion of an undrawn Grind campaign. No new public grants.
-- Existing public RPC delegates to this private authenticated wrapper.
CREATE OR REPLACE FUNCTION private.cwl_activity_manage(
 p_clan uuid,p_action text,p_id uuid DEFAULT NULL::uuid,p_revision bigint DEFAULT NULL::bigint,
 p_title text DEFAULT NULL::text,p_start date DEFAULT NULL::date,p_end date DEFAULT NULL::date,
 p_rules jsonb DEFAULT NULL::jsonb,p_decisions jsonb DEFAULT NULL::jsonb,
 p_witness text DEFAULT NULL::text,p_player text DEFAULT NULL::text,p_discord boolean DEFAULT NULL::boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE actor uuid:=auth.uid(); own text; c public.cwl_activity_campaigns%rowtype; result jsonb; replacement jsonb; prior jsonb;
BEGIN
 IF p_action IN ('draw','review_winner','replace_winner','close_unawarded') THEN
  SELECT clash_tag INTO own FROM public.cwl_clans WHERE id=p_clan AND owner_user_id=actor FOR SHARE;
  IF actor IS NULL OR NOT FOUND OR coalesce(own,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' THEN RAISE EXCEPTION 'activity_owner_only' USING ERRCODE='42501';END IF;
  SELECT * INTO c FROM public.cwl_activity_campaigns WHERE id=p_id AND clan_id=p_clan AND clan_tag=own FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'activity_not_found' USING ERRCODE='42501';END IF;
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
  IF c.winner_review IS NOT NULL THEN result:=result||jsonb_build_object('winnerReview',c.winner_review,'replacementDraws',c.replacement_draws);END IF;
 END IF;
 RETURN result;
END
$function$;
REVOKE ALL ON FUNCTION private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean) TO authenticated;


-- Public history exposes only event-local identifiers, ticket counts and dates.
CREATE OR REPLACE FUNCTION public.cwl_grind_public_read(p_public uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $public$
 SELECT p.payload||CASE WHEN a.winner_review IS NOT NULL AND p.payload->'official' IS NOT NULL AND p.payload->'official'<>'null'::jsonb
 THEN jsonb_build_object('prizeStatus',CASE WHEN a.winner_review->>'status'='confirmed' THEN 'confirmed' WHEN a.winner_review->>'status'='unawarded' THEN 'unawarded' ELSE 'pending' END)
 ||CASE WHEN jsonb_array_length(a.replacement_draws)>0 THEN jsonb_build_object('replacementDraws',(
   SELECT jsonb_agg(jsonb_build_object('winnerId',private.cwl_grind_public_player_ref(p_public,d#>>'{winner,tag}'),
    'ticket',d->'ticket','drawnAt',d->'drawnAt','pool',(
     SELECT jsonb_agg(jsonb_build_object('id',private.cwl_grind_public_player_ref(p_public,e->>'tag'),
      'tickets',coalesce((e->>'tickets')::int,1)) ORDER BY pos)
     FROM jsonb_array_elements(d->'pool') WITH ORDINALITY AS q(e,pos)
    )) ORDER BY ord)
   FROM jsonb_array_elements(a.replacement_draws) WITH ORDINALITY AS rounds(d,ord)
 )) ELSE '{}'::jsonb END
 ELSE '{}'::jsonb END
 FROM private.cwl_grind_publications p
 JOIN public.cwl_activity_campaigns a ON a.id=p.campaign_id
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE p.public_id=p_public AND p.published
$public$;
REVOKE ALL ON FUNCTION public.cwl_grind_public_read(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_public_read(uuid) TO anon,authenticated;
