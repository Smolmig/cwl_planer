-- Production-only activation after the independent Edge Function is deployed.
-- Reuse the established signed Cron context; no secret is returned or committed.
DO $activate$
BEGIN
 IF EXISTS(SELECT 1 FROM private.cwl_grind_player_exceptions e JOIN public.cwl_activity_campaigns a ON a.id=e.campaign_id
  WHERE e.enabled AND a.official IS NULL AND a.empty_closure IS NULL AND now() BETWEEN a.start_at AND a.end_at)
 AND EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_cron')
 AND EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net') THEN
 PERFORM cron.schedule('cwl-grind-player-exception','4-59/5 * * * *',$job$
 WITH signing AS (
 SELECT floor(extract(epoch from now()))::bigint AS at_utc,decrypted_secret AS secret_hex
 FROM vault.decrypted_secrets WHERE name='cwl_collector_cron_hmac_v1'
 AND EXISTS(SELECT 1 FROM private.cwl_grind_player_exceptions e JOIN public.cwl_activity_campaigns a ON a.id=e.campaign_id
 WHERE e.enabled AND a.official IS NULL AND a.empty_closure IS NULL AND now()>=a.start_at AND now()<a.end_at+interval '30 minutes')
 )
 SELECT net.http_post(url:='https://yjldnvfwposfwmzmcsow.supabase.co/functions/v1/coc-grind-exception',
 headers:=jsonb_build_object('Content-Type','application/json','X-CWL-Collector-Cron-At',signing.at_utc::text,'X-CWL-Collector-Cron-Signature',
 encode(extensions.hmac((signing.at_utc::text||':cwl:collector:cron:v1')::bytea,decode(signing.secret_hex,'hex'),'sha256'),'hex')),
 body:='{}'::jsonb,timeout_milliseconds:=45000) AS request_id FROM signing
 $job$);
 END IF;
END $activate$;
