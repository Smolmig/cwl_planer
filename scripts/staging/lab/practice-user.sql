-- TEST-Labor: privater Praxis-Owner/Testadmin. Nur Test-Supabase pstthfgrkoklqstyftnx. Kein Kennwort im Repo.
do $$ begin
 if to_regprocedure('cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()') is null or to_regclass('cwl_staging_pstthfgrkoklqstyftnx.lab_admins') is null then
  raise exception 'Missing staging marker oder lab.sql nicht installiert'; end if;
end $$;
-- Der Konten-Sperrtrigger erlaubt weiterhin nur die feste Liste; Neuanlage nur außerhalb der Auth-API-Rollen.
create or replace function cwl_staging_pstthfgrkoklqstyftnx.fixed_accounts()
returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' and new.email='praxis@cwl.example.invalid'
  and session_user not in('supabase_auth_admin','authenticator','anon','authenticated','service_role','supabase_admin') then return new; end if;
 if tg_op='INSERT' or new.email is distinct from old.email or new.phone is distinct from old.phone
 then raise exception 'Only existing staging identities allowed';end if;
 return new;
end $$;
do $$ declare uid uuid; begin
 if not exists(select from auth.users where email='praxis@cwl.example.invalid') then
  uid:=gen_random_uuid();
  insert into auth.users(instance_id,id,aud,role,email,email_confirmed_at,encrypted_password,
   raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change,email_change_token_new)
  values('00000000-0000-0000-0000-000000000000',uid,'authenticated','authenticated','praxis@cwl.example.invalid',now(),
   extensions.crypt(gen_random_uuid()::text,extensions.gen_salt('bf',10)),
   '{"provider":"email","providers":["email"]}','{}',now(),now(),'','','','');
  insert into auth.identities(user_id,provider_id,identity_data,provider,created_at,updated_at)
  values(uid,uid::text,jsonb_build_object('sub',uid,'email','praxis@cwl.example.invalid','email_verified',true),'email',now(),now());
 end if;
 insert into cwl_staging_pstthfgrkoklqstyftnx.lab_admins(user_id) select id from auth.users where email='praxis@cwl.example.invalid' on conflict do nothing;
end $$;
-- Kennwort-Rotation nur für den Praxis-Zugang; im Supabase-SQL-Editor ausführen, nicht im Chat/CI.
create or replace function cwl_staging_pstthfgrkoklqstyftnx.rotate_practice_login()
returns table(login text,passphrase text) language plpgsql security invoker set search_path='' as $$
declare uid uuid;
begin
 select id into strict uid from auth.users where email='praxis@cwl.example.invalid';
 login:='praxis@cwl.example.invalid'; passphrase:=encode(extensions.gen_random_bytes(24),'base64');
 delete from auth.sessions where user_id=uid;
 update auth.users set encrypted_password=extensions.crypt(passphrase,extensions.gen_salt('bf',10)),updated_at=now() where id=uid;
 return next;
end $$;
revoke all on function cwl_staging_pstthfgrkoklqstyftnx.rotate_practice_login() from public,anon,authenticated,service_role;
