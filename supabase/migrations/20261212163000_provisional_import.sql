-- Retain the audited canonical RPC, including invoker privileges, tenant lock,
-- attack-order remapping and post-write capacity checks. Fail on schema drift.
do $patch$
declare
 src text := pg_get_functiondef('public.cwl_import_clashperk_canonical_atomic(uuid,jsonb)'::regprocedure);
 needle text := $n$if v_payload_attack_count=v_candidate_attack_count and
        v_payload_signature=v_candidate_signature then$n$;
begin
 if position(needle in src)=0 or position('and w.finalized=true' in src)=0 then
   raise exception 'Unexpected canonical importer version';
 end if;
 src:=replace(src,'and w.finalized=true','and (w.finalized or v_api_candidate_count=1)');
 src:=replace(src,needle,$n$if (v_api_candidate.finalized and v_payload_attack_count=v_candidate_attack_count and
        v_payload_signature=v_candidate_signature) or (
      not v_api_candidate.finalized and not v_api_candidate.missed_log_complete
      and v_api_candidate.source_clash_tag=v_clan_tag
      and v_candidate_attack_count>=2
      and jsonb_array_length(v_api_candidate.roster_tags)=v_team
      and not exists(select from public.cwl_stat_missed m where m.clan_id=p_clan and m.war_key=v_api_candidate.war_key)
      and not exists (
        select value from jsonb_array_elements(v_candidate_signature)
        except all select value from jsonb_array_elements(v_payload_signature)
      )
      and not exists (
        select from public.cwl_stat_attacks a
        join jsonb_to_recordset(p_payload->'attacks') b(war_key text,attacker_tag text,defender_tag text,attacker_th int,defender_th int)
          on b.war_key=v_key and b.attacker_tag=a.attacker_tag and b.defender_tag=a.defender_tag
        where a.clan_id=p_clan and a.war_key=v_api_candidate.war_key
          and (a.attacker_th<>b.attacker_th or a.defender_th<>b.defender_th)
      )
      and not exists (
        select from (
          select player,sum(n) slots from (
            select x->>'attacker_tag' player,1 n from jsonb_array_elements(p_payload->'attacks') x where x->>'war_key'=v_key
            union all
            select x->>'player_tag',(x->>'missed_count')::int from jsonb_array_elements(p_payload->'missed') x where x->>'war_key'=v_key
          ) entries group by player
        ) balance full join jsonb_array_elements_text(v_api_candidate.roster_tags) r(player) using(player)
        where r.player is null or slots is distinct from (case when v_type='normal' then 2 else 1 end)
      )
     ) then$n$);
 execute src;
end
$patch$;
