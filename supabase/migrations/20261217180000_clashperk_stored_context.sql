-- #269/#468: editor-only, read-only access to ALREADY STORED ClashPerk source observations so that
-- separately delivered CWL Stats / single-weekend Raid files can be matched to an existing UNIQUE
-- record. Runs as the caller (RLS policy cp_editor_read still applies), exposes only the minimal
-- fields needed for matching, never writes, never changes grants of existing objects.
begin;
create function public.cwl_clashperk_stored_context(p_clan uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare ct text;
begin
 select upper(clash_tag) into ct from public.cwl_clans where id=p_clan;
 if auth.uid() is null or ct is null or not coalesce(private.cwl_can_edit(p_clan),false)
 then raise exception 'Not authorized' using errcode='42501'; end if;
 return jsonb_build_object(
  'hits',coalesce((select jsonb_agg(jsonb_build_object('war_key',e.scope,'order',e.subject,'data',e.data-array['league','enemyLeague']::text[]) order by e.scope,e.subject::int)
    from private.cwl_clashperk_evidence e join public.cwl_stat_wars w on w.clan_id=e.clan_id and w.war_key=e.scope
    where e.clan_id=p_clan and e.source_clash_tag=ct and e.kind='hit' and w.war_type='cwl' and w.source='import'),'[]'::jsonb),
  'capital',coalesce((select jsonb_agg(jsonb_build_object('scope',e.scope,'data',jsonb_build_object('loot',e.data->'loot','attacks',e.data->'attacks')) order by e.scope)
    from private.cwl_clashperk_evidence e
    where e.clan_id=p_clan and e.source_clash_tag=ct and e.kind='capital' and e.scope~'^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'),'[]'::jsonb));
end $$;
revoke all on function public.cwl_clashperk_stored_context(uuid) from public,anon,authenticated;
grant execute on function public.cwl_clashperk_stored_context(uuid) to authenticated;
commit;
