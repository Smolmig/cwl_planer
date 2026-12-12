-- Only the existing collector writes this projection. No draw RPC reads it.
alter table public.cwl_stat_wars add column report jsonb
 check (jsonb_typeof(report)='object' and octet_length(report::text)<=262144);
alter table private.cwl_grind_publications add column live_progress jsonb not null default '{}';

create function public.cwl_live_scopes()
returns table(clan_id uuid,game_tag text,war boolean,raid boolean)
language sql stable security definer set search_path='' as $$
 with events as (
  select a.clan_id, bool_or(r->>'metric' in ('cwStars','cwAttacks','cwTriples')) cw,
    bool_or(r->>'metric'='raidCompletedWeekends') raids
  from public.cwl_activity_campaigns a join private.cwl_grind_publications p on p.campaign_id=a.id and p.published
  join public.cwl_clans c on c.id=a.clan_id and c.clash_tag=a.clan_tag
  cross join lateral jsonb_array_elements(a.rules) r
  where now()>=a.start_at and now()<a.end_at and a.official is null
  group by a.clan_id
 ), due as (
  select c.id,c.clash_tag,coalesce(e.cw,false) or exists(
    select from public.cwl_stat_wars w where w.clan_id=c.id and w.source='api'
    and w.source_clash_tag=c.clash_tag and w.war_type='normal' and not w.finalized
    and w.started_at>now()-interval '3 days' and w.report->>'end' is not null
    and (w.report->>'end')::timestamptz between now()-interval '35 minutes' and now()+interval '10 minutes'
  ) cw, coalesce(e.raids,false) and extract(isodow from now() at time zone 'UTC') in (5,6,7,1) raids
  from public.cwl_clans c left join events e on e.clan_id=c.id
 ) select * from due where cw or raids
$$;

create function public.cwl_cache_live_progress(p_clan uuid,p_tag text,p_raid jsonb,p_at timestamptz)
returns int language plpgsql security definer set search_path='' as $$
declare n int;
begin
 if p_at is null or abs(extract(epoch from now()-p_at))>120 then return 0; end if;
 with events as (
  select p.public_id,p.campaign_id,p.payload,a.start_at,a.end_at,a.rules
  from private.cwl_grind_publications p join public.cwl_activity_campaigns a on a.id=p.campaign_id
  join public.cwl_clans c on c.id=a.clan_id and c.clash_tag=a.clan_tag
  where p.published and a.clan_id=p_clan and a.clan_tag=p_tag and a.official is null
  and now()>=a.start_at and now()<a.end_at
 ), raids as (
  select e.public_id,private.cwl_grind_public_player_ref(e.public_id,m->>'tag') ref,
    jsonb_build_object('attacks',(m->>'attacks')::int,'limit',(m->>'limit')::int,
      'inside',(p_raid->>'start')::timestamptz>=e.start_at and (p_raid->>'end')::timestamptz<e.end_at) val
  from events e cross join lateral jsonb_array_elements(p_raid->'members') m
  where e.rules @> '[{"metric":"raidCompletedWeekends"}]'::jsonb
    and (p_raid->>'start')::timestamptz<=now() and (p_raid->>'end')::timestamptz>now()
 ), attacks as (
  select e.public_id,private.cwl_grind_public_player_ref(e.public_id,a.attacker_tag) ref,
   count(*) n,sum(a.stars) stars,count(*) filter(where a.stars=3) triples
  from events e join public.cwl_stat_wars w on w.clan_id=p_clan and w.source_clash_tag=p_tag
   and w.source='api' and not w.finalized and w.war_type='normal'
   and w.started_at>=e.start_at and w.started_at<=now() and w.report->>'state'='inWar'
   and (w.report->>'end')::timestamptz>now() and (w.report->>'observed')::timestamptz>now()-interval '12 minutes'
  join public.cwl_stat_attacks a on a.clan_id=w.clan_id and a.war_key=w.war_key and w.roster_tags ? a.attacker_tag
  group by e.public_id,a.attacker_tag
 ), rows as (
  select e.public_id,x->>'id' ref,jsonb_strip_nulls(jsonb_build_object('raidCompletedWeekends',r.val,
    'cwStars',case when e.rules @> '[{"metric":"cwStars"}]'::jsonb then t.stars end,
    'cwAttacks',case when e.rules @> '[{"metric":"cwAttacks"}]'::jsonb then t.n end,
    'cwTriples',case when e.rules @> '[{"metric":"cwTriples"}]'::jsonb then t.triples end)) val
  from events e cross join lateral jsonb_array_elements(e.payload->'participants') x
  left join raids r on r.public_id=e.public_id and r.ref=x->>'id'
  left join attacks t on t.public_id=e.public_id and t.ref=x->>'id'
 ), projection as (
  select public_id,jsonb_object_agg(ref,val) players from rows where val<>'{}' group by public_id
 )
 update private.cwl_grind_publications p set live_progress=jsonb_build_object('at',p_at,'players',coalesce(v.players,'{}'))
 from events e left join projection v using(public_id)
 where p.public_id=e.public_id and p.published and coalesce((p.live_progress->>'at')::timestamptz,'-infinity')<p_at;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function public.cwl_live_scopes(), public.cwl_cache_live_progress(uuid,text,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.cwl_live_scopes(), public.cwl_cache_live_progress(uuid,text,jsonb,timestamptz) to service_role;
CREATE OR REPLACE FUNCTION public.cwl_grind_public_read(p_public uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $public$
 SELECT p.payload||case when now()>=a.start_at and now()<a.end_at and a.official is null and (p.live_progress->>'at')::timestamptz>now()-interval '12 minutes' then jsonb_build_object('live',p.live_progress) else '{}'::jsonb end||CASE WHEN a.winner_review IS NOT NULL AND p.payload->'official' IS NOT NULL AND p.payload->'official'<>'null'::jsonb
 THEN jsonb_build_object('prizeStatus',CASE WHEN a.winner_review->>'status'='confirmed' THEN 'confirmed' WHEN a.winner_review->>'status'='unawarded' THEN 'unawarded' ELSE 'pending' END)
 ||CASE WHEN jsonb_array_length(a.replacement_draws)>0 THEN jsonb_build_object('replacementDraws',(
   SELECT jsonb_agg(jsonb_build_object('winnerId',private.cwl_grind_public_player_ref(p_public,d#>>'{winner,tag}'),
    'ticket',d->'ticket','drawnAt',d->'drawnAt','pool',(
     SELECT jsonb_agg(jsonb_build_object('id',private.cwl_grind_public_player_ref(p_public,e->>'tag'),
      'tickets',coalesce((e->>'tickets')::int,1)) ORDER BY pos)
     FROM jsonb_array_elements(d->'pool') WITH ORDINALITY AS q(e,pos)
    )) ORDER BY ord)
   FROM jsonb_array_elements(a.replacement_draws) WITH ORDINALITY AS rounds(d,ord)
 )) ELSE '{}'::jsonb END
 ELSE '{}'::jsonb END
 FROM private.cwl_grind_publications p
 JOIN public.cwl_activity_campaigns a ON a.id=p.campaign_id
 JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE p.public_id=p_public AND p.published
$public$;
REVOKE ALL ON FUNCTION public.cwl_grind_public_read(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cwl_grind_public_read(uuid) TO anon,authenticated;

-- Legacy editors can still import. Never let a browser supply official
-- report fields or control the scheduler through an invented end time.
create function private.cwl_guard_report() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if current_user in ('authenticated','anon') and new.report is distinct from old.report then
  raise exception 'Official report requires collector' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function private.cwl_guard_report() from public,anon,authenticated;
create trigger cwl_guard_report before insert or update of report on public.cwl_stat_wars
for each row execute function private.cwl_guard_report();
