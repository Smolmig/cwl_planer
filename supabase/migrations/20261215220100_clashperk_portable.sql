-- #178 Optional versioned extension to the existing signed clan envelope.
-- v1 without evidence retains its original canonical bytes and 17 core datasets.
begin;
do $patch$
declare
 f regprocedure; def text; anchor text; replacement text;
begin
 def:=pg_get_functiondef('public.cwl_export_owned_backup(uuid[])'::regprocedure);
 anchor:=$old$'tables',v_tables
    ));$old$;
 replacement:=$new$'tables',v_tables
    ) || coalesce((
      select jsonb_build_object('clashperk_v1',jsonb_agg(to_jsonb(e)-'clan_id' order by e.kind,e.scope,e.subject))
      from private.cwl_clashperk_evidence e where e.clan_id=v_clan.id and e.source_clash_tag=upper(v_clan.clash_tag)
      having count(*)>0
    ),'{}'::jsonb));
    if jsonb_array_length(v_clans->-1->'clashperk_v1')>100000 then raise exception 'Evidence limit exceeded'; end if;$new$;
 if array_length(string_to_array(def,anchor),1)<>2 then raise exception 'Unexpected owner snapshot'; end if;
 execute replace(def,anchor,replacement);
 foreach f in array array[
  'private.cwl_restore_witnessed_pristine_clan_worker(uuid,jsonb,uuid,bigint,text,boolean,text)'::regprocedure,
  'private.cwl_restore_witnessed_multi_member_worker(uuid,jsonb,integer,uuid[],uuid,bigint,text,boolean,text)'::regprocedure
 ] loop
  def:=pg_get_functiondef(f);
  anchor:=$old$v_before:=public.cwl_export_owned_backup(ARRAY[p_target_clan_id]);$old$;
  if array_length(string_to_array(def,anchor),1)<>2 then raise exception 'Unexpected pristine check'; end if;
  def:=replace(def,anchor,$new$
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_target_clan_id::text,424242));
   if exists(select from private.cwl_clashperk_evidence where clan_id=p_target_clan_id)
    then raise exception 'Target has ClashPerk evidence'; end if;
   v_before:=public.cwl_export_owned_backup(ARRAY[p_target_clan_id]);$new$);
  anchor:=$old$v_after:=public.cwl_export_owned_backup(ARRAY[p_target_clan_id]);$old$;
  if array_length(string_to_array(def,anchor),1)<>2 then raise exception 'Unexpected restore postcondition'; end if;
  def:=replace(def,anchor,$new$
   if v_src ? 'clashperk_v1' then
    if exists(select from pg_catalog.jsonb_to_recordset(v_src->'clashperk_v1') e(kind text,scope text,subject text)
      group by kind,scope,subject having count(*)>1) then raise exception 'duplicate';end if;
    for v_row in select value from pg_catalog.jsonb_array_elements(v_src->'clashperk_v1') loop
     if v_row->>'source_clash_tag' is distinct from upper(v_target_tag)
       or v_row->>'source_clash_tag' is distinct from upper(v_src_tag)
       or pg_catalog.jsonb_typeof(v_row->'subject') is distinct from 'string'
       or pg_catalog.jsonb_typeof(v_row->'scope') is distinct from 'string'
      then raise exception 'Invalid restored source'; end if;
     perform private.cwl_cp_validate(v_row->>'kind',v_row->>'scope',v_row->>'subject',v_row->'data',upper(v_target_tag));
    end loop;
    insert into private.cwl_clashperk_evidence(clan_id,source_clash_tag,kind,scope,subject,data,recorded_at)
     select p_target_clan_id,upper(v_target_tag),kind,scope,subject,data,recorded_at
      from pg_catalog.jsonb_to_recordset(v_src->'clashperk_v1')
        as e(kind text,scope text,subject text,data jsonb,recorded_at timestamptz);
    perform private.cwl_cp_check_links(p_target_clan_id,upper(v_target_tag),v_src->'clashperk_v1');
   end if;
   v_after:=public.cwl_export_owned_backup(ARRAY[p_target_clan_id]);
   if v_after->'clans'->0->'clashperk_v1' is distinct from v_src->'clashperk_v1'
    then raise exception 'Inconsistent evidence restore'; end if;$new$);
  execute def;
 end loop;
end
$patch$;
commit;
