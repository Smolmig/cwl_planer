-- Production migration 20261210195603, applied 10 Dec 2026 20:56 CET.
-- Exact tested schema/function statements in applied order. Production-only
-- drift/digest/ACL guards were executed around these statements in the same
-- transaction; omitted here so this file is portable to restored databases.
BEGIN;
-- Explicit goal policy only. Existing stored rules retain domain grouping.
CREATE FUNCTION private.cwl_grind_qualification_unit(k text,goal_mode boolean)
RETURNS text LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $unit$
 SELECT CASE WHEN private.cwl_grind_metric_category(k) IS NULL THEN NULL WHEN goal_mode THEN k ELSE private.cwl_grind_metric_category(k) END
$unit$;
REVOKE ALL ON FUNCTION private.cwl_grind_qualification_unit(text,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.cwl_grind_flexible_qualification(rules jsonb,evidence jsonb,marks jsonb,policy jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE r jsonb; check_row jsonb; checks jsonb:='[]'; groups jsonb:='[]'; perf jsonb:='[]';
 reasons jsonb:='[]'; possible jsonb:='[]'; bonus jsonb; required jsonb; k text; d text; state text;
 domains text[]; required_count int; minimum int; opt_count int; met int; uncertain int;
 bbase int:=1; cap int:=0; extra_enabled boolean:=false; base_rule jsonb;
 seen text[]:=ARRAY[]::text[]; pass_unknown boolean; temp jsonb; extra int; extra_used int;
 base_tickets int:=0; n int; goal_mode boolean:=false;
BEGIN
 IF jsonb_typeof(rules) IS DISTINCT FROM 'array' OR jsonb_array_length(rules) NOT BETWEEN 1 AND 10
 OR (SELECT count(DISTINCT value->>'metric') FROM jsonb_array_elements(rules))<>jsonb_array_length(rules)
 THEN RAISE EXCEPTION 'invalid_rules';END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(rules) LOOP
  checks:=checks||jsonb_build_array(private.cwl_grind_requirement(r,evidence,marks));
 END LOOP;
 IF jsonb_typeof(policy) IS DISTINCT FROM 'object'
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(policy) x WHERE x NOT IN ('requiredCategories','minimumOptionalCategories','bonus','unit'))
 OR (policy ? 'unit' AND policy->'unit' IS DISTINCT FROM '"goal"'::jsonb)
 OR jsonb_typeof(policy->'requiredCategories') IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'invalid_grind_policy';END IF;
 goal_mode:=coalesce(policy->>'unit'='goal',false);
 SELECT array_agg(DISTINCT private.cwl_grind_qualification_unit(value->>'metric',goal_mode) ORDER BY private.cwl_grind_qualification_unit(value->>'metric',goal_mode))
 INTO domains FROM jsonb_array_elements(rules) WHERE value->>'metric' NOT IN ('discord','voted');
 IF coalesce(cardinality(domains),0)=0 OR array_position(domains,NULL) IS NOT NULL THEN RAISE EXCEPTION 'unsupported_grind_category';END IF;
 required:=policy->'requiredCategories';required_count:=jsonb_array_length(required);
 IF (SELECT count(DISTINCT value) FROM jsonb_array_elements(required))<>required_count
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(required) x WHERE jsonb_typeof(x)<>'string' OR NOT ((x#>>'{}')=ANY(domains)))
 THEN RAISE EXCEPTION 'invalid_required_categories';END IF;
 opt_count:=cardinality(domains)-required_count;
 IF jsonb_typeof(policy->'minimumOptionalCategories') IS DISTINCT FROM 'number' OR
 coalesce(policy->>'minimumOptionalCategories','') !~ (CASE WHEN goal_mode THEN '^([0-9]|10)$' ELSE '^[0-6]$' END) THEN RAISE EXCEPTION 'invalid_category_minimum';END IF;
 minimum:=(policy->>'minimumOptionalCategories')::int;
 IF minimum>opt_count OR required_count+minimum=0 THEN RAISE EXCEPTION 'invalid_category_minimum';END IF;
 bonus:=policy->'bonus';
 IF bonus IS NOT NULL AND bonus<>'null'::jsonb THEN
  IF jsonb_typeof(bonus) IS DISTINCT FROM 'object'
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(bonus) x WHERE x NOT IN ('baseTickets','cap','extraCategories','performance'))
   OR jsonb_typeof(bonus->'baseTickets') IS DISTINCT FROM 'number'
   OR coalesce(bonus->>'baseTickets','') !~ '^([1-9]|1[0-9]|20)$'
   OR jsonb_typeof(bonus->'cap') IS DISTINCT FROM 'number'
   OR coalesce(bonus->>'cap','') !~ '^([1-9]|1[0-9]|20)$'
   OR jsonb_typeof(bonus->'extraCategories') IS DISTINCT FROM 'boolean'
   OR jsonb_typeof(bonus->'performance') IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'invalid_grind_bonus';END IF;
  bbase:=(bonus->>'baseTickets')::int;cap:=(bonus->>'cap')::int;extra_enabled:=(bonus->>'extraCategories')::boolean;
  IF cap>bbase OR (NOT extra_enabled AND jsonb_array_length(bonus->'performance')=0) THEN RAISE EXCEPTION 'invalid_grind_bonus';END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(bonus->'performance') LOOP
   k:=r->>'metric';d:=private.cwl_grind_qualification_unit(k,goal_mode);
   SELECT value INTO base_rule FROM jsonb_array_elements(rules) WHERE value->>'metric'=k;
   IF jsonb_typeof(r) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(r) x WHERE x NOT IN ('metric','minimum'))
    OR d IS NULL OR d=ANY(seen) OR base_rule IS NULL OR jsonb_typeof(base_rule->'minimum') IS DISTINCT FROM 'number'
    OR jsonb_typeof(r->'minimum') IS DISTINCT FROM 'number'
   THEN RAISE EXCEPTION 'invalid_performance_bonus';END IF;
   IF (r->>'minimum')::numeric<=(base_rule->>'minimum')::numeric OR (r->>'minimum')::numeric>9007199254740991
    THEN RAISE EXCEPTION 'invalid_performance_bonus';END IF;
   check_row:=private.cwl_grind_requirement(r,evidence,marks);
   perf:=perf||jsonb_build_array(check_row||jsonb_build_object('category',d,'minimum',r->'minimum'));seen:=array_append(seen,d);
  END LOOP;
 END IF;
 FOREACH d IN ARRAY domains LOOP
  SELECT coalesce(jsonb_agg(value ORDER BY ord),'[]'::jsonb) INTO temp
  FROM jsonb_array_elements(checks) WITH ORDINALITY t(value,ord) WHERE private.cwl_grind_qualification_unit(value->>'metric',goal_mode)=d;
  state:=CASE WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(temp) x WHERE x->>'status'='unmet') THEN 'unmet'
   WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(temp) x WHERE x->>'status'='unknown') THEN 'unknown' ELSE 'met' END;
  groups:=groups||jsonb_build_array(jsonb_build_object('category',d,'required',required @> jsonb_build_array(d),'status',state,'checks',temp));
 END LOOP;
 SELECT count(*) FILTER(WHERE x->>'status'='met'),count(*) FILTER(WHERE x->>'status'='unknown') INTO met,uncertain
 FROM jsonb_array_elements(groups) x WHERE x->'required'='false'::jsonb;
 state:=CASE WHEN marks->'excluded'='true'::jsonb OR marks->'organizer'='true'::jsonb THEN 'excluded'
  WHEN met+uncertain<minimum OR EXISTS(SELECT 1 FROM jsonb_array_elements(groups) x WHERE x->'required'='true'::jsonb AND x->>'status'='unmet')
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(checks) x WHERE x->>'metric' IN ('discord','voted') AND x->>'status'='unmet') THEN 'unmet'
  WHEN met>=minimum AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(groups) x WHERE x->'required'='true'::jsonb AND x->>'status'<>'met')
   AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(checks) x WHERE x->>'metric' IN ('discord','voted') AND x->>'status'<>'met') THEN 'qualified'
  ELSE 'unknown' END;
 IF state='qualified' THEN
  base_tickets:=bbase;
  IF cap>0 THEN
   FOREACH pass_unknown IN ARRAY ARRAY[false,true] LOOP
    temp:='[]';seen:=ARRAY[]::text[];
    FOR r IN SELECT value FROM jsonb_array_elements(perf) WHERE value->>'status'='met' OR (pass_unknown AND value->>'status'='unknown') ORDER BY value->>'category' COLLATE "C" LOOP
     d:=r->>'category';
     IF cardinality(seen)<cap AND EXISTS(SELECT 1 FROM jsonb_array_elements(groups) x WHERE x->>'category'=d AND (x->>'status'='met' OR (pass_unknown AND x->>'status'='unknown'))) THEN
      temp:=temp||jsonb_build_array(jsonb_build_object('type','performance','category',d,'metric',r->'metric','minimum',r->'minimum'));seen:=array_append(seen,d);
     END IF;
    END LOOP;
    IF extra_enabled THEN
     extra:=greatest(0,met+CASE WHEN pass_unknown THEN uncertain ELSE 0 END-minimum);extra_used:=0;
     FOR r IN SELECT value FROM jsonb_array_elements(groups) WHERE value->'required'='false'::jsonb AND (value->>'status'='met' OR (pass_unknown AND value->>'status'='unknown')) ORDER BY value->>'category' COLLATE "C" LOOP
      EXIT WHEN extra_used>=extra OR cardinality(seen)>=cap;
      d:=r->>'category';IF d=ANY(seen) THEN CONTINUE;END IF;
      temp:=temp||jsonb_build_array(jsonb_build_object('type','extraCategory','category',d));seen:=array_append(seen,d);extra_used:=extra_used+1;
     END LOOP;
    END IF;
    IF pass_unknown THEN possible:=temp;ELSE reasons:=temp;END IF;
   END LOOP;
  END IF;
 END IF;
 n:=jsonb_array_length(reasons);
 RETURN jsonb_build_object('status',state,'results',checks,'categories',groups,'optionalMet',met,'optionalUnknown',uncertain,
 'minimumOptionalCategories',minimum,'remainingCategories',greatest(0,minimum-met),'baseTickets',base_tickets,
 'bonusTickets',n,'tickets',base_tickets+n,'bonusReasons',reasons,'bonusResults',perf,'bonusPending',jsonb_array_length(possible)>n);
END
$f$;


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
  IF actor IS NULL OR NOT FOUND OR coalesce(own,'') !~ '^#[0289PYLQGRJCUV]{3,15}$' THEN RAISE EXCEPTION 'activity_owner_only' USING ERRCODE='42501';END IF;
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



COMMIT;
