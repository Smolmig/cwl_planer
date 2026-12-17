-- TEST-Labor Funktionsprobe; läuft vollständig in einer Transaktion mit Rollback (Test-Supabase).
begin;
do $$
declare p uuid; o uuid; cid uuid; pv jsonb; ap jsonb; snap uuid; rs jsonb; n int; aur uuid:='00000000-0000-4000-8000-000000000001';
begin
 select id into strict p from auth.users where email='praxis@cwl.example.invalid';
 select id into strict o from auth.users where email='owner@cwl.example.invalid';
 perform set_config('request.jwt.claim.sub',o::text,true); set local role authenticated;
 if (public.cwl_lab_whoami()->>'admin')::boolean then raise exception 'owner must not be admin'; end if;
 begin perform public.cwl_lab_list_clans(); raise exception 'FAIL nonadmin list'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 reset role;
 perform set_config('request.jwt.claim.sub',p::text,true); set local role authenticated;
 if not (public.cwl_lab_whoami()->>'admin')::boolean then raise exception 'praxis must be admin'; end if;
 cid:=public.cwl_lab_create_practice_clan('Lab Probe','#2PP');
 reset role;
 insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,opponent_name,source,source_clash_tag,finalized) values(cid,'lab-imp','normal','2026-10-12 12:00Z',15,'X','import','#2PP',true),(cid,'lab-api','normal','2026-10-13 12:00Z',15,'Y','api','#2PP',true);
 insert into public.cwl_stat_attacks(clan_id,war_key,attacker_tag,attacker_name,attack_order,stars,destruction) values(cid,'lab-imp','#PPPP','A',1,3,100),(cid,'lab-api','#LLLL','B',1,2,80);
 set local role authenticated;
 begin perform public.cwl_lab_reset_preview(aur,array['import']); raise exception 'FAIL aurora'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 pv:=public.cwl_lab_reset_preview(cid,array['import']);
 if (pv->>'rows')::int<>2 then raise exception 'preview rows %',pv->>'rows'; end if;
 begin perform public.cwl_lab_reset_apply(cid,array['import'],pv->>'digest','falsch',true); raise exception 'FAIL name'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 begin perform public.cwl_lab_reset_apply(cid,array['import'],'baddigest','Lab Probe',true); raise exception 'FAIL digest'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 ap:=public.cwl_lab_reset_apply(cid,array['import'],pv->>'digest','Lab Probe',true);
 snap:=(ap->>'snapshot')::uuid;
 reset role;
 select count(*) into n from public.cwl_stat_wars where clan_id=cid; if n<>1 then raise exception 'api war must stay: %',n; end if;
 select count(*) into n from public.cwl_stat_attacks where clan_id=cid; if n<>1 then raise exception 'api attack must stay: %',n; end if;
 select count(*) into n from public.cwl_stat_wars where clan_id=aur; if n<>2 then raise exception 'aurora touched %',n; end if;
 set local role authenticated;
 rs:=public.cwl_lab_restore(cid,snap,'Lab Probe');
 reset role;
 select count(*) into n from public.cwl_stat_wars where clan_id=cid; if n<>2 then raise exception 'restore wars %',n; end if;
 select count(*) into n from public.cwl_stat_attacks where clan_id=cid; if n<>2 then raise exception 'restore attacks %',n; end if;
 set local role authenticated;
 pv:=public.cwl_lab_reset_preview(cid,array['all']);
 ap:=public.cwl_lab_reset_apply(cid,array['all'],pv->>'digest','Lab Probe',true);
 perform public.cwl_lab_set_member(cid,'vize','editor');
 begin perform public.cwl_lab_set_member(cid,'owner','editor'); raise exception 'FAIL member'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 reset role;
 select count(*) into n from public.cwl_clan_memberships where clan_id=cid; if n<>2 then raise exception 'memberships %',n; end if;
end $$;
select 'lab probe passed' as result;
rollback;

-- Negativtests (Rollback): anon, Nicht-Admins, Service-only-Funktion, fremder Clan für Admin.
begin;
do $$
declare p uuid; v uuid; b uuid; cid uuid; f text; ok boolean;
begin
 select id into strict p from auth.users where email='praxis@cwl.example.invalid';
 select id into strict v from auth.users where email='vize@cwl.example.invalid';
 select id into strict b from auth.users where email='beobachter@cwl.example.invalid';
 -- anon: kein Execute-Recht
 set local role anon;
 foreach f in array array['cwl_lab_whoami()','cwl_lab_list_clans()','cwl_lab_sync_status(uuid)'] loop
  begin execute format('select public.%s',replace(replace(f,'(uuid)','(null::uuid)'),'()','()')); raise exception 'FAIL anon %',f;
  exception when insufficient_privilege then null; end;
 end loop;
 reset role;
 -- vize/beobachter sind keine Admins
 foreach f in array array['vize','beobachter'] loop
  perform set_config('request.jwt.claim.sub',(case f when 'vize' then v else b end)::text,true);
  set local role authenticated;
  if (public.cwl_lab_whoami()->>'admin')::boolean then raise exception 'FAIL % admin',f; end if;
  begin perform public.cwl_lab_create_practice_clan('X','#2PPP'); raise exception 'FAIL % create',f; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  reset role;
 end loop;
 -- Admin darf service-only Funktion nicht aufrufen
 perform set_config('request.jwt.claim.sub',p::text,true);
 set local role authenticated;
 begin perform public.cwl_lab_sync_finish('00000000-0000-4000-8000-000000000001',true,'{}'); raise exception 'FAIL finish'; exception when insufficient_privilege then null; end;
 -- Admin kann Aurora/Borealis (synthetisch) weder zurücksetzen noch syncen noch löschen
 begin perform public.cwl_lab_reset_apply('00000000-0000-4000-8000-000000000002',array['all'],'x','TEST Borealis',true); raise exception 'FAIL borealis reset'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 begin perform public.cwl_lab_sync_begin('00000000-0000-4000-8000-000000000001'); raise exception 'FAIL aurora sync'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 begin perform public.cwl_lab_delete_practice_clan('00000000-0000-4000-8000-000000000001','TEST Aurora'); raise exception 'FAIL aurora delete'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 -- Rate-Limit: zweiter Sync binnen 60 s abgewiesen
 cid:=public.cwl_lab_create_practice_clan('Lab Rate','#2PP2');
 perform public.cwl_lab_sync_begin(cid);
 begin perform public.cwl_lab_sync_begin(cid); raise exception 'FAIL rate'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 reset role;
 if (select count(*) from public.cwl_stat_wars where clan_id='00000000-0000-4000-8000-000000000001')<>2 then raise exception 'FAIL aurora data changed'; end if;
end $$;
select 'lab negative probe passed' as result;
rollback;
