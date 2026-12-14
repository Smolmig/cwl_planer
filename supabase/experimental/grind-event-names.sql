-- #431 Staging candidate after #480. Caller owns the transaction.
-- Save pg_get_functiondef before applying. Restore that exact definition
-- for rollback. No publication rewrite or modification of event receipts.
DO $patch$
DECLARE
 f regprocedure := 'private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)'::regprocedure;
 d text := pg_get_functiondef(f);
 acl aclitem[] := (SELECT proacl FROM pg_proc WHERE oid=f);
 a text := $old$players AS (
  SELECT r,private.cwl_grind_public_player_ref(p_public,r->>'tag') ref,
   CASE WHEN coalesce(r->>'name','')='' OR r->>'name'=r->>'tag' THEN
    'Spieler '||right(private.cwl_grind_public_player_ref(p_public,r->>'tag'),6)
    ELSE left(r->>'name',80) END display_name
  FROM source CROSS JOIN LATERAL jsonb_array_elements(rows) r
 )$old$;
 b text := $new$event_rows AS MATERIALIZED (
  SELECT r,private.cwl_grind_public_player_ref(p_public,r->>'tag') ref,
   CASE WHEN jsonb_typeof(r->'name')='string' AND btrim(r->>'name') NOT IN
    ('',r->>'tag','Spieler '||right(private.cwl_grind_public_player_ref(p_public,r->>'tag'),6))
    THEN left(btrim(r->>'name'),80) END current_name
  FROM source CROSS JOIN LATERAL jsonb_array_elements(rows) r
 ), missing AS MATERIALIZED (
  SELECT DISTINCT r->>'tag' tag FROM event_rows
  WHERE current_name IS NULL AND (r->>'tag') ~ '^#[0289PYLQGRJCUV]{3,15}$'
 ), historical AS MATERIALIZED (
  -- One pass for all missing participants. Never infer identity from a name.
  SELECT DISTINCT ON (x.tag) x.tag,
   CASE WHEN count(DISTINCT btrim(m->>'name'))=1 THEN left(min(btrim(m->>'name')),80) END display_name
  FROM public.cwl_profile_snapshots s
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.profile_json->'members')='array'
    THEN s.profile_json->'members' ELSE '[]'::jsonb END) m
  JOIN missing x ON x.tag=m->>'playerTag'
  WHERE EXISTS (SELECT FROM missing) AND s.clan_id=p_clan AND s.created_at<=p_at
   AND s.profile_json#>>'{cwlLive,clanTag}'=p_tag AND p_tag ~ '^#[0289PYLQGRJCUV]{3,15}$'
   AND jsonb_typeof(m->'name')='string' AND btrim(m->>'name') NOT IN
    ('',x.tag,'Spieler '||right(private.cwl_grind_public_player_ref(p_public,x.tag),6))
  GROUP BY x.tag,s.created_at,s.revision ORDER BY x.tag,s.created_at DESC,s.revision DESC
 ), prior_public AS MATERIALIZED (
  -- A rolling profile backup is not a permanent event name source. Retain the
  -- last already-public name for the same campaign, link, tenant, tag and ref.
  SELECT x.tag,CASE WHEN count(*)=1 THEN left(min(btrim(m->>'name')),80) END display_name
  FROM private.cwl_grind_publications p
  JOIN public.cwl_activity_campaigns ca ON ca.id=p.campaign_id AND ca.clan_id=p_clan AND ca.clan_tag=p_tag
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p.payload->'participants')='array'
    THEN p.payload->'participants' ELSE '[]'::jsonb END) m
  JOIN missing x ON x.tag=m->>'playerTag' AND m->>'id'=private.cwl_grind_public_player_ref(p_public,x.tag)
  WHERE EXISTS (SELECT FROM missing) AND p.published AND p.public_id=p_public
   AND p.campaign_id=(p_result->>'id')::uuid AND p.refreshed_at<=p_at
   AND jsonb_typeof(m->'name')='string' AND btrim(m->>'name') NOT IN
    ('',x.tag,'Name nicht erfasst','Spieler '||right(m->>'id',6))
  GROUP BY x.tag
 ), players AS (
  SELECT e.r,e.ref,coalesce(e.current_name,h.display_name,
    CASE WHEN h.tag IS NULL THEN pp.display_name END,'Name nicht erfasst') display_name
  FROM event_rows e LEFT JOIN historical h ON h.tag=e.r->>'tag'
  LEFT JOIN prior_public pp ON pp.tag=e.r->>'tag'
 )$new$;
 c text := $old$'awayLong',CASE WHEN private.cwl_grind_exception_current$old$;
 h text := $new$'away',CASE WHEN t.is_present IS FALSE AND t.last_observed_at BETWEEN p_at-interval '3 hours' AND p_at
    AND p_result->>'closedAt' IS NULL AND p_result->>'official' IS NULL
    AND NOT private.cwl_grind_exception_current((p_result->>'id')::uuid,p.r->>'tag',p_at)
    AND EXISTS (SELECT FROM public.cwl_clan_absence_observations ao
      WHERE ao.clan_id=p_clan AND ao.source_clash_tag=p_tag AND ao.player_tag=p.r->>'tag'
      AND ao.prior_visit_number=t.observed_visits AND ao.return_observed_at IS NULL
      AND ao.leave_observed_at<=t.last_observed_at AND ao.last_absent_observed_at=t.last_observed_at)
    THEN true END,
   'awayLong',CASE WHEN private.cwl_grind_exception_current$new$;
BEGIN
 IF to_regprocedure('public.cwl_grind_confirm_handover(uuid,uuid,bigint,boolean)') IS NULL
    OR strpos(d,'''playerTag'',CASE WHEN (p.r->>''tag'')')=0
    OR (SELECT prosecdef FROM pg_proc WHERE oid=f)
    OR has_function_privilege('anon',f,'execute') OR has_function_privilege('authenticated',f,'execute')
    OR has_function_privilege('service_role',f,'execute') THEN RAISE EXCEPTION 'Check #480, #481 and projection privileges'; END IF;
 IF strpos(d,b)>0 AND strpos(d,h)>0 THEN RETURN; END IF;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 OR (length(d)-length(replace(d,c,'')))/length(c)<>1
 THEN RAISE EXCEPTION 'Unexpected projection'; END IF;
 EXECUTE replace(replace(d,a,b),c,h);
 IF acl IS DISTINCT FROM (SELECT proacl FROM pg_proc WHERE oid=f) THEN RAISE EXCEPTION 'ACL changed'; END IF;
END $patch$;
