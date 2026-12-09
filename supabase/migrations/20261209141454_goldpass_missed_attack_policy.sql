-- Additive CWL raffle rules. Deploy together with the updated UI after CI.
-- Legacy rules without the optional weights retain exactly their prior meaning.
-- Stored official JSON, existing rows and privileges are not modified.
create or replace function private.cwl_goldpass_validate(p_rules jsonb,p_eligibility jsonb)
returns void language plpgsql immutable security invoker set search_path to '' as $$
declare k text; v jsonb; lim int;
begin
 if jsonb_typeof(p_rules) is distinct from 'object' or jsonb_typeof(p_eligibility) is distinct from 'object' or
    octet_length(p_rules::text)>4096 or octet_length(p_eligibility::text)>65536 or
    not (p_rules ?& array['minimumType','minimum','base','one','two','three','perStar','requireDiscord']) or
    exists(select 1 from jsonb_object_keys(p_rules) as keys(key) where keys.key not in ('minimumType','minimum','base','one','two','three','perStar','requireDiscord','perAttack','highBonus','perfectBonus','excludeMissed')) or
    coalesce(p_rules->>'minimumType','') not in ('none','triples','stars','attacks') or
    jsonb_typeof(p_rules->'requireDiscord') is distinct from 'boolean' or
    (p_rules ? 'excludeMissed' and jsonb_typeof(p_rules->'excludeMissed') is distinct from 'boolean')
 then raise exception 'invalid_goldpass_rules' using errcode='22023';end if;
 lim:=case p_rules->>'minimumType' when 'none' then 0 when 'stars' then 21 else 7 end;
 if jsonb_typeof(p_rules->'minimum') is distinct from 'number' or
    coalesce(p_rules->>'minimum','') !~ '^[0-9]{1,2}$' or (p_rules->>'minimum')::int>lim
 then raise exception 'invalid_goldpass_minimum' using errcode='22023';end if;
 foreach k in array array['base','one','two','three','perStar','perAttack','highBonus','perfectBonus'] loop
  if k in ('perAttack','highBonus','perfectBonus') and not (p_rules ? k) then continue;end if;
  if jsonb_typeof(p_rules->k) is distinct from 'number' or coalesce(p_rules->>k,'') !~ '^([0-9]|[1-9][0-9]|100)$'
  then raise exception 'invalid_goldpass_weight' using errcode='22023';end if;
 end loop;
 if (select count(*) from jsonb_object_keys(p_eligibility))>350 then raise exception 'invalid_goldpass_eligibility' using errcode='22023';end if;
 for k,v in select key,value from jsonb_each(p_eligibility) loop
  if k !~ '^#[0289PYLQGRJCUV]{3,15}$' or jsonb_typeof(v) is distinct from 'object' or
    exists(select 1 from jsonb_each(v) e where e.key not in ('organizer','excluded','discord','override','missedException') or jsonb_typeof(e.value)<>'boolean')
  then raise exception 'invalid_goldpass_eligibility' using errcode='22023';end if;
 end loop;
end;
$$;

create or replace function private.cwl_goldpass_preview(evidence jsonb,rules jsonb,eligibility jsonb)
returns jsonb language sql immutable security invoker set search_path to '' as $$
 with p as (
  select value as player,coalesce(eligibility->(value->>'tag'),'{}'::jsonb) as decision
  from jsonb_array_elements(evidence->'players')
 ), conditions as (
  select *,case
   when decision->'organizer'='true'::jsonb then 'organizer'
   when decision->'excluded'='true'::jsonb then 'manual_exclusion'
   when rules->'requireDiscord'='true'::jsonb and decision->'discord' is distinct from 'true'::jsonb then 'discord_unconfirmed'
   when decision->'override' is distinct from 'true'::jsonb and
    (case rules->>'minimumType' when 'triples' then (player->>'three')::int when 'stars' then (player->>'stars')::int
      when 'attacks' then (player->>'attacks')::int else 0 end)<(rules->>'minimum')::int then 'minimum_not_met'
   when rules->'excludeMissed'='true'::jsonb and coalesce((player->>'missed')::int,0)>0
    and decision->'missedException' is distinct from 'true'::jsonb then 'missed_attack'
   else null end reason
  from p
 ), weights as (
  select player,decision,reason,case when reason is not null then 0 else
   (rules->>'base')::int+(rules->>'one')::int*(player->>'one')::int+
   (rules->>'two')::int*(player->>'two')::int+(rules->>'three')::int*(player->>'three')::int+
   (rules->>'perStar')::int*(player->>'stars')::int+
   coalesce((rules->>'perAttack')::int,0)*(player->>'attacks')::int+
   case when (player->>'stars')::int>=case when evidence->>'warCount'='5' then 14 else 19 end then coalesce((rules->>'highBonus')::int,0) else 0 end+
   case when (player->>'stars')::int>=case when evidence->>'warCount'='5' then 15 else 21 end then coalesce((rules->>'perfectBonus')::int,0) else 0 end end as tickets from conditions
 ), pool as (select coalesce(sum(tickets),0)::int total from weights)
 select jsonb_build_object('total',pool.total,'rows',coalesce(
   (select jsonb_agg(player||jsonb_build_object('decision',decision,'tickets',tickets,
     'eligible',tickets>0,'reason',coalesce(reason,case when tickets=0 then 'no_tickets' else '' end),
     'probability',case when pool.total>0 then tickets::numeric/pool.total else 0 end)
     order by player->>'tag') from weights),'[]'::jsonb)) from pool;
$$;

