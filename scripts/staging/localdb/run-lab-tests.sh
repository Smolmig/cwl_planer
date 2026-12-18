#!/usr/bin/env bash
# Baut eine lokale Wegwerf-DB mit dem echten Produktschema, installiert das Labor wie in TEST (Marker-Attrappe) und führt die SQL-Fachproben aus.
# Aufruf: run-lab-tests.sh [datadir] [port]
set -euo pipefail
repo="$(cd "$(dirname "$0")/../../.." && pwd)"; D="${1:-$(mktemp -d)}"; PORT="${2:-55440}"; B="${PGBIN:-/usr/lib/postgresql/16/bin}"
out="$("$repo/scripts/staging/localdb/bootstrap.sh" "$D" "$PORT" 2>&1 | grep -v 'wal_level\|HINT' || true)"; echo "$out" | tail -3
U=postgres
run(){ if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
trap 'run "$B/pg_ctl" -D "$D" stop >/dev/null 2>&1 || true' EXIT
P=(psql -h /tmp -p "$PORT" -U "$U" -X -q -v ON_ERROR_STOP=1 cwl_local)
# Erlaubte Infrastruktur-Ausfälle (nur pg_cron/Vault-Anbindung): alles andere ist ein Fehler.
echo "$out" | grep 'MIGRATION FEHLER' | grep -v 'cwl_collector_cron_activate' && { echo "unerwarteter Migrationsfehler"; exit 1; } || true
"${P[@]}" -c "create schema if not exists cwl_staging_pstthfgrkoklqstyftnx; create or replace function cwl_staging_pstthfgrkoklqstyftnx.rotate_logins() returns int language sql as 'select 1'; insert into supabase_migrations.schema_migrations values('20261217190000','x') on conflict do nothing; insert into auth.users(id,email) values(gen_random_uuid(),'owner@cwl.example.invalid') on conflict do nothing;"
for f in lab practice-user lab-sync lab-sim; do "${P[@]}" -f "$repo/scripts/staging/lab/$f.sql" >/dev/null; done
"${P[@]}" -f "$repo/scripts/staging/lab/probe-sim.sql" | grep -q "lab sim probe passed"
node "$repo/scripts/staging/migrate/package.cjs" "$D/mig" >/dev/null
for f in "$D"/mig/0002_*.sql; do "${P[@]}" -f "$f" >/dev/null; done
for t in "$repo"/scripts/staging/lab/tests/*.sql; do "${P[@]}" -f "$t" | grep -q "passed" && echo "ok $(basename "$t")" || { echo "FAIL $(basename "$t")"; exit 1; }; done
LAB_DB_PORT="$PORT" node --test "$repo/tests/staging-lab-db-e2e.test.cjs" 2>&1 | tee "$D/e2e.log" | grep -E "^# (pass|fail|skipped)"
grep -q "^# fail 0" "$D/e2e.log" && grep -q "^# skipped 0" "$D/e2e.log"
echo "lab-db tests ok"
