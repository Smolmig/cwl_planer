-- EXPERIMENTAL: automatic public snapshots. Reuse exactly the owner
-- evaluator without spoofing JWT/session claims or widening public privileges.
-- The explicit actor is supplied only by trusted server code.
DO $patch$
DECLARE f regprocedure:='private.cwl_activity_manage(uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean)'::regprocedure;
 d text:=pg_get_functiondef(f); internal_def text;
BEGIN
 IF (length(d)-length(replace(d,'actor uuid:=auth.uid();','')))/length('actor uuid:=auth.uid();')<>1
 THEN RAISE EXCEPTION 'activity actor anchor changed';END IF;
 IF strpos(d,'FUNCTION private.cwl_activity_manage(')=0 THEN RAISE EXCEPTION 'activity signature changed';END IF;
 internal_def:=replace(d,'FUNCTION private.cwl_activity_manage(','FUNCTION private.cwl_activity_manage_internal(p_actor uuid, ');
 internal_def:=replace(internal_def,'actor uuid:=auth.uid();','actor uuid:=p_actor;');
 EXECUTE internal_def;
END
$patch$;
REVOKE ALL ON FUNCTION private.cwl_activity_manage_internal(uuid,uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.cwl_activity_manage(
 p_clan uuid,p_action text,p_id uuid DEFAULT NULL,p_revision bigint DEFAULT NULL,
 p_title text DEFAULT NULL,p_start date DEFAULT NULL,p_end date DEFAULT NULL,
 p_rules jsonb DEFAULT NULL,p_decisions jsonb DEFAULT NULL,p_witness text DEFAULT NULL,
 p_player text DEFAULT NULL,p_discord boolean DEFAULT NULL
) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $owner$
 SELECT private.cwl_activity_manage_internal(auth.uid(),p_clan,p_action,p_id,p_revision,p_title,p_start,p_end,p_rules,p_decisions,p_witness,p_player,p_discord)
$owner$;
-- Stop refreshing archived official results after the first official snapshot.
-- Retry on later ticks if one event fails; do not expose raw error details.
CREATE FUNCTION private.cwl_grind_refresh_publications(p_limit integer DEFAULT 4)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $refresh$
DECLARE item record; result jsonb; projection jsonb; done integer:=0; failed integer:=0;
 at_time timestamptz;
BEGIN
 IF current_user<>'postgres' THEN RAISE EXCEPTION 'administrator only' USING ERRCODE='42501';END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'invalid refresh limit';END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended('cwl-grind-public-refresh',0)) THEN
 RETURN jsonb_build_object('status','busy','refreshed',0,'failed',0);END IF;
 FOR item IN
 SELECT p.campaign_id,p.public_id,p.refreshed_at,a.clan_id,a.clan_tag,c.owner_user_id
 FROM private.cwl_grind_publications p
 JOIN public.cwl_activity_campaigns a ON a.id=p.campaign_id
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE p.published AND (p.payload->'official' IS NULL OR p.payload->'official'='null'::jsonb)
 AND (p.refreshed_at<=clock_timestamp()-interval '5 minutes' OR a.official IS NOT NULL)
 ORDER BY p.refreshed_at,p.campaign_id LIMIT p_limit
 LOOP
  BEGIN
   -- Same lock order as owner publish/withdraw: clan then campaign.
   PERFORM 1 FROM public.cwl_clans c WHERE c.id=item.clan_id AND c.clash_tag=item.clan_tag AND c.owner_user_id=item.owner_user_id FOR SHARE;
   IF NOT FOUND THEN CONTINUE;END IF;
   PERFORM 1 FROM public.cwl_activity_campaigns a WHERE a.id=item.campaign_id AND a.clan_id=item.clan_id AND a.clan_tag=item.clan_tag FOR UPDATE SKIP LOCKED;
   IF NOT FOUND THEN CONTINUE;END IF;
   PERFORM 1 FROM private.cwl_grind_publications p WHERE p.campaign_id=item.campaign_id AND p.public_id=item.public_id AND p.published AND p.refreshed_at=item.refreshed_at FOR UPDATE;
   IF NOT FOUND THEN CONTINUE;END IF;
   result:=private.cwl_activity_manage_internal(item.owner_user_id,item.clan_id,'read',item.campaign_id);
   at_time:=clock_timestamp();
   projection:=private.cwl_grind_public_payload(item.public_id,item.clan_id,item.clan_tag,result,at_time);
   IF jsonb_array_length(projection->'participants')>1000 THEN RAISE EXCEPTION 'publication participant limit';END IF;
   UPDATE private.cwl_grind_publications SET payload=projection,refreshed_at=at_time WHERE campaign_id=item.campaign_id;
   done:=done+1;
  EXCEPTION WHEN OTHERS THEN failed:=failed+1;
  END;
 END LOOP;
 RETURN jsonb_build_object('status','checked','refreshed',done,'failed',failed);
END
$refresh$;
REVOKE ALL ON FUNCTION private.cwl_grind_refresh_publications(integer) FROM PUBLIC,anon,authenticated,service_role;
-- Candidate schedule only; intentionally not activated in this migration.
-- Proposed: */5 * * * *, independent of collector cadence.
