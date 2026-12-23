-- Minimale Supabase-Attrappen für lokale Produkt-SQL-Tests (kein echtes Auth). Nur lokal, nie in einer echten DB ausführen.
do $$ begin if current_database() not like 'cwl_local%' then raise exception 'nur lokale Testdatenbank cwl_local*'; end if; end $$;
do $$ begin
 if not exists(select from pg_roles where rolname='postgres') then create role postgres superuser login; end if;
 if not exists(select from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists(select from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
 if not exists(select from pg_roles where rolname='supabase_auth_admin') then create role supabase_auth_admin nologin; end if;
 if not exists(select from pg_roles where rolname='authenticator') then create role authenticator nologin; end if;
end $$;
create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions; create extension if not exists pg_trgm with schema extensions; create extension if not exists btree_gist with schema extensions;
create schema if not exists auth;
create table if not exists auth.users(id uuid primary key default gen_random_uuid(),email text unique,phone text,encrypted_password text,email_confirmed_at timestamptz,raw_app_meta_data jsonb default '{}',raw_user_meta_data jsonb default '{}',created_at timestamptz default now(),updated_at timestamptz default now(),aud text,role text,instance_id uuid,confirmation_token text,recovery_token text,email_change text,email_change_token_new text);
create table if not exists auth.sessions(id uuid primary key default gen_random_uuid(),user_id uuid);
create table if not exists auth.identities(user_id uuid,provider_id text,identity_data jsonb,provider text,created_at timestamptz,updated_at timestamptz);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),'anon') $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
grant usage on schema auth,extensions to anon,authenticated,service_role;
grant usage on schema public to anon,authenticated,service_role;
create schema if not exists private; create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations(version text primary key,name text);
create publication supabase_realtime;
create schema if not exists vault; create table if not exists vault.secrets(id uuid primary key default gen_random_uuid(),name text unique,secret text);
create function vault.create_secret(s text,n text default null,d text default null) returns uuid language sql as $$ insert into vault.secrets(name,secret) values(n,s) returning id $$;
create schema if not exists cron; create table if not exists cron.job(jobid bigserial primary key,jobname text unique,schedule text,command text,active boolean default true);
create function cron.schedule(n text,s text,c text) returns bigint language sql as $$ insert into cron.job(jobname,schedule,command) values(n,s,c) on conflict(jobname) do update set schedule=excluded.schedule,command=excluded.command returning jobid $$;
create function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.job where jobname=n returning true $$;
create function cron.alter_job(job_id bigint,schedule text default null,command text default null,active boolean default null) returns void language sql as $$ select 1 $$;
create schema if not exists net; create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 1000) returns bigint language sql as $$ select 0::bigint $$;
create view vault.decrypted_secrets as select id,name,secret as decrypted_secret from vault.secrets;
-- Supabase-Standard: service_role/authenticated erhalten Rechte auf später angelegte public-Objekte; die Migrationen schränken selbst ein (revoke/grant).
alter default privileges for role postgres in schema public grant all on tables to service_role;
alter default privileges for role postgres in schema public grant all on sequences to service_role;
alter default privileges for role postgres in schema public grant all on functions to service_role,anon,authenticated;
-- Wie im gehosteten Projekt: der Dienst darf den Vault lesen.
grant usage on schema vault to service_role;grant select on vault.decrypted_secrets to service_role;
