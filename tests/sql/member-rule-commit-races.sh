#!/usr/bin/env bash
# Only run against the disposable fixture database, never a linked project.
set -euo pipefail
: "${DB_URL:?missing local DB_URL}"
[[ "$DB_URL" == postgres*://*@127.0.0.1:* || "$DB_URL" == postgres*://*@localhost:* ]]
work=$(mktemp -d)
trap 'jobs -pr | xargs -r kill 2>/dev/null || true; rm -rf "$work"' EXIT
sql(){ psql "$DB_URL" -X -qAt -v ON_ERROR_STOP=1 "$@"; }
clan=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa
editor=22222222-2222-4222-8222-222222222222
issue(){
  # Read only synthetic fixture data as the test runner, then call real service-only issuer.
  sql <<'SQL'
begin;
select set_config('test.base',(select profile_json::text from public.cwl_cloud_profiles where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),true) as ignored \gset
select revision as rev from public.cwl_cloud_profiles where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' \gset
select cycle_id as cycle,season from public.cwl_plan_review_state where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' \gset
set local role service_role;
select public.cwl_issue_member_rule_ticket('22222222-2222-4222-8222-222222222222','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','#P02','editor',:'cycle'::uuid,:'season',false,:'rev'::bigint,
 current_setting('test.base')::jsonb,jsonb_set(current_setting('test.base')::jsonb,'{members,0,fixed}','true'),true,clock_timestamp()+interval '14 seconds');
commit;
SQL
}
redeem(){
 sql -v ticket="$1" <<'SQL'
begin;
set local statement_timeout='2s';
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true) as ignored \gset
select public.cwl_redeem_member_rule_ticket(:'ticket'::uuid);
commit;
SQL
}
expect_rejection(){
 local ticket="$1" out
 out=$(redeem "$ticket")
 [[ "$out" == '{"ok": false, "written": false}' ]] || { echo "unexpected receipt: $out"; exit 1; }
}
race_lock(){
 local table="$1" filter="$2" ticket
 ticket=$(issue)
 # The competing transaction holds a real row lock. READY is emitted after acquiring it.
 sql >"$work/holder" 2>"$work/holder.err" <<SQL &
begin;
select 1 from public.$table where $filter for update;
select 'READY';
select pg_sleep(4);
rollback;
SQL
 local holder=$!
 for i in $(seq 1 50); do
  if grep -qx READY "$work/holder"; then break; fi
  kill -0 "$holder" 2>/dev/null || { cat "$work/holder.err"; exit 1; }
  sleep .05
 done
 grep -qx READY "$work/holder"
 expect_rejection "$ticket"
 wait "$holder"
 echo "concurrent $table row lock: safely rejected"
}
race_lock cwl_plan_review_state "clan_id='$clan'"
race_lock cwl_clan_memberships "clan_id='$clan' and user_id='$editor'"
race_lock cwl_cloud_profiles "clan_id='$clan'"
# Two sessions race to spend two tickets based on the exact same revision.
t1=$(issue); t2=$(issue)
redeem "$t1" >"$work/a" & a=$!
redeem "$t2" >"$work/b" & b=$!
wait "$a"; wait "$b"
cat "$work/a" "$work/b"
[[ $(grep -h -c '"written": true' "$work/a" "$work/b" | awk '{s+=$1} END{print s}') == 1 ]]
[[ $(grep -h -c '"written": false' "$work/a" "$work/b" | awk '{s+=$1} END{print s}') == 1 ]]
[[ $(sql -c "select revision from public.cwl_cloud_profiles where clan_id='$clan'") == 3 ]]
[[ $(sql -c "select count(*) from public.cwl_change_events where clan_id='$clan' and revision=3 and actor_id='$editor'") == 1 ]]
echo "two concurrent tickets: exactly one revision and attributed audit event"
