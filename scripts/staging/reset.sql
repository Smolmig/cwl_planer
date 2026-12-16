-- Single atomic statement. Deliberately fails outside the provisioned staging project.
do $$
declare
 c uuid;
 tag text;
 actor uuid;
 label text;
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
  insert into public.cwl_cloud_profiles(clan_id,updated_by,profile_json)
  values(c,actor,jsonb_build_object('id',c,'name',label,'members',players,'config','{"slots":15,"days":7}'::jsonb,
    'locks','[]'::jsonb,'archives','[]'::jsonb,'dayGoals','[]'::jsonb,'archivedMembers','[]'::jsonb));
  insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,opponent_name,source,source_clash_tag,finalized)
  values(c,'stage-normal','normal','2026-10-12 12:00Z',15,'Test Echo','import',tag,true),
        (c,'stage-cwl','cwl','2026-10-05 12:00Z',15,'Test Delta','api',tag,true);
  insert into public.cwl_stat_attacks(clan_id,war_key,attacker_tag,attacker_name,attack_order,stars,destruction)
  select c,war_key,players->0->>'playerTag',players->0->>'name',1,2,85 from public.cwl_stat_wars where clan_id=c;
  insert into private.cwl_ranked_tournament_facts(clan_id,source_clash_tag,player_tag,season_id,group_tag,visit_number,observed_at,first_observed_at,summary)
  values(c,tag,players->0->>'playerTag','2026-10-12','',1,'2026-10-13','2026-10-12','{"attacks":2,"stars":5}');
  insert into public.cwl_activity_campaigns(clan_id,clan_tag,title,start_date,end_date,rules)
  values(c,tag,'TEST Grind','2026-10-01','2026-10-31','[{"metric":"cwStars","minimum":3}]');
 end loop;
end $$;
