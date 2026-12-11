-- EXPERIMENTAL: anonymous write-only Grind support intake.
-- No public reads, no GitHub credentials, no changes to qualification or draw.
CREATE TABLE private.cwl_grind_problem_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 campaign_id uuid NOT NULL REFERENCES public.cwl_activity_campaigns(id) ON DELETE CASCADE,
 request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 player_ref text CHECK(player_ref IS NULL OR player_ref ~ '^[0-9a-f]{24}$'),
 player_name text CHECK(player_name IS NULL OR char_length(player_name)<=80),
 area text NOT NULL CHECK(area IN ('general','donations','wars','raid','ranked','multiplayer','games','tickets','display')),
 description text NOT NULL CHECK(char_length(description) BETWEEN 5 AND 1200 AND octet_length(description)<=4800),
 public_refreshed_at timestamptz NOT NULL,
 resolved_at timestamptz,
 UNIQUE(campaign_id,request_id)
);
ALTER TABLE private.cwl_grind_problem_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_problem_reports FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX cwl_grind_problem_reports_campaign_time ON private.cwl_grind_problem_reports(campaign_id,created_at DESC);
CREATE INDEX cwl_grind_problem_reports_time ON private.cwl_grind_problem_reports(created_at);
CREATE FUNCTION public.cwl_grind_report_submit(p_public uuid,p_request uuid,p_player text,p_area text,p_description text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $submit$
DECLARE pub record; chosen jsonb; body text; prior record; receipt uuid; at_time timestamptz:=clock_timestamp();
BEGIN
 IF p_public IS NULL OR p_request IS NULL OR p_area IS NULL OR p_area NOT IN ('general','donations','wars','raid','ranked','multiplayer','games','tickets','display')
 OR (p_player IS NOT NULL AND p_player !~ '^[0-9a-f]{24}$') OR p_description IS NULL
 OR octet_length(p_description)>4800 OR char_length(p_description)>1200 THEN
  RETURN jsonb_build_object('status','invalid');
 END IF;
 body:=btrim(p_description);
 IF char_length(body)<5 THEN RETURN jsonb_build_object('status','invalid'); END IF;
 -- No publication existence details beyond the already public availability.
 SELECT p.campaign_id,p.payload,p.refreshed_at INTO pub
 FROM private.cwl_grind_publications p JOIN public.cwl_activity_campaigns a ON a.id=p.campaign_id
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE p.public_id=p_public AND p.published
 AND a.end_date >= (at_time AT TIME ZONE 'Europe/Vienna')::date-14
 FOR SHARE OF p;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 IF p_player IS NOT NULL THEN
  SELECT x INTO chosen FROM jsonb_array_elements(pub.payload->'participants') x WHERE x->>'id'=p_player LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','invalid'); END IF;
 END IF;
 -- Serialize only report submissions for this campaign, not tracking or draws.
 -- Repeated retries are idempotent; client identifiers are untrusted.
 IF NOT pg_try_advisory_xact_lock(hashtextextended('cwl-grind-report-global',0)) THEN
  RETURN jsonb_build_object('status','busy');
 END IF;
 SELECT r.id,r.player_ref,r.area,r.description INTO prior FROM private.cwl_grind_problem_reports r
 WHERE r.campaign_id=pub.campaign_id AND r.request_id=p_request;
 IF FOUND THEN
  IF prior.player_ref IS DISTINCT FROM p_player OR prior.area<>p_area OR prior.description<>body THEN RETURN jsonb_build_object('status','invalid'); END IF;
  RETURN jsonb_build_object('status','accepted','receipt',prior.id);
 END IF;
 SELECT r.id INTO receipt FROM private.cwl_grind_problem_reports r WHERE r.campaign_id=pub.campaign_id
 AND r.player_ref IS NOT DISTINCT FROM p_player AND r.area=p_area AND r.description=body
 AND r.created_at>at_time-interval '15 minutes' ORDER BY r.created_at DESC LIMIT 1;
 IF FOUND THEN RETURN jsonb_build_object('status','accepted','receipt',receipt); END IF;
 -- Global bounded anonymous intake per published event. No claim that a
 -- selected player is authenticated. Never use reports as activity evidence.
 IF (SELECT count(*) FROM private.cwl_grind_problem_reports r WHERE r.created_at>at_time-interval '1 day')>=250
 OR (SELECT count(*) FROM private.cwl_grind_problem_reports r WHERE r.campaign_id=pub.campaign_id)>=500
 OR (SELECT count(*) FROM private.cwl_grind_problem_reports r WHERE r.campaign_id=pub.campaign_id AND r.created_at>at_time-interval '1 hour')>=20
 OR (SELECT count(*) FROM private.cwl_grind_problem_reports r WHERE r.campaign_id=pub.campaign_id AND r.created_at>at_time-interval '1 day')>=100 THEN
  RETURN jsonb_build_object('status','limited');
 END IF;
 INSERT INTO private.cwl_grind_problem_reports(campaign_id,request_id,player_ref,player_name,area,description,public_refreshed_at)
 VALUES(pub.campaign_id,p_request,p_player,chosen->>'name',p_area,body,pub.refreshed_at)
 RETURNING id INTO receipt;
 RETURN jsonb_build_object('status','accepted','receipt',receipt);
END $submit$;
REVOKE ALL ON FUNCTION public.cwl_grind_report_submit(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_report_submit(uuid,uuid,text,text,text) TO anon,authenticated;

-- Authenticated owner only. No raw player tag or public-link token returned.
CREATE FUNCTION public.cwl_grind_report_manage(p_clan uuid,p_campaign uuid,p_action text DEFAULT 'list',p_report uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $manage$
DECLARE actor uuid:=auth.uid(); out jsonb;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.cwl_activity_campaigns a JOIN public.cwl_clans c ON c.id=a.clan_id
 WHERE a.id=p_campaign AND a.clan_id=p_clan AND c.owner_user_id=actor AND c.clash_tag=a.clan_tag)
 THEN RAISE EXCEPTION 'report unavailable' USING ERRCODE='42501'; END IF;
 IF p_action='resolve' OR p_action='reopen' THEN
  UPDATE private.cwl_grind_problem_reports SET resolved_at=CASE WHEN p_action='resolve' THEN clock_timestamp() ELSE NULL END
  WHERE campaign_id=p_campaign AND id=p_report;
  IF NOT FOUND THEN RAISE EXCEPTION 'report unavailable' USING ERRCODE='42501'; END IF;
 ELSIF p_action<>'list' OR p_action IS NULL THEN RAISE EXCEPTION 'invalid report action'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'createdAt',r.created_at,'playerName',r.player_name,'area',r.area,
 'description',r.description,'dataAsOf',r.public_refreshed_at,'resolvedAt',r.resolved_at) ORDER BY (r.resolved_at IS NOT NULL),r.created_at DESC),'[]'::jsonb) INTO out
 FROM private.cwl_grind_problem_reports r WHERE r.campaign_id=p_campaign;
 RETURN out;
END $manage$;
REVOKE ALL ON FUNCTION public.cwl_grind_report_manage(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_report_manage(uuid,uuid,text,uuid) TO authenticated;
