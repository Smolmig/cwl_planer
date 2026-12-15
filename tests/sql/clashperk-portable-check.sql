-- Only for disposable portable restore fixtures. One extended and one legacy clan.
insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data)
values('11111111-1111-4111-8111-111111111111','#P8Y2','season','2024-01-01/2024-02-01','#QGL','{"games":0}');
\i tests/sql/portable-multi-clan-restore-check.sql
reset role;
do $$
begin
 if not exists(select from private.cwl_clashperk_evidence where clan_id='88888888-8888-4888-8888-888888888888'
    and source_clash_tag='#P8Y2' and data='{"games":0}')
 or exists(select from private.cwl_clashperk_evidence where clan_id='abababab-abab-4bab-8bab-abababababab') then
  raise exception 'Missing or misplaced evidence';
 end if;
end $$;
