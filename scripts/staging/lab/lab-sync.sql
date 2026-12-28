-- TEST-Labor Etappe B: manueller Clash-API-Sync nur für private Praxisclans. Nur Test-Supabase.
do $$ begin
 if to_regprocedure('cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()') is null or to_regclass('cwl_staging_pstthfgrkoklqstyftnx.lab_admins') is null then
  raise exception 'Missing staging marker oder lab.sql nicht installiert'; end if;
end $$;
create table if not exists cwl_staging_pstthfgrkoklqstyftnx.lab_sync(
 clan_id uuid primary key references public.cwl_clans(id) on delete cascade,
 last_started_at timestamptz, last_ok_at timestamptz, last_error text, last_summary jsonb, runs bigint not null default 0);
alter table cwl_staging_pstthfgrkoklqstyftnx.lab_sync enable row level security;
revoke all on cwl_staging_pstthfgrkoklqstyftnx.lab_sync from public,anon,authenticated;

-- Aufruf mit Nutzer-JWT: Berechtigung, Praxisclan, Rate-Limit (60 s) und Job-Sperre (laufender Lauf < 3 min).
create or replace function public.cwl_lab_sync_begin(p_clan uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=cwl_staging_pstthfgrkoklqstyftnx.lab_guard(p_clan); s record; tg text;
begin
 perform pg_advisory_xact_lock(494001,hashtext(p_clan::text));
 select clash_tag into strict tg from public.cwl_clans where id=p_clan;
 select * into s from cwl_staging_pstthfgrkoklqstyftnx.lab_sync where clan_id=p_clan;
 if found and s.last_started_at>now()-interval '60 seconds' then raise exception 'Zu häufig: bitte 60 Sekunden warten'; end if;
 insert into cwl_staging_pstthfgrkoklqstyftnx.lab_sync(clan_id,last_started_at,runs) values(p_clan,now(),1)
  on conflict(clan_id) do update set last_started_at=now(),runs=cwl_staging_pstthfgrkoklqstyftnx.lab_sync.runs+1;
 insert into cwl_staging_pstthfgrkoklqstyftnx.lab_audit(user_id,clan_id,action) values(u,p_clan,'sync_begin');
 return jsonb_build_object('tag',tg);
end $$;
-- Nur service_role (Edge Function): Ergebnis festhalten; letzter Erfolg bleibt bei Fehler erhalten.
create or replace function public.cwl_lab_sync_finish(p_clan uuid,p_ok boolean,p_summary jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
 if current_user<>'service_role' and session_user<>'postgres' and current_setting('role')<>'service_role' then raise exception 'service only' using errcode='42501'; end if;
 if not exists(select from cwl_staging_pstthfgrkoklqstyftnx.lab_clans where clan_id=p_clan) then raise exception 'kein Praxisclan'; end if;
 update cwl_staging_pstthfgrkoklqstyftnx.lab_sync set last_summary=p_summary,
  last_ok_at=case when p_ok then now() else last_ok_at end,
  last_error=case when p_ok then null else left(coalesce(p_summary->>'error','Fehler'),200) end where clan_id=p_clan;
end $$;
create or replace function public.cwl_lab_sync_status(p_clan uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=cwl_staging_pstthfgrkoklqstyftnx.lab_guard(p_clan);
begin
 return coalesce((select jsonb_build_object('lastStartedAt',last_started_at,'lastOkAt',last_ok_at,'lastError',last_error,'summary',last_summary,'runs',runs)
  from cwl_staging_pstthfgrkoklqstyftnx.lab_sync where clan_id=p_clan),'{}'::jsonb);
end $$;
revoke all on function public.cwl_lab_sync_begin(uuid),public.cwl_lab_sync_status(uuid),public.cwl_lab_sync_finish(uuid,boolean,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.cwl_lab_sync_begin(uuid),public.cwl_lab_sync_status(uuid) to authenticated;
grant execute on function public.cwl_lab_sync_finish(uuid,boolean,jsonb) to service_role;
