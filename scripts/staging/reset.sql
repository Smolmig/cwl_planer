-- Single atomic statement. Deliberately fails outside the provisioned staging project.
do $$
declare
 c uuid;
 tag text;
 actor uuid;
 label text;
 season text:=to_char(now() at time zone 'UTC','YYYY-MM');
 -- Scenario clock is explicit. No network or solver. Adjust 1..7 before reset.
 active_day integer:=2;
 live jsonb;
 players jsonb;
begin
 if to_regprocedure('cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()') is null then
  raise exception 'Missing staging marker';
 end if;
 perform pg_advisory_xact_lock(269468);
 for i in 1..2 loop
  c:=('00000000-0000-4000-8000-00000000000'||i)::uuid;
  label:=case i when 1 then 'TEST Aurora' else 'TEST Borealis' end;
  tag:=case i when 1 then '#000002' else '#000008' end;
  select id into strict actor from auth.users where email=case i when 1 then 'owner@cwl.example.invalid' else 'owner-b@cwl.example.invalid' end;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  delete from public.cwl_clans where id=c and owner_user_id=actor and name=label;
  insert into public.cwl_clans(id,name,clash_tag,owner_user_id) values(c,label,tag,actor);
  if i=1 then
   insert into public.cwl_clan_memberships(clan_id,user_id,role)
   select c,id,case when email='vize@cwl.example.invalid' then 'editor' else 'viewer' end
   from auth.users where email in ('vize@cwl.example.invalid','beobachter@cwl.example.invalid');
  end if;
  select jsonb_agg(jsonb_build_object('id','m'||n,'name',label||' '||n,'playerTag',tag||substr('0289PYLQGRJCUV',1+(n-1)%14,1)||case when n>14 then '2' else '0' end,
    'participating',true,'townHall',12+n%6) order by n) into players from generate_series(1,18) n;
  if active_day not between 1 and 7 then raise exception 'Invalid day';end if;
  select jsonb_build_object('season',season,'clanTag',tag,'warCount',7,'rounds',
    jsonb_agg(jsonb_build_object('day',d,'available',true,'teamSize',15,'warTag',tag||substr('PYLQGRJ',d,1),
      'state',case when d=active_day then 'inWar' else 'warEnded' end,
      'clan',jsonb_build_object('tag',tag,'name',label,'stars',3,'members',
       jsonb_build_array(jsonb_build_object('tag',players->0->>'playerTag','name',players->0->>'name',
        'townHallLevel',13,'attacks','[{"stars":3,"destructionPercentage":100}]'::jsonb))),
      'opponent',jsonb_build_object('tag','#0000P','name','TEST Echo','stars',2,'members','[]'::jsonb)) order by d))
    into live from generate_series(1,active_day) d;
  insert into public.cwl_cloud_profiles(clan_id,updated_by,profile_json)
  values(c,actor,jsonb_build_object('id',c,'name',label,'members',players,'config','{"slots":15,"days":7}'::jsonb,
    'cwlLive',live,'locks',(select jsonb_agg('{"locked":false,"lineup":[],"snapshots":{}}'::jsonb) from generate_series(1,7)),'archives','[]'::jsonb,'dayGoals','[]'::jsonb,'archivedMembers','[]'::jsonb));
  insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,opponent_name,source,source_clash_tag,finalized)
  values(c,'stage-normal','normal','2026-10-12 12:00Z',15,'Test Echo','import',tag,true),
        (c,'stage-cwl','cwl','2026-10-05 12:00Z',15,'Test Delta','api',tag,true);
  insert into public.cwl_stat_attacks(clan_id,war_key,attacker_tag,attacker_name,attack_order,stars,destruction)
  select c,war_key,players->0->>'playerTag',players->0->>'name',1,2,85 from public.cwl_stat_wars where clan_id=c;
  insert into public.cwl_stat_attacks(clan_id,war_key,attacker_tag,attacker_name,attack_order,stars,destruction)
  values(c,'stage-normal',players->1->>'playerTag',players->1->>'name',2,3,100);
  insert into public.cwl_stat_missed(clan_id,war_key,player_tag,player_name,missed_count)
  values(c,'stage-normal',players->2->>'playerTag',players->2->>'name',1);
  insert into public.cwl_plan_review_state(clan_id,locked,locked_by,locked_at)
  values(c,i=2,case when i=2 then actor end,case when i=2 then now() end);
  insert into public.cwl_goldpass_raffles(clan_id,season,clan_tag,rules,eligibility,updated_by)
  values(c,'2026-10',tag,'{"minimumType":"triples","minimum":3,"base":0,"one":0,"two":0,"three":3,"perStar":0,"requireDiscord":false,"perAttack":1,"highBonus":0,"perfectBonus":0,"excludeMissed":true}','{}',actor);
  insert into private.cwl_ranked_tournament_facts(clan_id,source_clash_tag,player_tag,season_id,group_tag,visit_number,observed_at,first_observed_at,summary)
  values(c,tag,players->0->>'playerTag','2026-10-05','',1,'2026-10-06','2026-10-05','{"attacks":1,"stars":2}'),
        (c,tag,players->0->>'playerTag','2026-10-12','',1,'2026-10-13','2026-10-12','{"attacks":2,"stars":5}');
  insert into public.cwl_activity_campaigns(clan_id,clan_tag,title,start_date,end_date,rules)
  values(c,tag,'TEST Grind','2026-10-01','2026-10-31','[{"metric":"cwStars","minimum":3}]');
 end loop;
end $$;
