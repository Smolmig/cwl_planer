-- TEST-Labor Sim/CI-Probe. Nur Test-Supabase. Läuft nach lab-sim.sql; jede Änderung wird per Sentinel zurückgerollt.
do $$
declare c uuid; o uuid; p uuid; l uuid; sc uuid; r jsonb; res text; n int; war jsonb; aur0 bigint;
begin
 select count(*) into aur0 from public.cwl_stat_wars where clan_id='00000000-0000-4000-8000-000000000001';
 begin
  select id into strict l from auth.users where email='labci@cwl.example.invalid';
  select id into strict p from auth.users where email='praxis@cwl.example.invalid';
  select id into strict o from auth.users where email='owner@cwl.example.invalid';
  perform set_config('request.jwt.claim.sub',l::text,true); set local role authenticated;
  if (public.cwl_lab_whoami()->>'scope')<>'ci' then raise exception 'FAIL scope'; end if;
  r:=public.cwl_lab_sim_create_clan('Probe'); sc:=(r->>'id')::uuid;
  begin perform public.cwl_lab_sim_create_clan('Zwei'); raise exception 'FAIL second sim'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  -- CI darf keine Praxisfunktionen
  begin perform public.cwl_lab_create_practice_clan('X','#2PPP'); raise exception 'FAIL ci practice'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.cwl_lab_reset_preview(sc,array['import']); raise exception 'FAIL ci reset_preview'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.cwl_lab_sync_begin(sc); raise exception 'FAIL ci sync'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  war:=jsonb_build_object('war_key','sim-1','war_type','normal','started_at','2026-12-01T10:00:00Z','team_size',2,'opponent_tag','#PPPP','opponent_name','Gegner',
    'source','api','source_clash_tag',r->>'tag','roster_tags','["#LLLL","#QQQQ"]'::jsonb,'finalized',false,'missed_log_complete',false);
  res:=public.cwl_lab_sim_record(sc,war,'[]'::jsonb,'[]'::jsonb);
  if res<>'saved' then raise exception 'FAIL record %',res; end if;
  begin perform public.cwl_lab_sim_record(sc,war||jsonb_build_object('source_clash_tag','#8888'),'[]','[]'); raise exception 'FAIL foreign tag';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 end;
 reset role;
 select count(*) into n from public.cwl_stat_wars w join public.cwl_clans k on k.id=w.clan_id where k.name='SIM Probe' and w.source='api';
 if n<>1 then raise exception 'FAIL sim war not stored (%)',n; end if;
 -- Praxis-Konto darf den Simulationsclan nicht berühren; Owner/anon sowieso nicht
 select id into strict sc from public.cwl_clans where name='SIM Probe';
 perform set_config('request.jwt.claim.sub',p::text,true); set local role authenticated;
 begin perform public.cwl_lab_sim_reset(sc); raise exception 'FAIL praxis sim reset'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 begin perform public.cwl_lab_sim_record(sc,'{}','[]','[]'); raise exception 'FAIL praxis sim record'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 reset role;
 perform set_config('request.jwt.claim.sub',o::text,true); set local role authenticated;
 begin perform public.cwl_lab_sim_state(sc); raise exception 'FAIL owner sim state'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 reset role; set local role anon;
 begin perform public.cwl_lab_sim_create_clan('A'); raise exception 'FAIL anon'; exception when insufficient_privilege then null; end;
 reset role;
 -- Reset des eigenen Simulationsclans
 perform set_config('request.jwt.claim.sub',l::text,true); set local role authenticated;
 r:=public.cwl_lab_sim_reset(sc);
 reset role;
 select count(*) into n from public.cwl_stat_wars where clan_id=sc; if n<>0 then raise exception 'FAIL sim reset left %',n; end if;
 if (select count(*) from public.cwl_stat_wars where clan_id='00000000-0000-4000-8000-000000000001')<>aur0 then raise exception 'FAIL aurora changed'; end if;
 raise exception 'PROBE_OK';
exception when others then
 if sqlerrm<>'PROBE_OK' then raise; end if;
end $$;
select 'lab sim probe passed' as result;
