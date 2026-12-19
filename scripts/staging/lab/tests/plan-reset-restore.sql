-- Fachprobe (Review P2-1, 18.12.): „Planung“ zurücksetzen leert das Clanprofil; der Snapshot muss es enthalten und der Restore es zurückschreiben.
-- Läuft in einer Transaktion mit Rollback (lokale Test-DB). Erwartungen unabhängig von Hand festgelegt.
begin;
do $$
declare p uuid; c uuid; r jsonb; d text; snap uuid; pj jsonb; nm text:='Plan-Reset-Probe'; v jsonb;
begin
 select id into strict p from auth.users where email='praxis@cwl.example.invalid';
 perform set_config('request.jwt.claim.sub',p::text,true); set local role authenticated;
 c:=public.cwl_lab_create_practice_clan(nm,'#PQ0YL28');
 reset role;
 insert into public.cwl_cloud_profiles(clan_id,updated_by,profile_json) values(c,p,jsonb_build_object('id',c,'name',nm,
  'members',jsonb_build_array(jsonb_build_object('tag','#AAA1','name','Anna'),jsonb_build_object('tag','#AAA2','name','Bernd')),
  'config','{"slots":30,"days":7}'::jsonb,'locks','[]'::jsonb))
  on conflict(clan_id) do update set profile_json=excluded.profile_json,updated_by=excluded.updated_by;
 perform set_config('request.jwt.claim.sub',p::text,true); set local role authenticated;

 -- 1) Nur Statistik zurücksetzen: Profil bleibt unberührt, kein Profil im Snapshot nötig
 r:=public.cwl_lab_reset_preview(c,array['stats']); d:=r->>'digest';
 perform public.cwl_lab_reset_apply(c,array['stats'],d,nm,true);
 reset role;
 select profile_json into pj from public.cwl_cloud_profiles where clan_id=c;
 if jsonb_array_length(pj->'members')<>2 or (pj->'config'->>'slots')::int<>30 then raise exception 'FAIL stats-Reset hat das Profil verändert: %',pj; end if;

 -- 2) „Planung“ zurücksetzen: Profil leer, Snapshot enthält das Profil (auch ohne Registerzeilen)
 set local role authenticated;
 r:=public.cwl_lab_reset_preview(c,array['plan']); d:=r->>'digest';
 r:=public.cwl_lab_reset_apply(c,array['plan'],d,nm,true); snap:=(r->>'snapshot')::uuid;
 reset role;
 if snap is null then raise exception 'FAIL kein Snapshot beim Plan-Reset mit Profil'; end if;
 select profile_json into pj from public.cwl_cloud_profiles where clan_id=c;
 if jsonb_array_length(pj->'members')<>0 or (pj->'config'->>'slots')::int<>15 then raise exception 'FAIL Plan-Reset leerte das Profil nicht: %',pj; end if;
 if not exists(select from cwl_staging_pstthfgrkoklqstyftnx.lab_snapshots where id=snap and payload ? 'plan|public.cwl_cloud_profiles') then
  raise exception 'FAIL Snapshot enthält das Profil nicht'; end if;

 -- 3) Restore: Profil kommt zurück (2 Mitglieder, 30 Slots), Prüfung meldet verified
 set local role authenticated;
 v:=public.cwl_lab_restore(c,snap,nm);
 reset role;
 select profile_json into pj from public.cwl_cloud_profiles where clan_id=c;
 if jsonb_array_length(pj->'members')<>2 or (pj->'config'->>'slots')::int<>30 or pj->'members'->0->>'name'<>'Anna' then raise exception 'FAIL Restore stellte das Profil nicht her: %',pj; end if;
 if (v->>'verified')<>'true' then raise exception 'FAIL Restore nicht verifiziert: %',v; end if;

 -- 4) Plan-Reset ohne Profil und ohne Daten erzeugt keinen leeren Snapshot
 delete from public.cwl_cloud_profiles where clan_id=c;
 delete from public.cwl_profile_snapshots where clan_id=c;   -- vom Restore-Trigger angelegt; ohne Registerzeilen und Profil bleibt nichts zu sichern
 set local role authenticated;
 r:=public.cwl_lab_reset_preview(c,array['plan']); d:=r->>'digest';
 r:=public.cwl_lab_reset_apply(c,array['plan'],d,nm,true);
 reset role;
 if r->>'snapshot' is not null then raise exception 'FAIL leerer Snapshot ohne Profil: %',r; end if;
end $$;
rollback;
select 'plan reset restore probe passed' as result;
