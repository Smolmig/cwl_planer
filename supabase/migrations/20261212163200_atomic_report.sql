-- Existing service-role RPC, same lock and transaction as the individual hits.
do $patch$
declare
 src text:=pg_get_functiondef('public.cwl_record_api_stat_war(uuid,jsonb,jsonb,jsonb)'::regprocedure);
begin
 if position('if incoming.finalized and exists (' in src)=0 or position('return ''saved'';' in src)=0 then
   raise exception 'Unexpected collector writer version';
 end if;
 src:=replace(src,'if incoming.finalized and exists (','if exists (');
 src:=replace(src,'return ''saved'';',$body$
  if p_war->'report' is not null then
   update public.cwl_stat_wars w set report=p_war->'report'
    where w.clan_id=p_clan and w.war_key=incoming.war_key
     and (incoming.finalized or w.report is null or (w.report->>'observed')::timestamptz<(p_war#>>'{report,observed}')::timestamptz);
  end if;
  return 'saved';$body$);
 execute src;
end
$patch$;
