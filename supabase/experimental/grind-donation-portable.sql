-- EXPERIMENTAL: install only alongside exact interval column and coordinated
-- client export. Optional field keeps pre-extension signed payloads intact.
-- The four existing functions keep their original ACL/security/identity.
DO $patch$
DECLARE f regprocedure; def text; before_def text; old_anchor text; new_anchor text; hits int;
BEGIN
 f:='public.cwl_export_owned_backup(uuid[])'::regprocedure;
 def:=pg_get_functiondef(f);
 old_anchor:=$old$'cwl_clan_donation_observations', COALESCE((
     SELECT jsonb_agg(to_jsonb(item))
     FROM (
       SELECT clan_id, source_clash_tag, player_tag, observed_at, positive_delta$old$;
 new_anchor:=$new$'cwl_clan_donation_observations', COALESCE((
     SELECT jsonb_agg(CASE WHEN item.interval_start IS NULL THEN to_jsonb(item)-'interval_start' ELSE to_jsonb(item) END)
     FROM (
       SELECT clan_id, source_clash_tag, player_tag, observed_at, positive_delta, interval_start$new$;
 IF (length(def)-length(replace(def,old_anchor,'')))/length(old_anchor)<>1 THEN
   RAISE EXCEPTION 'Unexpected portable export contract';
 END IF;
 EXECUTE replace(def,old_anchor,new_anchor);
 FOREACH f IN ARRAY ARRAY[
 'private.cwl_restore_witnessed_missing_history_worker(uuid,jsonb,uuid,bigint,text,boolean,text)'::regprocedure,
 'private.cwl_restore_witnessed_pristine_clan_worker(uuid,jsonb,uuid,bigint,text,boolean,text)'::regprocedure,
 'private.cwl_restore_witnessed_multi_member_worker(uuid,jsonb,integer,uuid[],uuid,bigint,text,boolean,text)'::regprocedure
 ] LOOP
  def:=pg_get_functiondef(f);before_def:=def;
  IF f::text LIKE 'private.cwl_restore_witnessed_missing_history_worker(%' THEN
   old_anchor:=$old$'cwl_clan_donation_observations', ARRAY['clan_id','source_clash_tag','player_tag','observed_at']::text[], 'clan_id,source_clash_tag,player_tag,observed_at,positive_delta'$old$;
   new_anchor:=$new$'cwl_clan_donation_observations', ARRAY['clan_id','source_clash_tag','player_tag','observed_at']::text[], 'clan_id,source_clash_tag,player_tag,observed_at,positive_delta,interval_start'$new$;
  ELSE
   old_anchor:=$old$'cwl_clan_donation_observations','source_clash_tag,player_tag,observed_at,positive_delta','r."source_clash_tag",r."player_tag",r."observed_at",r."positive_delta"'$old$;
   new_anchor:=$new$'cwl_clan_donation_observations','source_clash_tag,player_tag,observed_at,positive_delta,interval_start','r."source_clash_tag",r."player_tag",r."observed_at",r."positive_delta",r."interval_start"'$new$;
  END IF;
  hits:=(length(def)-length(replace(def,old_anchor,'')))/length(old_anchor);
  IF hits<>3 THEN RAISE EXCEPTION 'Unexpected restore projection in %: %',f,hits;END IF;
  EXECUTE replace(def,old_anchor,new_anchor);
 END LOOP;
END
$patch$;
