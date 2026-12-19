-- TEST-Labor (#494), Paket A. NUR für das Test-Supabase-Projekt pstthfgrkoklqstyftnx.
-- Bewusst KEINE supabase/migrations-Datei: Der Produktionspfad enthält diese Objekte nie.
-- Jede Funktion bricht ohne den Staging-Marker ab (fail-closed). Idempotent ausführbar.
do $$ begin
 if to_regprocedure('cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()') is null then
  raise exception 'Missing staging marker: TEST-Labor darf nur im Test-Supabase installiert werden';
 end if;
end $$;

create schema if not exists cwl_staging_pstthfgrkoklqstyftnx;
revoke all on schema cwl_staging_pstthfgrkoklqstyftnx from public,anon,authenticated;

create table if not exists cwl_staging_pstthfgrkoklqstyftnx.lab_admins(
 user_id uuid primary key references auth.users(id) on delete cascade,
 added_at timestamptz not null default now());
create table if not exists cwl_staging_pstthfgrkoklqstyftnx.lab_clans(
 clan_id uuid primary key references public.cwl_clans(id) on delete cascade,
 kind text not null default 'practice' check(kind='practice'),
 label text not null, created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now());
create table if not exists cwl_staging_pstthfgrkoklqstyftnx.lab_registry(
 dataset text not null check(dataset in('import','stats','plan','grind','management')),
 seq int not null, schema_name text not null, table_name text not null,
 filter text not null default 'true', primary key(dataset,schema_name,table_name));
create table if not exists cwl_staging_pstthfgrkoklqstyftnx.lab_audit(
 id bigint generated always as identity primary key, at timestamptz not null default now(),
 user_id uuid, clan_id uuid, action text not null, detail jsonb not null default '{}');
create table if not exists cwl_staging_pstthfgrkoklqstyftnx.lab_snapshots(
 id uuid primary key default gen_random_uuid(), clan_id uuid not null references public.cwl_clans(id) on delete cascade,
 created_at timestamptz not null default now(), created_by uuid not null, label text not null,
 datasets text[] not null, row_counts jsonb not null, payload jsonb not null);
create table if not exists cwl_staging_pstthfgrkoklqstyftnx.lab_state(
 clan_id uuid primary key references public.cwl_clans(id) on delete cascade,
 last_reset_at timestamptz, last_reset_datasets text[], last_restore_at timestamptz);
do $$ declare t text; begin
 foreach t in array array['lab_admins','lab_clans','lab_registry','lab_audit','lab_snapshots','lab_state'] loop
  execute format('alter table cwl_staging_pstthfgrkoklqstyftnx.%I enable row level security',t);
  execute format('revoke all on cwl_staging_pstthfgrkoklqstyftnx.%I from public,anon,authenticated',t);
 end loop;
end $$;

-- Datensatz-Register. seq: kleine Zahl = zuerst löschen (Kinder vor Eltern). Nie auth.*, Mitgliedschaften,
-- Einladungen, Zugriffsblockaden oder die Clan-Zeile selbst.
truncate cwl_staging_pstthfgrkoklqstyftnx.lab_registry;
insert into cwl_staging_pstthfgrkoklqstyftnx.lab_registry(dataset,seq,schema_name,table_name,filter) values
 ('import',10,'public','cwl_stat_attacks',$f$war_key in (select war_key from public.cwl_stat_wars w where w.clan_id=t.clan_id and w.source='import')$f$),
 ('import',11,'public','cwl_stat_missed',$f$war_key in (select war_key from public.cwl_stat_wars w where w.clan_id=t.clan_id and w.source='import')$f$),
 ('import',12,'public','cwl_stat_wars',$f$source='import'$f$),
 ('import',13,'private','cwl_clashperk_evidence','true'),
 ('stats',20,'public','cwl_stat_attacks',$f$war_key in (select war_key from public.cwl_stat_wars w where w.clan_id=t.clan_id and w.source<>'import')$f$),
 ('stats',21,'public','cwl_stat_missed',$f$war_key in (select war_key from public.cwl_stat_wars w where w.clan_id=t.clan_id and w.source<>'import')$f$),
 ('stats',22,'public','cwl_stat_wars',$f$source<>'import'$f$),
 ('stats',23,'public','cwl_stat_collector_status','true'),
 ('stats',24,'private','cwl_ranked_tournament_facts','true'),
 ('stats',25,'private','cwl_ranked_player_status','true'),
 ('stats',26,'public','cwl_clan_member_tenure','true'),
 ('stats',27,'public','cwl_clan_absence_observations','true'),
 ('stats',28,'public','cwl_clan_donation_observations','true'),
 ('stats',29,'public','cwl_clan_presence','true'),
 ('plan',30,'public','cwl_strategic_assignments','true'),
 ('plan',31,'public','cwl_strategic_recompute_claims','true'),
 ('plan',32,'public','cwl_strategic_manual_requests','true'),
 ('plan',33,'public','cwl_plan_suggestions','true'),
 ('plan',34,'public','cwl_plan_review_state','true'),
 ('plan',35,'public','cwl_group_archives','true'),
 ('plan',36,'public','cwl_own_lineup_archives','true'),
 ('plan',37,'public','cwl_profile_snapshots','true'),
 ('grind',40,'public','cwl_activity_member_marks','true'),
 ('grind',41,'public','cwl_activity_account_links','true'),
 ('grind',42,'public','cwl_activity_campaigns','true'),
 ('grind',43,'public','cwl_goldpass_raffles','true'),
 ('grind',44,'private','cwl_grind_battle_response_coverage','true'),
 ('grind',45,'private','cwl_grind_battle_observations','true'),
 ('grind',46,'private','cwl_grind_battle_poll_observations','true'),
 ('grind',47,'private','cwl_grind_battle_poll_status','true'),
 ('grind',48,'private','cwl_grind_battle_roster_points','true'),
 ('grind',49,'private','cwl_grind_raid_observations','true'),
 ('grind',50,'private','cwl_grind_games_baseline','true'),
 ('grind',51,'private','cwl_grind_games_deltas','true'),
 ('grind',52,'private','cwl_grind_donation_samples','true'),
 ('management',60,'public','cwl_clan_management_rules','true'),
 ('management',61,'public','cwl_clan_cw_missed_decisions','true'),
 ('management',62,'public','cwl_clan_review_decisions','true'),
 ('management',63,'public','cwl_missed_owner_decisions','true');
-- Spaltenfilter filter='true' verweist implizit auf clan_id des Clans.
-- Einzelne Tabellen ohne clan_id-Spalte dürfen nicht im Register stehen:
do $$ declare r record; begin
 for r in select * from cwl_staging_pstthfgrkoklqstyftnx.lab_registry loop
  if not exists(select from information_schema.columns where table_schema=r.schema_name and table_name=r.table_name and column_name='clan_id') then
   raise exception 'Register-Tabelle %.% ohne clan_id',r.schema_name,r.table_name;
  end if;
 end loop;
end $$;

create or replace function cwl_staging_pstthfgrkoklqstyftnx.lab_guard(p_clan uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if to_regprocedure('cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()') is null then raise exception 'Missing staging marker'; end if;
 if u is null or not exists(select from cwl_staging_pstthfgrkoklqstyftnx.lab_admins where user_id=u) then raise exception 'TEST-Labor: keine Berechtigung'; end if;
 if p_clan is not null and not exists(select from cwl_staging_pstthfgrkoklqstyftnx.lab_clans l join public.cwl_clans c on c.id=l.clan_id
   where l.clan_id=p_clan and l.kind='practice' and c.owner_user_id=u) then
  raise exception 'TEST-Labor: Ziel ist kein privater Praxisclan dieses Testadmins'; end if;
 return u;
end $$;
revoke all on function cwl_staging_pstthfgrkoklqstyftnx.lab_guard(uuid) from public,anon,authenticated;

-- Zustandsdigest je Registerzeile (Inhalt statt bloßer Zählung).
create or replace function cwl_staging_pstthfgrkoklqstyftnx.lab_measure(p_clan uuid,p_datasets text[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare r record; n bigint; d text; out jsonb:='[]'; allh text:='';
begin
 for r in select * from cwl_staging_pstthfgrkoklqstyftnx.lab_registry where dataset=any(p_datasets) order by seq loop
  execute format('select count(*),coalesce(md5(string_agg(x,%L order by x)),%L) from (select to_jsonb(t)::text x from %I.%I t where t.clan_id=$1 and (%s)) s',
    '',md5(''),r.schema_name,r.table_name,r.filter) into n,d using p_clan;
  out:=out||jsonb_build_array(jsonb_build_object('dataset',r.dataset,'table',r.schema_name||'.'||r.table_name,'rows',n,'digest',d));
  allh:=allh||d;
 end loop;
 return jsonb_build_object('tables',out,'rows',coalesce((select sum((e->>'rows')::bigint) from jsonb_array_elements(out) e),0),'digest',md5(allh));
end $$;
revoke all on function cwl_staging_pstthfgrkoklqstyftnx.lab_measure(uuid,text[]) from public,anon,authenticated;

create or replace function cwl_staging_pstthfgrkoklqstyftnx.lab_valid_sets(p text[])
returns text[] language plpgsql immutable set search_path='' as $$
declare s text; out text[]:='{}';
begin
 if p is null or cardinality(p)=0 then raise exception 'Kein Datensatz gewählt'; end if;
 foreach s in array p loop
  if s='all' then return array['import','stats','plan','grind','management']; end if;
  if s not in('import','stats','plan','grind','management') then raise exception 'Unbekannter Datensatz'; end if;
  if not s=any(out) then out:=out||s; end if;
 end loop;
 return out;
end $$;

create or replace function public.cwl_lab_whoami() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if to_regprocedure('cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()') is null then return jsonb_build_object('admin',false); end if;
 return jsonb_build_object('admin',auth.uid() is not null and exists(select from cwl_staging_pstthfgrkoklqstyftnx.lab_admins where user_id=auth.uid()),
  'project','pstthfgrkoklqstyftnx','schemaVersion',(select max(version) from supabase_migrations.schema_migrations));
end $$;

create or replace function public.cwl_lab_list_clans() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=cwl_staging_pstthfgrkoklqstyftnx.lab_guard();
begin
 return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'tag',c.clash_tag,'createdAt',l.created_at,
   'lastResetAt',s.last_reset_at,'lastResetDatasets',s.last_reset_datasets,'lastRestoreAt',s.last_restore_at,
   'snapshots',(select count(*) from cwl_staging_pstthfgrkoklqstyftnx.lab_snapshots n where n.clan_id=c.id),
   'members',(select coalesce(jsonb_agg(jsonb_build_object('email',a.email,'role',m.role)),'[]') from public.cwl_clan_memberships m join auth.users a on a.id=m.user_id where m.clan_id=c.id and m.user_id<>u))
   order by l.created_at)
  from cwl_staging_pstthfgrkoklqstyftnx.lab_clans l join public.cwl_clans c on c.id=l.clan_id
  left join cwl_staging_pstthfgrkoklqstyftnx.lab_state s on s.clan_id=c.id where c.owner_user_id=u),'[]');
end $$;

create or replace function public.cwl_lab_create_practice_clan(p_name text,p_tag text) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=cwl_staging_pstthfgrkoklqstyftnx.lab_guard(); id uuid; tag text:=upper(trim(p_tag)); nm text:=trim(p_name);
begin
 if tag !~ '^#[0289PYLQGRJCUV]{3,12}$' then raise exception 'Ungültiger Clan-Tag'; end if;
 if nm is null or length(nm) not between 2 and 40 then raise exception 'Name 2–40 Zeichen'; end if;
 if tag in('#000002','#000008') then raise exception 'Synthetische Clans sind reserviert'; end if;
 if (select count(*) from cwl_staging_pstthfgrkoklqstyftnx.lab_clans where created_by=u)>=3 then raise exception 'Höchstens 3 Praxisclans'; end if;
 if exists(select from public.cwl_clans where upper(clash_tag)=tag) then raise exception 'Clan-Tag bereits vorhanden'; end if;
 insert into public.cwl_clans(name,clash_tag,owner_user_id) values(nm,tag,u) returning cwl_clans.id into id;
 insert into cwl_staging_pstthfgrkoklqstyftnx.lab_clans(clan_id,kind,label,created_by) values(id,'practice',nm,u);
 insert into cwl_staging_pstthfgrkoklqstyftnx.lab_audit(user_id,clan_id,action,detail) values(u,id,'create_practice_clan',jsonb_build_object('tag',tag));
 return id;
end $$;

create or replace function public.cwl_lab_reset_preview(p_clan uuid,p_datasets text[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=cwl_staging_pstthfgrkoklqstyftnx.lab_guard(p_clan); sets text[]:=cwl_staging_pstthfgrkoklqstyftnx.lab_valid_sets(p_datasets);
 m jsonb; nm text;
begin
 select name into nm from public.cwl_clans where id=p_clan;
 m:=cwl_staging_pstthfgrkoklqstyftnx.lab_measure(p_clan,sets);
 return m||jsonb_build_object('clan',nm,'datasets',to_jsonb(sets),
  'keeps','Konten, Mitgliedschaften, Einladungen, Zugriffsblockaden und die Clan-Zeile bleiben unverändert');
end $$;

create or replace function public.cwl_lab_reset_apply(p_clan uuid,p_datasets text[],p_digest text,p_confirm_name text,p_snapshot boolean default true)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=cwl_staging_pstthfgrkoklqstyftnx.lab_guard(p_clan); sets text[]:=cwl_staging_pstthfgrkoklqstyftnx.lab_valid_sets(p_datasets);
 nm text; before jsonb; after jsonb; r record; snap uuid; payload jsonb:='{}'; part jsonb;
begin
 perform pg_advisory_xact_lock(494000,hashtext(p_clan::text));
 select name into nm from public.cwl_clans where id=p_clan;
 if p_confirm_name is distinct from nm then raise exception 'Bestätigung: Clanname stimmt nicht'; end if;
 before:=cwl_staging_pstthfgrkoklqstyftnx.lab_measure(p_clan,sets);
 if before->>'digest' is distinct from p_digest then raise exception 'Daten haben sich seit der Vorschau geändert – bitte Vorschau erneut öffnen'; end if;
 if p_snapshot and (before->>'rows')::bigint>0 then
  for r in select * from cwl_staging_pstthfgrkoklqstyftnx.lab_registry where dataset=any(sets) order by seq loop
   execute format('select coalesce(jsonb_agg(to_jsonb(t)),%L::jsonb) from %I.%I t where t.clan_id=$1 and (%s)','[]',r.schema_name,r.table_name,r.filter) into part using p_clan;
   payload:=payload||jsonb_build_object(r.dataset||'|'||r.schema_name||'.'||r.table_name,part);
  end loop;
  insert into cwl_staging_pstthfgrkoklqstyftnx.lab_snapshots(clan_id,created_by,label,datasets,row_counts,payload)
   values(p_clan,u,'vor Reset '||to_char(now(),'YYYY-MM-DD HH24:MI'),sets,before->'tables',payload) returning id into snap;
  delete from cwl_staging_pstthfgrkoklqstyftnx.lab_snapshots where id in (select id from cwl_staging_pstthfgrkoklqstyftnx.lab_snapshots
   where clan_id=p_clan order by created_at desc offset 3);
 end if;
 for r in select * from cwl_staging_pstthfgrkoklqstyftnx.lab_registry where dataset=any(sets) order by seq loop
  execute format('delete from %I.%I t where t.clan_id=$1 and (%s)',r.schema_name,r.table_name,r.filter) using p_clan;
 end loop;
 if 'plan'=any(sets) then
  update public.cwl_cloud_profiles set updated_by=u,profile_json=jsonb_build_object('id',p_clan,'name',nm,'members','[]'::jsonb,
   'config','{"slots":15,"days":7}'::jsonb,'cwlLive',null,'locks',(select jsonb_agg('{"locked":false,"lineup":[],"snapshots":{}}'::jsonb) from generate_series(1,7)),
   'archives','[]'::jsonb,'dayGoals','[]'::jsonb,'archivedMembers','[]'::jsonb) where clan_id=p_clan;
 end if;
 after:=cwl_staging_pstthfgrkoklqstyftnx.lab_measure(p_clan,sets);
 if (after->>'rows')::bigint<>0 and not 'plan'=any(sets) then raise exception 'Nachprüfung fehlgeschlagen: Daten nicht leer'; end if;
 insert into cwl_staging_pstthfgrkoklqstyftnx.lab_state(clan_id,last_reset_at,last_reset_datasets) values(p_clan,now(),sets)
  on conflict(clan_id) do update set last_reset_at=excluded.last_reset_at,last_reset_datasets=excluded.last_reset_datasets;
 insert into cwl_staging_pstthfgrkoklqstyftnx.lab_audit(user_id,clan_id,action,detail)
  values(u,p_clan,'reset',jsonb_build_object('datasets',sets,'before',before->'tables','afterRows',after->'rows','snapshot',snap));
 return jsonb_build_object('ok',true,'snapshot',snap,'removedRows',before->'rows','afterRows',after->'rows','datasets',to_jsonb(sets));
end $$;

create or replace function public.cwl_lab_snapshots(p_clan uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=cwl_staging_pstthfgrkoklqstyftnx.lab_guard(p_clan);
begin
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label,'createdAt',created_at,'datasets',datasets,
  'rows',(select coalesce(sum((e->>'rows')::bigint),0) from jsonb_array_elements(row_counts) e)) order by created_at desc)
  from cwl_staging_pstthfgrkoklqstyftnx.lab_snapshots where clan_id=p_clan),'[]');
end $$;

create or replace function public.cwl_lab_restore(p_clan uuid,p_snapshot uuid,p_confirm_name text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=cwl_staging_pstthfgrkoklqstyftnx.lab_guard(p_clan); s record; nm text; r record; k text; n bigint:=0; c bigint;
begin
 perform pg_advisory_xact_lock(494000,hashtext(p_clan::text));
 select name into nm from public.cwl_clans where id=p_clan;
 if p_confirm_name is distinct from nm then raise exception 'Bestätigung: Clanname stimmt nicht'; end if;
 select * into s from cwl_staging_pstthfgrkoklqstyftnx.lab_snapshots where id=p_snapshot and clan_id=p_clan;
 if not found then raise exception 'Snapshot nicht gefunden'; end if;
 for r in select * from cwl_staging_pstthfgrkoklqstyftnx.lab_registry where dataset=any(s.datasets) order by seq loop
  execute format('delete from %I.%I t where t.clan_id=$1 and (%s)',r.schema_name,r.table_name,r.filter) using p_clan;
 end loop;
 for r in select * from cwl_staging_pstthfgrkoklqstyftnx.lab_registry where dataset=any(s.datasets) order by seq desc loop
  k:=r.dataset||'|'||r.schema_name||'.'||r.table_name;
  if jsonb_array_length(coalesce(s.payload->k,'[]'))>0 then
   execute format('insert into %I.%I overriding system value select * from jsonb_populate_recordset(null::%I.%I,$1)',r.schema_name,r.table_name,r.schema_name,r.table_name) using s.payload->k;
   get diagnostics c=row_count; n:=n+c;
  end if;
 end loop;
 insert into cwl_staging_pstthfgrkoklqstyftnx.lab_state(clan_id,last_restore_at) values(p_clan,now()) on conflict(clan_id) do update set last_restore_at=now();
 insert into cwl_staging_pstthfgrkoklqstyftnx.lab_audit(user_id,clan_id,action,detail) values(u,p_clan,'restore',jsonb_build_object('snapshot',p_snapshot,'rows',n));
 return jsonb_build_object('ok',true,'restoredRows',n);
end $$;

-- Rollenprüfung ohne Kennwörter: nur die synthetischen Identitäten vize/beobachter dürfen zugeordnet werden.
create or replace function public.cwl_lab_set_member(p_clan uuid,p_login text,p_role text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=cwl_staging_pstthfgrkoklqstyftnx.lab_guard(p_clan); uid uuid;
begin
 if p_login not in('vize','beobachter') then raise exception 'Nur vize/beobachter zuordenbar'; end if;
 select id into strict uid from auth.users where email=p_login||'@cwl.example.invalid';
 if p_role='none' then delete from public.cwl_clan_memberships where clan_id=p_clan and user_id=uid;
 elsif p_role in('editor','viewer') then
  insert into public.cwl_clan_memberships(clan_id,user_id,role) values(p_clan,uid,p_role)
   on conflict(clan_id,user_id) do update set role=excluded.role;
 else raise exception 'Rolle editor/viewer/none'; end if;
 insert into cwl_staging_pstthfgrkoklqstyftnx.lab_audit(user_id,clan_id,action,detail) values(u,p_clan,'set_member',jsonb_build_object('login',p_login,'role',p_role));
 return jsonb_build_object('ok',true);
end $$;

create or replace function public.cwl_lab_delete_practice_clan(p_clan uuid,p_confirm_name text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=cwl_staging_pstthfgrkoklqstyftnx.lab_guard(p_clan); nm text;
begin
 select name into nm from public.cwl_clans where id=p_clan;
 if p_confirm_name is distinct from nm then raise exception 'Bestätigung: Clanname stimmt nicht'; end if;
 insert into cwl_staging_pstthfgrkoklqstyftnx.lab_audit(user_id,clan_id,action,detail) values(u,null,'delete_practice_clan',jsonb_build_object('name',nm));
 delete from public.cwl_clans where id=p_clan;
 return jsonb_build_object('ok',true);
end $$;

do $$ declare f text; begin
 foreach f in array array['cwl_lab_whoami()','cwl_lab_list_clans()','cwl_lab_create_practice_clan(text,text)','cwl_lab_reset_preview(uuid,text[])',
  'cwl_lab_reset_apply(uuid,text[],text,text,boolean)','cwl_lab_snapshots(uuid)','cwl_lab_restore(uuid,uuid,text)','cwl_lab_set_member(uuid,text,text)','cwl_lab_delete_practice_clan(uuid,text)'] loop
  execute format('revoke all on function public.%s from public,anon,service_role',f);
  execute format('grant execute on function public.%s to authenticated',f);
 end loop;
end $$;
