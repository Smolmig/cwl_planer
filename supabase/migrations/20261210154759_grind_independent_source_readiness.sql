-- Isolated candidate: separate per-mode overrides, NULL preserves legacy flag.
-- Capture and existing saved goal evaluation are unchanged. Only goal creation/edit readiness.
ALTER TABLE private.cwl_grind_battle_control
 ADD COLUMN home_goals_enabled boolean,
 ADD COLUMN ranked_goals_enabled boolean,
 ADD COLUMN legend_goals_enabled boolean;
CREATE OR REPLACE FUNCTION private.cwl_grind_source_ready(p_metric text)
 RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $function$
 SELECT coalesce((SELECT enabled AND CASE
 WHEN p_metric='clanGamesPoints' THEN games_goals_enabled
 WHEN p_metric IN ('homeAttacks','homeStars','homeTriples') THEN coalesce(home_goals_enabled,battle_goals_enabled)
 WHEN p_metric IN ('rankedAttacks','rankedStars','rankedTriples') THEN coalesce(ranked_goals_enabled,battle_goals_enabled)
 WHEN p_metric IN ('legendAttacks','legendStars') THEN coalesce(legend_goals_enabled,battle_goals_enabled)
 ELSE false END FROM private.cwl_grind_battle_control WHERE singleton),false)
$function$;
REVOKE ALL ON FUNCTION private.cwl_grind_source_ready(text) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.cwl_activity_manage_internal(p_actor uuid, p_clan uuid, p_action text, p_id uuid DEFAULT NULL::uuid, p_revision bigint DEFAULT NULL::bigint, p_title text DEFAULT NULL::text, p_start date DEFAULT NULL::date, p_end date DEFAULT NULL::date, p_rules jsonb DEFAULT NULL::jsonb, p_decisions jsonb DEFAULT NULL::jsonb, p_witness text DEFAULT NULL::text, p_player text DEFAULT NULL::text, p_discord boolean DEFAULT NULL::boolean)

 RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrap$
 WITH checked AS MATERIALIZED (
  SELECT private.cwl_activity_manage_internal_timed(p_actor,p_clan,p_action,p_id,p_revision,p_title,p_start,p_end,p_rules,p_decisions,p_witness,p_player,p_discord,NULL,NULL) AS payload
 )
 SELECT CASE WHEN p_action='capabilities' THEN payload||jsonb_build_object(
 'homeAvailable',private.cwl_grind_source_ready('homeAttacks'),
 'rankedAvailable',private.cwl_grind_source_ready('rankedAttacks'),
 'legendAvailable',private.cwl_grind_source_ready('legendAttacks'),
 'battleAvailable',private.cwl_grind_source_ready('homeAttacks') AND private.cwl_grind_source_ready('rankedAttacks') AND private.cwl_grind_source_ready('legendAttacks'))
 ELSE payload END FROM checked
$wrap$;
REVOKE ALL ON FUNCTION private.cwl_activity_manage_internal(uuid,uuid,text,uuid,bigint,text,date,date,jsonb,jsonb,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
