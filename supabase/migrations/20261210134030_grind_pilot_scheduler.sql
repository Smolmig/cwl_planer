-- Release candidate; execute only after DB bundle and verified collector deploy.
-- No activation of battle/game eligibility by this script.
-- All existing jobs stay untouched. Refresh reads existing evidence; capture
-- invokes the existing signed internal route only when a live event needs it.
DO $guard$
BEGIN
 IF to_regprocedure('private.cwl_grind_refresh_publications(integer)') IS NULL OR to_regclass('private.cwl_grind_battle_control') IS NULL THEN RAISE EXCEPTION 'grind backend missing';END IF;
 IF EXISTS(SELECT 1 FROM cron.job WHERE jobname IN ('cwl-grind-public-refresh','cwl-grind-battle-fast')) THEN RAISE EXCEPTION 'grind scheduler already present';END IF;
 IF NOT EXISTS(SELECT 1 FROM vault.secrets WHERE name='cwl_collector_cron_hmac_v1') THEN RAISE EXCEPTION 'existing collector signing configuration missing';END IF;
END $guard$;
SELECT cron.schedule('cwl-grind-public-refresh','2-59/5 * * * *',$job$
 SELECT private.cwl_grind_refresh_publications(4)
$job$);
SELECT cron.schedule('cwl-grind-battle-fast','1-59/5 * * * *',$job$
 WITH signing AS (
 SELECT floor(extract(epoch from now()))::bigint AS at_utc,decrypted_secret AS secret_hex
 FROM vault.decrypted_secrets
 WHERE name='cwl_collector_cron_hmac_v1'
 AND EXISTS(SELECT 1 FROM private.cwl_grind_battle_control WHERE singleton AND enabled)
 AND EXISTS(SELECT 1 FROM public.cwl_activity_campaigns a JOIN public.cwl_clans c ON c.id=a.clan_id AND c.clash_tag=a.clan_tag
 WHERE a.official IS NULL AND now()>=a.start_date::timestamp AT TIME ZONE 'Europe/Vienna'
 AND now()<(a.end_date+1)::timestamp AT TIME ZONE 'Europe/Vienna' + interval '3 hours')
 )
 SELECT net.http_post(url:='https://yjldnvfwposfwmzmcsow.supabase.co/functions/v1/coc-stats-collector',
 headers:=jsonb_build_object('Content-Type','application/json','X-CWL-Collector-Cron-At',signing.at_utc::text,'X-CWL-Collector-Cron-Signature',
 encode(extensions.hmac((signing.at_utc::text || ':cwl:collector:cron:v1')::bytea,decode(signing.secret_hex,'hex'),'sha256'),'hex')),
 body:='{"grindBattlePending":true}'::jsonb,timeout_milliseconds:=125000) AS request_id FROM signing
$job$);

-- Start evidence-only capture, never enable unvalidated goals here.
DO $activation$
BEGIN
 IF EXISTS(SELECT 1 FROM public.cwl_activity_campaigns) THEN RAISE EXCEPTION 'active campaign review required';END IF;
 UPDATE private.cwl_grind_battle_control SET enabled=true WHERE singleton AND NOT enabled AND NOT battle_goals_enabled AND NOT games_goals_enabled;
 IF NOT FOUND THEN RAISE EXCEPTION 'unexpected capture control';END IF;
END $activation$;
