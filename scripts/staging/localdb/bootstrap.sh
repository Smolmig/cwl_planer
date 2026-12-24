#!/usr/bin/env bash
# Lokale Wegwerf-Datenbank mit allen Produktmigrationen (Postgres-Binaries nötig, kein Supabase). Gibt den psql-Aufruf aus.
# Aufruf: bootstrap.sh <datadir> [port]   Beenden: pg_ctl -D <datadir> stop
set -uo pipefail
B="${PGBIN:-/usr/lib/postgresql/16/bin}"; D="${1:?datadir}"; PORT="${2:-55440}"; repo="$(cd "$(dirname "$0")/../../.." && pwd)"; src="${CWL_SRC_ROOT:-$repo}"   # CWL_SRC_ROOT: anderer Quellstand (z. B. Worktree von v1.74.0) für Migrationen/Release-Skripte
run(){ if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
rm -rf "$D"; mkdir -p "$D"; [ "$(id -u)" = 0 ] && chown postgres "$D"
run "$B/initdb" -D "$D" -A trust >/dev/null && run "$B/pg_ctl" -D "$D" -o "-p $PORT -k /tmp" -l "$D/log" start -w >/dev/null
U=$([ "$(id -u)" = 0 ] && echo postgres || id -un)
P=(psql -h /tmp -p "$PORT" -U "$U" -X -q postgres)
"${P[@]}" -c "create database cwl_local" >/dev/null; P=(psql -h /tmp -p "$PORT" -U "$U" -X -q -v ON_ERROR_STOP=1 cwl_local)
"${P[@]}" -f "$repo/scripts/staging/localdb/stubs.sql" >/dev/null
U=postgres; P=(psql -h /tmp -p "$PORT" -U "$U" -X -q -v ON_ERROR_STOP=1 cwl_local)
fail=0
for f in $(ls "$src"/supabase/migrations/*.sql | sort); do
  case "$(basename "$f")" in 20261209154435*) for r in cwl-activity-campaign-release cwl-activity-member-marks-release cwl-activity-person-pool-release; do "${P[@]}" -f "$src/scripts/$r.sql" >/dev/null 2>"$D/err" || echo "RELEASE-SKRIPT FEHLER $r: $(head -c 200 "$D/err"|tr '\n' ' ')"; done;; esac
  if ! "${P[@]}" -f "$f" >/dev/null 2>"$D/err"; then echo "MIGRATION FEHLER $(basename "$f"): $(head -c 200 "$D/err" | tr '\n' ' ')"; fail=$((fail+1)); fi
done
# Release-Skripte (in der echten DB manuell angewendet): erneut versuchen, bis keine neuen Erfolge mehr (Abhängigkeitsreihenfolge unbekannt).
for pass in 1 2 3; do for r in cwl-goldpass-official-release cwl-goldpass-fair-rules-release cwl-atomic-rollover-release; do "${P[@]}" -f "$src/scripts/$r.sql" >/dev/null 2>"$D/err" || { [ $pass = 3 ] && echo "RELEASE-SKRIPT FEHLER $r: $(head -c 160 "$D/err"|tr '\n' ' ')"; }; done; done
# Goldpass in Produktreihenfolge: Release-Skripte (öffentlicher Wrapper, faire Regeln), danach die Migration zur Fehlangriffsregel, die Vorschau/Prüfung ersetzt.
# Ohne diese Reihenfolge überschreiben die Skripte die Migration; so entsprechen die fünf Funktionen der Test-Datenbank (Definitionsvergleich 18.12.).
for r in cwl-goldpass-official-release cwl-goldpass-fair-rules-release; do "${P[@]}" -v ON_ERROR_STOP=0 -f "$src/scripts/$r.sql" >/dev/null 2>&1 || true; done
"${P[@]}" -v ON_ERROR_STOP=0 -f "$src/supabase/migrations/20261209141454_goldpass_missed_attack_policy.sql" >/dev/null 2>&1 || true
echo "bereit: psql -h /tmp -p $PORT -U $U cwl_local (fehlgeschlagene Migrationen: $fail)"
