-- EXPERIMENTAL: cached public event projection. Only the owner publishes.
-- No visitor triggers a qualification calculation or accesses raw tables.
CREATE TABLE private.cwl_grind_publications (
 campaign_id uuid PRIMARY KEY REFERENCES public.cwl_activity_campaigns(id) ON DELETE CASCADE,
 public_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 published boolean NOT NULL DEFAULT true,
 refreshed_at timestamptz NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND octet_length(payload::text)<=1048576)
);
ALTER TABLE private.cwl_grind_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.cwl_grind_publications FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.cwl_grind_public_player_ref(p_public uuid,p_tag text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path='' AS $ref$
 SELECT substr(encode(sha256(convert_to(p_public::text||'|'||p_tag,'UTF8')),'hex'),1,24)
$ref$;
REVOKE ALL ON FUNCTION private.cwl_grind_public_player_ref(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.cwl_grind_public_payload(p_public uuid,p_clan uuid,p_tag text,p_result jsonb,p_at timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $projection$
 WITH source AS (
  SELECT coalesce(p_result->'official'->'rows',p_result->'rows','[]'::jsonb) rows,
   coalesce(p_result->'official'->'pool',p_result->'pool','[]'::jsonb) pool,
   p_result->'official' official
 ), allowed AS (
  SELECT ARRAY['donations','cwStars','cwAttacks','cwTriples','raidCompletedWeekends',
  'rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples','clanGamesPoints','discord','voted'] keys
 ), players AS (
  SELECT r,private.cwl_grind_public_player_ref(p_public,r->>'tag') ref,
   CASE WHEN coalesce(r->>'name','')='' OR r->>'name'=r->>'tag' THEN
    'Spieler '||right(private.cwl_grind_public_player_ref(p_public,r->>'tag'),6)
    ELSE left(r->>'name',80) END display_name
  FROM source CROSS JOIN LATERAL jsonb_array_elements(rows) r
 ), public_rows AS (
  SELECT jsonb_build_object('id',p.ref,'name',p.display_name,'status',p.r->>'status',
   'checks',coalesce((SELECT jsonb_agg(jsonb_build_object('metric',c->>'metric','minimum',c->'minimum',
    'value',c->'value','status',c->>'status','coverage',coalesce(c->>'coverage',p.r->'evidence'->(c->>'metric')->>'coverage','unknown')) ORDER BY ord)
    FROM jsonb_array_elements(coalesce(p.r->'checks','[]'::jsonb)) WITH ORDINALITY x(c,ord),allowed a WHERE c->>'metric'=ANY(a.keys)),'[]'::jsonb),
   'qualification',CASE WHEN p.r ? 'qualification' THEN jsonb_build_object(
    'optionalMet',p.r#>'{qualification,optionalMet}','minimumOptionalCategories',p.r#>'{qualification,minimumOptionalCategories}',
    'baseTickets',p.r#>'{qualification,baseTickets}','bonusTickets',p.r#>'{qualification,bonusTickets}',
    'bonusPending',p.r#>'{qualification,bonusPending}') ELSE NULL END,
   'tickets',coalesce((SELECT coalesce((x->>'tickets')::int,1) FROM source CROSS JOIN LATERAL jsonb_array_elements(pool) x WHERE x->>'tag'=p.r->>'tag'),0),
   'sources',jsonb_build_object(
    'donations',jsonb_build_object('lastObservedAt',t.last_donations_at,'kind','counter_observation'),
    'wars',jsonb_build_object('lastObservedAt',NULL,'kind','unknown'),
    'raid',jsonb_build_object('lastObservedAt',raid.observed_at,'kind','ended_raid_evidence'),
    'battle',jsonb_build_object('lastObservedAt',bt.last_poll_at,'lastCleanAt',bt.last_clean_at,'quality',bt.last_quality,'kind','poll'),
    'games',jsonb_build_object('lastObservedAt',g.observed_at,'kind','counter_observation')
   )) row,p.ref,p.display_name
  FROM players p
  LEFT JOIN public.cwl_clan_member_tenure t ON t.clan_id=p_clan AND t.source_clash_tag=p_tag AND t.player_tag=p.r->>'tag'
  LEFT JOIN private.cwl_grind_battle_poll_status bt ON bt.clan_id=p_clan AND bt.source_clash_tag=p_tag AND bt.player_tag=p.r->>'tag'
  LEFT JOIN private.cwl_grind_games_baseline g ON g.clan_id=p_clan AND g.source_clash_tag=p_tag AND g.player_tag=p.r->>'tag'
  LEFT JOIN LATERAL (SELECT max(o.observed_at) observed_at FROM private.cwl_grind_raid_observations o
   WHERE o.clan_id=p_clan AND o.source_clash_tag=p_tag AND EXISTS(SELECT 1 FROM jsonb_array_elements(o.members) m WHERE m->>'tag'=p.r->>'tag')) raid ON true
 ), public_pool AS (
  SELECT jsonb_build_object('id',p.ref,'name',p.display_name,'tickets',coalesce((x->>'tickets')::int,1)) row,ord
  FROM source CROSS JOIN LATERAL jsonb_array_elements(pool) WITH ORDINALITY q(x,ord)
  JOIN players p ON p.r->>'tag'=x->>'tag'
 )
 SELECT jsonb_build_object('schemaVersion',1,'title',p_result->>'title','start',p_result->>'start','end',p_result->>'end','refreshedAt',p_at,
  'rules',coalesce((SELECT jsonb_agg(jsonb_build_object('metric',x->>'metric','minimum',x->'minimum') ORDER BY ord)
    FROM jsonb_array_elements(p_result->'rules') WITH ORDINALITY q(x,ord),allowed a WHERE x->>'metric'=ANY(a.keys)),'[]'::jsonb),
  'qualificationPolicy',(SELECT x->'minimum' FROM jsonb_array_elements(p_result->'rules') x WHERE x->>'metric'='qualificationPolicy'),
  'onePerPerson',p_result->'rules' @> '[{"metric":"onePerPerson","minimum":true}]'::jsonb,
  'participants',coalesce((SELECT jsonb_agg(row ORDER BY display_name,ref) FROM public_rows),'[]'::jsonb),
  'totalTickets',coalesce((SELECT sum((row->>'tickets')::int) FROM public_pool),0),
  'official',CASE WHEN source.official IS NOT NULL AND source.official<>'null'::jsonb THEN jsonb_build_object(
   'drawnAt',source.official->'drawnAt','winnerId',private.cwl_grind_public_player_ref(p_public,source.official#>>'{winner,tag}'),
   'ticket',source.official->'ticket','pool',coalesce((SELECT jsonb_agg(row ORDER BY ord) FROM public_pool),'[]'::jsonb)) ELSE NULL END)
 FROM source
$projection$;
REVOKE ALL ON FUNCTION private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

-- Owner-only publication control. Use the existing authoritative owner read,
-- never accept a browser-supplied snapshot. Refresh retains the same link.
-- Withdrawal leaves the cached payload inaccessible; republish rotates link.
CREATE FUNCTION public.cwl_grind_publication_manage(p_clan uuid,p_campaign uuid,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $manage$
DECLARE c public.cwl_activity_campaigns%ROWTYPE; saved private.cwl_grind_publications%ROWTYPE; actor uuid:=auth.uid();
 result jsonb; token uuid; now_at timestamptz:=clock_timestamp(); payload jsonb;
BEGIN
 IF actor IS NULL OR p_action IS NULL OR p_action NOT IN ('status','publish','refresh','withdraw')
 THEN RAISE EXCEPTION 'invalid publication request' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM public.cwl_clans x WHERE x.id=p_clan AND x.owner_user_id=actor FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'publication owner only' USING ERRCODE='42501';END IF;
 SELECT a.* INTO c FROM public.cwl_activity_campaigns a JOIN public.cwl_clans x ON x.id=a.clan_id AND x.clash_tag=a.clan_tag
 WHERE a.id=p_campaign AND a.clan_id=p_clan FOR UPDATE OF a;
 IF NOT FOUND THEN RAISE EXCEPTION 'publication unavailable' USING ERRCODE='42501';END IF;
 SELECT * INTO saved FROM private.cwl_grind_publications WHERE campaign_id=c.id;
 IF p_action='status' THEN
  RETURN jsonb_build_object('published',coalesce(saved.published,false),'publicId',CASE WHEN saved.published THEN saved.public_id END,'refreshedAt',saved.refreshed_at);
 END IF;
 IF p_action='withdraw' THEN
  UPDATE private.cwl_grind_publications SET published=false WHERE campaign_id=c.id;
  RETURN jsonb_build_object('published',false);
 END IF;
 IF p_action='refresh' AND saved.published IS DISTINCT FROM true THEN RAISE EXCEPTION 'publication not enabled';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(c.rules) r WHERE coalesce(r->>'metric','') NOT IN
 ('donations','cwStars','cwAttacks','cwTriples','raidCompletedWeekends','rankedAttacks','rankedStars','rankedTriples','legendAttacks','legendStars','homeAttacks','homeStars','homeTriples','clanGamesPoints','discord','voted','onePerPerson','qualificationPolicy'))
 THEN RAISE EXCEPTION 'legacy campaign cannot be published';END IF;
 token:=CASE WHEN saved.published THEN saved.public_id ELSE gen_random_uuid() END;
 result:=private.cwl_activity_manage(p_clan,'read',c.id);
 payload:=private.cwl_grind_public_payload(token,p_clan,c.clan_tag,result,now_at);
 IF jsonb_array_length(payload->'participants')>1000 THEN RAISE EXCEPTION 'publication participant limit';END IF;
 INSERT INTO private.cwl_grind_publications AS old(campaign_id,public_id,published,refreshed_at,payload)
 VALUES(c.id,token,true,now_at,payload)
 ON CONFLICT(campaign_id) DO UPDATE SET public_id=excluded.public_id,published=true,refreshed_at=excluded.refreshed_at,payload=excluded.payload;
 RETURN jsonb_build_object('published',true,'publicId',token,'refreshedAt',now_at);
END
$manage$;
REVOKE ALL ON FUNCTION public.cwl_grind_publication_manage(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_publication_manage(uuid,uuid,text) TO authenticated;

-- One indexed cached lookup. An unknown, withdrawn or relinked event is
-- indistinguishable. No actor, tags, campaign ID, notes, witness or raw rows.
CREATE FUNCTION public.cwl_grind_public_read(p_public uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $public$
 SELECT p.payload FROM private.cwl_grind_publications p
 JOIN public.cwl_activity_campaigns a ON a.id=p.campaign_id
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE p.public_id=p_public AND p.published
$public$;
REVOKE ALL ON FUNCTION public.cwl_grind_public_read(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_public_read(uuid) TO anon,authenticated;
