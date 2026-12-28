-- Only the existing four synthetic accounts. Never run on another project.
do $$
declare f regprocedure;
begin
 if to_regprocedure('cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()') is null
 or (select count(*) from auth.users where email not in('praxis@cwl.example.invalid','labci@cwl.example.invalid'))<>4 or exists(select from auth.users where email not in
 ('praxis@cwl.example.invalid','labci@cwl.example.invalid','owner@cwl.example.invalid','vize@cwl.example.invalid','beobachter@cwl.example.invalid','owner-b@cwl.example.invalid'))
 then raise exception 'Unexpected staging configuration';end if;
 for f in select p.oid::regprocedure from pg_proc p where pronamespace='public'::regnamespace
 and proname in ('cwl_preview_invite','cwl_grind_report_submit','cwl_grind_public_read')
 loop execute format('revoke execute on function %s from public,anon',f);end loop;
end $$;
create function cwl_staging_pstthfgrkoklqstyftnx.fixed_accounts()
returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' or new.email is distinct from old.email or new.phone is distinct from old.phone
 then raise exception 'Only existing staging identities allowed';end if;
 return new;
end $$;
revoke all on function cwl_staging_pstthfgrkoklqstyftnx.fixed_accounts() from public,anon,authenticated,service_role;
create trigger staging_fixed_accounts before insert or update of email,phone on auth.users
for each row execute function cwl_staging_pstthfgrkoklqstyftnx.fixed_accounts();
