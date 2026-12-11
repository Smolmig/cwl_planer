-- Install only after the standalone Edge Function is ready.
-- The administrator-owned collection control stays disabled after migration.
select cron.schedule(
  'cwl-ranked-tournament-collector','3-59/5 * * * *',
  $job$
  with signing as (
    select floor(extract(epoch from now()))::bigint as seconds,secret.decrypted_secret
    from vault.decrypted_secrets secret
    where secret.name='cwl_collector_cron_hmac_v1'
      and exists(select from private.cwl_ranked_collector_control where enabled)
  )
  select net.http_post(
    url:='https://yjldnvfwposfwmzmcsow.supabase.co/functions/v1/coc-ranked-collector',
    headers:=jsonb_build_object(
      'Content-Type','application/json',
      'X-CWL-Collector-Cron-At',seconds::text,
      'X-CWL-Collector-Cron-Signature',encode(extensions.hmac(
        (seconds::text || ':cwl:collector:cron:v1')::bytea,
        decode(decrypted_secret,'hex'),'sha256'),'hex')
    ),
    body:='{}'::jsonb,
    timeout_milliseconds:=110000
  ) from signing;
  $job$
);
