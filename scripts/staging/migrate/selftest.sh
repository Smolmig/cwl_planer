#!/usr/bin/env bash
# Prüft das Bündel-Skript (dry-run=Rollback, Fehler=Gesamt-Rollback, apply=Commit) gegen ein lokales, leeres Postgres mit Dummy-Marker.
# Braucht Postgres-Binaries (z. B. /usr/lib/postgresql/16/bin). Keine Verbindung zu Supabase.
set -euo pipefail
B="${PGBIN:-/usr/lib/postgresql/16/bin}"; D="$(mktemp -d)"; M="$(mktemp -d)"; cd "$(dirname "$0")/../../.."
U=$(id -un); run(){ if [ "$(id -u)" = 0 ]; then chown -R postgres "$D"; runuser -u postgres -- "$@"; else "$@"; fi; }
[ "$(id -u)" = 0 ] && U=postgres
run "$B/initdb" -D "$D" -A trust >/dev/null; run "$B/pg_ctl" -D "$D" -o "-p 55433 -k /tmp" -l "$D/log" start -w >/dev/null
trap 'run "$B/pg_ctl" -D "$D" stop >/dev/null 2>&1 || true' EXIT
P=(psql -h /tmp -p 55433 -U "$U" -X -q -v ON_ERROR_STOP=1 postgres)
"${P[@]}" -c "create schema cwl_staging_pstthfgrkoklqstyftnx; create role anon; create role authenticated; create role service_role;"
echo "create table cwl_staging_pstthfgrkoklqstyftnx.t1(a int);" > "$M/0001_a.sql"; echo "insert into cwl_staging_pstthfgrkoklqstyftnx.t1 values(1);" > "$M/0002_b.sql"
mk(){ node -e "const g=require('./scripts/staging/migrate/guard.cjs');process.stdout.write(g.buildScript([{name:'0001_a.sql',sha256:'a'.repeat(64)},{name:'0002_b.sql',sha256:'b'.repeat(64)}],'$1','$M'))"; }
q(){ local r; r=$("${P[@]}" -Atc "$1") || { echo "FAIL Abfrage: $1" >&2; echo ERR; return 0; }; printf %s "$r"; }
mk dry-run | "${P[@]}" -f - >/dev/null
[ -z "$(q "select coalesce(to_regclass('cwl_staging_pstthfgrkoklqstyftnx.t1')::text,'')||coalesce(to_regclass('cwl_staging_pstthfgrkoklqstyftnx.applied_migrations')::text,'')")" ] || { echo "FAIL dry-run hinterlässt Änderungen"; exit 1; }
echo "select 1/0;" >> "$M/0002_b.sql"
! mk apply | "${P[@]}" -f - >/dev/null 2>&1 || { echo "FAIL Fehler wurde nicht erkannt"; exit 1; }
[ -z "$(q "select coalesce(to_regclass('cwl_staging_pstthfgrkoklqstyftnx.t1')::text,'')")" ] || { echo "FAIL Teilanwendung nach Fehler"; exit 1; }
sed -i '$d' "$M/0002_b.sql"; mk apply | "${P[@]}" -f - >/dev/null
[ "$(q "select count(*) from cwl_staging_pstthfgrkoklqstyftnx.applied_migrations")" = 2 ] || { echo "FAIL apply"; exit 1; }
echo "selftest ok"
