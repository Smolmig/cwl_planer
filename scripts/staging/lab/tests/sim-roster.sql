-- Fachprobe: simulierte Zeit durch den regulären Roster-Collector-Pfad. Erwartungen sind unabhängig von Hand festgelegt.
-- Läuft in einer Transaktion mit Rollback (lokale Test-DB oder Test-Supabase).
begin;
do $$
declare l uuid; sc uuid; tg text; r jsonb; b timestamptz:=date_trunc('hour',now())-interval '10 days'; n int; x record;
 function_ok boolean;
begin
 select id into strict l from auth.users where email='labci@cwl.example.invalid';
 perform set_config('request.jwt.claim.sub',l::text,true); set local role authenticated;
 r:=public.cwl_lab_sim_create_clan('Roster'); sc:=(r->>'id')::uuid; tg:=r->>'tag';
 -- Schritt 1 (Tag 0): vier Mitglieder, Spende von D unbekannt
 perform public.cwl_lab_sim_roster(sc,b,'[{"tag":"#2PPPQ0","role":"member","donations":100},{"tag":"#2PPPR0","role":"elder","donations":50},{"tag":"#2PPPY0","role":"member","donations":0},{"tag":"#2PPPL0","role":"member"}]');
 -- Schritt 2 (+2 h): A +30 Spenden, C +5, E neu
 perform public.cwl_lab_sim_roster(sc,b+interval '2 hours','[{"tag":"#2PPPQ0","role":"member","donations":130},{"tag":"#2PPPR0","role":"elder","donations":50},{"tag":"#2PPPY0","role":"member","donations":5},{"tag":"#2PPPL0","role":"member"},{"tag":"#2PPPG0","role":"member","donations":10}]');
 -- Schritt 3 (+3 Tage): R (#2PPPR0) verlässt; A spendet weiter, aber Abstand > 3 h => kein neues Spendenereignis
 perform public.cwl_lab_sim_roster(sc,b+interval '3 days','[{"tag":"#2PPPQ0","role":"member","donations":200},{"tag":"#2PPPY0","role":"member","donations":5},{"tag":"#2PPPL0","role":"member"},{"tag":"#2PPPG0","role":"member","donations":10}]');
 -- Schritt 4 (+5 Tage): R kehrt zurück
 perform public.cwl_lab_sim_roster(sc,b+interval '5 days','[{"tag":"#2PPPQ0","role":"member","donations":200},{"tag":"#2PPPR0","role":"elder","donations":0},{"tag":"#2PPPY0","role":"member","donations":5},{"tag":"#2PPPL0","role":"member"},{"tag":"#2PPPG0","role":"member","donations":10}]');
 reset role;
 -- Hilfsprüfung: |ist - soll| < 2 s
 -- A: Spendenereignis nur aus Schritt 2
 select * into x from public.cwl_clan_member_tenure where clan_id=sc and player_tag='#2PPPQ0';
 if x.last_donation_increase_by is distinct from 30 then raise exception 'FAIL A increase_by % (soll 30)',x.last_donation_increase_by; end if;
 if abs(extract(epoch from x.last_donation_increase_at-(b+interval '2 hours')))>2 then raise exception 'FAIL A increase_at %',x.last_donation_increase_at; end if;
 if abs(extract(epoch from x.first_observed_at-b))>2 then raise exception 'FAIL A first_observed %',x.first_observed_at; end if;
 if abs(extract(epoch from x.last_observed_at-(b+interval '5 days')))>2 then raise exception 'FAIL A last_observed %',x.last_observed_at; end if;
 if x.last_donations<>200 then raise exception 'FAIL A last_donations %',x.last_donations; end if;
 -- C: +5 in Schritt 2
 select * into x from public.cwl_clan_member_tenure where clan_id=sc and player_tag='#2PPPY0';
 if x.last_donation_increase_by is distinct from 5 then raise exception 'FAIL C increase_by %',x.last_donation_increase_by; end if;
 -- D: Spende unbekannt bleibt unbekannt (nie 0)
 select * into x from public.cwl_clan_member_tenure where clan_id=sc and player_tag='#2PPPL0';
 if x.last_donations is not null or x.last_donation_increase_at is not null then raise exception 'FAIL D unknown donations became known'; end if;
 -- E: erst ab Schritt 2 beobachtet, kein Spendenereignis (erste Beobachtung ist keine Steigerung)
 select * into x from public.cwl_clan_member_tenure where clan_id=sc and player_tag='#2PPPG0';
 if abs(extract(epoch from x.first_observed_at-(b+interval '2 hours')))>2 then raise exception 'FAIL E first_observed %',x.first_observed_at; end if;
 if x.last_donation_increase_at is not null then raise exception 'FAIL E first observation counted as donation'; end if;
 -- R: Austritt +3 d, Rückkehr +5 d, zwei Besuche
 select * into x from public.cwl_clan_member_tenure where clan_id=sc and player_tag='#2PPPR0';
 if x.observed_visits<>2 or not x.is_present then raise exception 'FAIL R visits=% present=%',x.observed_visits,x.is_present; end if;
 select count(*) into n from public.cwl_clan_absence_observations a where a.clan_id=sc and a.player_tag='#2PPPR0'
   and abs(extract(epoch from a.leave_observed_at-(b+interval '3 days')))<2 and abs(extract(epoch from a.return_observed_at-(b+interval '5 days')))<2;
 if n<>1 then raise exception 'FAIL R absence interval rows=%',n; end if;
 -- Grind-relevante Roster-Punkte: Zeiten liegen auf der Simulationsachse
 select count(*) into n from private.cwl_grind_battle_roster_points p where p.clan_id=sc and p.observed_at not between b-interval '2 seconds' and b+interval '5 days 2 seconds';
 if n<>0 then raise exception 'FAIL roster points ausserhalb Simulationszeit: %',n; end if;
 -- Negativ: rückwärts, Zukunft, fremder Clan
 set local role authenticated; perform set_config('request.jwt.claim.sub',l::text,true);
 begin perform public.cwl_lab_sim_roster(sc,b+interval '4 days','[{"tag":"#2PPPQ0","role":"member","donations":1}]'); raise exception 'FAIL backwards'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 begin perform public.cwl_lab_sim_roster(sc,now()+interval '1 day','[{"tag":"#2PPPQ0","role":"member","donations":1}]'); raise exception 'FAIL future'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 begin perform public.cwl_lab_sim_roster('00000000-0000-4000-8000-000000000001',b,'[{"tag":"#2PPPQ0"}]'); raise exception 'FAIL foreign clan'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 reset role;
 -- Hilfsfunktionen sind für Client-Rollen gesperrt
 set local role authenticated;
 begin perform cwl_staging_pstthfgrkoklqstyftnx.lab_shift_clan_times(sc,interval '1 day'); raise exception 'FAIL shift callable'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 begin perform cwl_staging_pstthfgrkoklqstyftnx.lab_observe_as_collector(sc,tg,'[]',now()); raise exception 'FAIL observe callable'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 reset role;
 -- Reset setzt auch die Simulationsuhr zurück
 perform set_config('request.jwt.claim.sub',l::text,true); set local role authenticated;
 perform public.cwl_lab_sim_reset(sc); reset role;
 if exists(select from cwl_staging_pstthfgrkoklqstyftnx.lab_sim_clock where clan_id=sc) or exists(select from public.cwl_clan_member_tenure where clan_id=sc) then raise exception 'FAIL reset'; end if;
end $$;
select 'sim roster time probe passed' as result;
rollback;
