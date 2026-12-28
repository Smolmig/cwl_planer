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
# TEST-Staging-Sperre nachbilden (in der Test-DB vorhanden): jede Ziehung gesperrt, bis 0009 sie für Simulationsclans aufhebt.
"${P[@]}" -c "alter table public.cwl_goldpass_raffles add constraint staging_no_draw check (official is null)" >/dev/null
# 0003/0004 (Produkt-Migration #492 v2 + Import-Basislinie) wie im Runner: Dry-Run (Rollback) darf nichts hinterlassen, danach Apply, danach erneut (Idempotenz).
node "$repo/scripts/staging/migrate/product-migration.cjs" --check
bundle(){ node -e 'const g=require(process.argv[1]+"/scripts/staging/migrate/guard.cjs");const m=g.loadManifest(process.argv[2]);process.stdout.write(g.buildScript(m.filter(x=>/^00(0[3-9]|[1-9][0-9])_/.test(x.name)),process.argv[3],process.argv[2]))' "$repo" "$D/mig" "$1"; }
fp(){ "${P[@]}" -At -c "select md5(pg_get_functiondef('private.cwl_cp_check_links(uuid,text,jsonb)'::regprocedure))||coalesce(to_regprocedure('public.cwl_staging_reset_import_baseline()')::text,'-')"; }
before="$(fp)"
bundle dry-run | "${P[@]}" >/dev/null
[ "$(fp)" = "$before" ] || { echo "Dry-Run hat Zustand verändert"; exit 1; }
"${P[@]}" -At -c "select to_regclass('cwl_staging_pstthfgrkoklqstyftnx.applied_migrations') is null" | grep -q t || { echo "Dry-Run hat Migration verbucht"; exit 1; }
bundle apply | "${P[@]}" >/dev/null
after="$(fp)"; [ "$after" != "$before" ] || echo "Hinweis: 0003 änderte die Funktion nicht (bereits identisch)"
# 0011 setzt Funktionseinstellungen auf derselben Funktion, die "create or replace" (0003) zurücksetzt – deshalb mit erneut anwenden.
for f in "$D"/mig/0003_*.sql "$D"/mig/0004_*.sql "$D"/mig/0011_*.sql; do "${P[@]}" -f "$f" >/dev/null; done
[ "$(fp)" = "$after" ] || { echo "0003/0004 nicht idempotent"; exit 1; }
echo "ok 0003/0004 dry-run/apply/idempotent"
for t in "$repo"/scripts/staging/lab/tests/*.sql; do "${P[@]}" -f "$t" | grep -q "passed" && echo "ok $(basename "$t")" || { echo "FAIL $(basename "$t")"; exit 1; }; done
LAB_DB_PORT="$PORT" node --test --test-concurrency=1 "$repo/tests/staging-lab-db-e2e.test.cjs" "$repo/tests/staging-lab-db-isolation.test.cjs" "$repo/tests/staging-lab-db-ranked.test.cjs" "$repo/tests/staging-lab-db-grind-battle.test.cjs" "$repo/tests/staging-lab-db-goldpass.test.cjs" "$repo/tests/staging-lab-db-profile.test.cjs" "$repo/tests/staging-lab-db-mirror.test.cjs" "$repo/tests/staging-lab-db-portable-restore.test.cjs" "$repo/tests/staging-lab-db-feed.test.cjs" 2>&1 | tee "$D/e2e.log" | grep -E "^# (pass|fail|skipped)"
grep -q "^# fail 0" "$D/e2e.log" && grep -q "^# skipped 0" "$D/e2e.log"
echo "lab-db tests ok"
