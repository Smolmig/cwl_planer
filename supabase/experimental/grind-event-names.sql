-- #431 Review only. Run after #481 in isolated staging. No backfill.
-- Replace only the fallback inside the existing private, invoker-rights function.
BEGIN;
DO $patch$
DECLARE
 f regprocedure := 'private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)'::regprocedure;
 d text := pg_get_functiondef(f);
 a text := $old$CASE WHEN coalesce(r->>'name','')='' OR r->>'name'=r->>'tag' THEN
    'Spieler '||right(private.cwl_grind_public_player_ref(p_public,r->>'tag'),6)
    ELSE left(r->>'name',80) END display_name$old$;
 b text := $new$coalesce(
    nullif(nullif(left(btrim(r->>'name'),80),''),r->>'tag'),
    (SELECT CASE WHEN count(DISTINCT btrim(m->>'name'))=1 THEN left(min(btrim(m->>'name')),80) END
     FROM public.cwl_profile_snapshots s
     CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.profile_json->'members')='array'
       THEN s.profile_json->'members' ELSE '[]'::jsonb END) m
     WHERE s.clan_id=p_clan AND s.created_at<=p_at
       AND s.profile_json#>>'{cwlLive,clanTag}'=p_tag
       AND m->>'playerTag'=r->>'tag' AND (r->>'tag') ~ '^#[0289PYLQGRJCUV]{3,15}$'
       AND jsonb_typeof(m->'name')='string' AND btrim(m->>'name') NOT IN ('',r->>'tag')
     GROUP BY s.created_at,s.revision ORDER BY s.created_at DESC,s.revision DESC LIMIT 1),
    'Name nicht erfasst') display_name$new$;
BEGIN
 IF strpos(d,b)=0 THEN
  IF (length(d)-length(replace(d,a,'')))/length(a)<>1 OR strpos(d,'''playerTag''')=0
   THEN RAISE EXCEPTION 'Unexpected projection. Check #481 and #480 first'; END IF;
  EXECUTE replace(d,a,b);
 END IF;
 IF has_function_privilege('anon',f,'execute') OR has_function_privilege('authenticated',f,'execute')
   OR has_function_privilege('service_role',f,'execute') THEN RAISE EXCEPTION 'unexpected projection grants'; END IF;
END $patch$;
COMMIT;
