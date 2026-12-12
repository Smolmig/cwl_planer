-- Preserve the existing authorized, atomic import and enrich only missing
-- town hall fields on independently matched ClashPerk attack rows.
create function public.cwl_import_clashperk_enriched_atomic(p_clan uuid, p_payload jsonb)
returns jsonb language plpgsql security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
  v_enriched integer;
begin
  -- This call verifies clan membership, matches old attack keys and holds
  -- the clan import transaction lock until the metadata update also commits.
  v_result := public.cwl_import_clashperk_canonical_atomic(p_clan, p_payload);

  update public.cwl_stat_attacks as saved
    set attacker_th = coalesce(saved.attacker_th, incoming.attacker_th),
        defender_th = coalesce(saved.defender_th, incoming.defender_th)
  from pg_catalog.jsonb_to_recordset(p_payload->'attacks') as incoming(
    war_key text, attacker_tag text, attack_order integer, defender_tag text,
    stars integer, destruction integer, attacker_th integer, defender_th integer
  )
  join public.cwl_stat_wars as war on war.clan_id=p_clan
    and war.war_key=incoming.war_key and war.source='import'
  where saved.clan_id=p_clan and saved.war_key=incoming.war_key
    and saved.attacker_tag=upper(incoming.attacker_tag)
    and saved.attack_order=incoming.attack_order
    and upper(saved.defender_tag)=upper(incoming.defender_tag)
    and saved.stars=incoming.stars and saved.destruction=incoming.destruction
    and (saved.attacker_th is null and incoming.attacker_th is not null
      or saved.defender_th is null and incoming.defender_th is not null);
  get diagnostics v_enriched = row_count;
  return v_result || pg_catalog.jsonb_build_object('enrichedAttacks',v_enriched);
end
$$;

revoke all on function public.cwl_import_clashperk_enriched_atomic(uuid,jsonb)
  from public, anon, authenticated;
grant execute on function public.cwl_import_clashperk_enriched_atomic(uuid,jsonb)
  to authenticated;
