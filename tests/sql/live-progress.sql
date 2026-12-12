BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4210000-0000-4000-8000-000000000011','timed-owner@example.invalid');
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"f4210000-0000-4000-8000-000000000011"}',true);
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f4210000-0000-4000-8000-000000000012','Timed owner fixture','#2PYL','f4210000-0000-4000-8000-000000000011');
do $$
declare
 c uuid:='f4210000-0000-4000-8000-000000000012';
 k uuid:='f4210000-0000-4000-8000-000000000014';
 pub uuid:=gen_random_uuid(); ref text:=private.cwl_grind_public_player_ref(pub,'#G9QL');
 base jsonb:=jsonb_build_object('totalTickets',0,'participants',jsonb_build_array(jsonb_build_object('id',ref)));
 r jsonb; live jsonb;
begin
 if has_function_privilege('anon','public.cwl_live_scopes()','execute') or
 has_function_privilege('authenticated','public.cwl_cache_live_progress(uuid,text,jsonb,timestamptz)','execute') then raise exception 'private access'; end if;
 insert into public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,start_at,end_at,rules)
 values(k,c,'#2PYL','Live test',((now()-interval '2 days') at time zone 'Europe/Vienna')::date,((now()+interval '3 days') at time zone 'Europe/Vienna')::date,now()-interval '2 days',now()+interval '3 days','[{"metric":"cwStars","minimum":3},{"metric":"raidCompletedWeekends","minimum":1}]');
 insert into private.cwl_grind_publications(campaign_id,public_id,refreshed_at,payload) values(k,pub,now(),base);
 insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,source,source_clash_tag,roster_tags,report)
 values(c,'normal:test','normal',now()-interval '1 hour',1,'api','#2PYL','["#G9QL"]',jsonb_build_object('state','inWar','end',now()+interval '1 hour','observed',now()));
 insert into public.cwl_stat_attacks(clan_id,war_key,attacker_tag,attack_order,stars,destruction) values(c,'normal:test','#G9QL',1,3,100);
 r:=jsonb_build_object('start',now()-interval '3 days','end',now()+interval '1 day','members','[{"tag":"#G9QL","attacks":4,"limit":6}]'::jsonb);
 if not exists(select from public.cwl_live_scopes() where clan_id=c and war) then raise exception 'scope'; end if;
 perform public.cwl_cache_live_progress(c,'#2PYL',r,now());
 live:=public.cwl_grind_public_read(pub);
 if live-'live'<>base or live::text like '%#G9QL%' or live#>>array['live','players',ref,'cwStars'] is distinct from '3'
 or live#>>array['live','players',ref,'raidCompletedWeekends','inside'] is distinct from 'false' then raise exception 'live %',live; end if;
 update public.cwl_activity_campaigns set raid_by_end=true where id=k;
 perform public.cwl_cache_live_progress(c,'#2PYL',jsonb_set(r,'{members,0,attacks}','6'),now()+interval '500 milliseconds');
 live:=public.cwl_grind_public_read(pub);
 if live-'live'-'raidByEnd'<>base or live->>'raidByEnd' is distinct from 'true'
 or live#>>array['live','players',ref,'raidCompletedWeekends','inside'] is distinct from 'true'
 or live#>>array['live','players',ref,'raidCompletedWeekends','attacks'] is distinct from '6' then raise exception 'early completion %',live; end if;
 update public.cwl_activity_campaigns set raid_by_end=false where id=k;
 update public.cwl_stat_wars set finalized=true where clan_id=c;
 -- The confirmed snapshot can arrive while the prior cache is still fresh.
 live:=public.cwl_grind_public_read(pub);
 if live#>array['live','players',ref,'cwStars'] is not null or live::text like '%normal:test%'
 or live#>>array['live','players',ref,'raidCompletedWeekends','attacks'] is distinct from '6' then raise exception 'stale CW %',live; end if;
 update private.cwl_grind_publications set live_progress=jsonb_set(live_progress,array['players',ref,'raidEnd'],to_jsonb(now())) where campaign_id=k;
 if public.cwl_grind_public_read(pub)#>array['live','players',ref,'raidCompletedWeekends'] is not null then raise exception 'stale raid'; end if;
 perform public.cwl_cache_live_progress(c,'#2PYL',jsonb_set(r,'{start}',to_jsonb(now()-interval '1 day')),now()+interval '1 second');
 live:=public.cwl_grind_public_read(pub);
 if live-'live'<>base or live#>array['live','players',ref,'cwStars'] is not null or
 live#>>array['live','players',ref,'raidCompletedWeekends','inside'] is distinct from 'true' then raise exception 'promotion %',live; end if;
end $$;
rollback;
