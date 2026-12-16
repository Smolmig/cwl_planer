"""Generate SQL for the reviewed B fixture, executed only on staging after reset."""
import subprocess
ref='227fb78fdee202693110126c32bfe2614220676a'
sql=subprocess.check_output(['git','show',ref+':tests/sql/clashperk-atomic-import-evidence.sql'],text=True)
guard="""begin;
set local statement_timeout='8s';
do $$ begin
 if to_regprocedure('cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()') is null then raise exception 'Wrong project';end if;
end $$;
"""
for n,email in enumerate(['owner','vize','owner-b','beobachter'],1):
    uid=(str(n)*8+'-'+str(n)*4+'-4'+str(n)*3+'-8'+str(n)*3+'-'+str(n)*12)
    guard+=f"select set_config('probe.u{n}',(select id::text from auth.users where email='{email}@cwl.example.invalid'),true);\n"
    sql=sql.replace(f"set local request.jwt.claim.sub='{uid}';",f"select set_config('request.jwt.claim.sub',current_setting('probe.u{n}'),true);")
    sql=sql.replace("'"+uid+"'",f"current_setting('probe.u{n}')")
assert sql.count('rollback;')==sql.count('begin;')==2
print(sql.replace('begin;',guard).replace('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','00000000-0000-4000-8000-000000000001').replace('rollback;', "select 'passed' as probe; rollback;"))
