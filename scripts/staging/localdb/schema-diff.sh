#!/usr/bin/env bash
# Laufzeit-/Schema-Nachweis (nicht nur Dateiprüfsummen): baut zwei Wegwerf-Datenbanken, eine aus den Migrationen des LIVE-Stands (Standard: main 59328554, v1.76.0 plus #508),
# eine aus dem aktuellen Stand, und vergleicht Funktionsrümpfe, Tabellenspalten, Constraints, Indizes, Trigger und Policies.
# Erwartung: Unterschiede ausschließlich in der Allowlist (#492-Objekte); nichts bei Grind/Aktivität/Goldpass/Raffle/Kampagne.
# Aufruf: schema-diff.sh [tag|commit] [workdir]
set -euo pipefail
repo="$(cd "$(dirname "$0")/../../.." && pwd)"; TAG="${1:-5932855484cc94f2d6afb115f5ec19c28aae2a16}"; W="${2:-$(mktemp -d)}"; B="${PGBIN:-/usr/lib/postgresql/16/bin}"
run(){ if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
rm -rf "$W/old"; mkdir -p "$W"; git -C "$repo" worktree add -f --detach "$W/old" "$TAG" >/dev/null 2>&1 || { git -C "$repo" worktree prune; git -C "$repo" worktree add -f --detach "$W/old" "$TAG" >/dev/null; }
trap 'for p in 55471 55472; do run "$B/pg_ctl" -D "$W/db$p" stop >/dev/null 2>&1 || true; done; git -C "$repo" worktree remove --force "$W/old" >/dev/null 2>&1 || true' EXIT
CWL_SRC_ROOT="$W/old" "$repo/scripts/staging/localdb/bootstrap.sh" "$W/db55471" 55471 >/dev/null 2>&1
"$repo/scripts/staging/localdb/bootstrap.sh" "$W/db55472" 55472 >/dev/null 2>&1
Q="$repo/scripts/staging/localdb/schema-fingerprint-all.sql"
psql -h /tmp -p 55471 -U postgres -X -At cwl_local -f "$Q" | sort > "$W/old.txt"
psql -h /tmp -p 55472 -U postgres -X -At cwl_local -f "$Q" | sort > "$W/new.txt"
diff "$W/old.txt" "$W/new.txt" > "$W/diff.txt" || true
echo "Objekte alt: $(wc -l < "$W/old.txt"), neu: $(wc -l < "$W/new.txt"), Unterschiede: $(grep -c '^[<>]' "$W/diff.txt")"
cp "$W/diff.txt" "${SCHEMA_DIFF_OUT:-$W/schema-diff.txt}"
