-- Only on the provisioned staging database. No passwords in migration history.
do $$
declare
 login text;
 uid uuid;
begin
 if to_regnamespace('cwl_staging_pstthfgrkoklqstyftnx') is null or exists(select from auth.users) then
  raise exception 'Expected empty staging Auth';
 end if;
 foreach login in array array['owner','vize','beobachter','owner-b'] loop
  uid:=gen_random_uuid();
  insert into auth.users(instance_id,id,aud,role,email,email_confirmed_at,encrypted_password,
   raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change,email_change_token_new)
  values ('00000000-0000-0000-0000-000000000000',uid,'authenticated','authenticated',login||'@cwl.example.invalid',now(),
   extensions.crypt(gen_random_uuid()::text,extensions.gen_salt('bf',10)),
   '{"provider":"email","providers":["email"]}','{}',now(),now(),'','','','');
  insert into auth.identities(user_id,provider_id,identity_data,provider,created_at,updated_at)
  values(uid,uid::text,jsonb_build_object('sub',uid,'email',login||'@cwl.example.invalid','email_verified',true),'email',now(),now());
 end loop;
end $$;

-- Admin-only rotation. Each call generates new passwords and invalidates refresh sessions.
create function cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()
returns table(login text,passphrase text) language plpgsql security invoker set search_path='' as $$
declare u record;
begin
 for u in select id,email from auth.users where email in
 ('owner@cwl.example.invalid','vize@cwl.example.invalid','beobachter@cwl.example.invalid','owner-b@cwl.example.invalid') loop
  login:=u.email;
  passphrase:=encode(extensions.gen_random_bytes(24),'base64');
  delete from auth.sessions where user_id=u.id;
  update auth.users set encrypted_password=extensions.crypt(passphrase,extensions.gen_salt('bf',10)),updated_at=now() where id=u.id;
  return next;
 end loop;
end $$;
revoke all on function cwl_staging_pstthfgrkoklqstyftnx.rotate_logins() from public,anon,authenticated,service_role;
