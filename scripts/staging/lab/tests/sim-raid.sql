-- Fachprobe: Raid-Wochenenden im Simulationsclan über den regulären Collector-Schreibweg. Erwartungen unabhängig festgelegt.
begin;
do $$
declare l uuid; sc uuid; r jsonb; d date:=(statement_timestamp() at time zone 'Europe/Vienna')::date; s jsonb; n int; ctl0 boolean; ctl1 boolean; other uuid; err text;
 f text:='YYYY-MM-DD"T"HH24:MI:SS.MS"Z"';
begin
 select id into strict l from auth.users where email='labci@cwl.example.invalid';
 select enabled into ctl0 from private.cwl_grind_raid_control;
 perform set_config('request.jwt.claim.sub',l::text,true); set local role authenticated;
 sc:=(public.cwl_lab_sim_create_clan('Raid')->>'id')::uuid;
 s:=jsonb_build_object('clanTag','#IGNORIERT','start',to_char((d-4)::timestamp,f),'end',to_char((d-2)::timestamp,f),'totalAttacks',6,
   'members','[{"tag":"#G9QL","attacks":6,"limit":6,"baseLimit":5,"bonusLimit":1,"capitalGold":12000}]'::jsonb);
 -- 1) beendetes Wochenende wird einmal gespeichert (clanTag des Clients wird auf den Simulationsclan gezwungen)
 r:=public.cwl_lab_sim_raid(sc,jsonb_build_array(s));
 if r->>'inserted'<>'1' then raise exception 'FAIL erste Speicherung %',r; end if;
 -- 2) Wiederholung dedupliziert
 r:=public.cwl_lab_sim_raid(sc,jsonb_build_array(s));
 if r->>'inserted'<>'0' or r->>'duplicates'<>'1' then raise exception 'FAIL Wiederholung %',r; end if;
 -- 3) Wochenende vor mehr als 120 Tagen liegt außerhalb der Kampagne
 r:=public.cwl_lab_sim_raid(sc,jsonb_build_array(s||jsonb_build_object('start',to_char((d-200)::timestamp,f),'end',to_char((d-198)::timestamp,f))));
 if r->>'inserted'<>'0' then raise exception 'FAIL altes Wochenende gespeichert %',r; end if;
 -- 4) noch laufendes Wochenende (Ende in der Zukunft) wird abgewiesen
 begin
  perform public.cwl_lab_sim_raid(sc,jsonb_build_array(s||jsonb_build_object('start',to_char((d-1)::timestamp,f),'end',to_char((d+1)::timestamp,f))));
  raise exception 'FAIL laufendes Wochenende akzeptiert';
 exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 -- 5) Fremder (nicht simulierter) Clan wird abgewiesen
 reset role;
 select id into other from public.cwl_clans where name not like 'SIM %' limit 1;
 if other is not null then
  perform set_config('request.jwt.claim.sub',l::text,true); set local role authenticated;
  begin perform public.cwl_lab_sim_raid(other,jsonb_build_array(s)); raise exception 'FAIL fremder Clan akzeptiert';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  reset role;
 end if;
 reset role;
 -- Zustand: genau 1 Beobachtung, 1 Kampagne, Schalter unverändert
 select count(*) into n from private.cwl_grind_raid_observations where clan_id=sc;
 if n<>1 then raise exception 'FAIL Beobachtungen % (soll 1)',n; end if;
 select enabled into ctl1 from private.cwl_grind_raid_control;
 if ctl1 is distinct from ctl0 then raise exception 'FAIL Raid-Schalter verändert % -> %',ctl0,ctl1; end if;
 -- 6) Reset entfernt Beobachtung und Kampagne
 perform set_config('request.jwt.claim.sub',l::text,true); set local role authenticated;
 perform public.cwl_lab_sim_reset(sc); reset role;
 if exists(select from private.cwl_grind_raid_observations where clan_id=sc) or exists(select from public.cwl_activity_campaigns where clan_id=sc) then raise exception 'FAIL Reset räumt Raid nicht'; end if;
end $$;
select 'sim raid probe passed' as result;
rollback;
