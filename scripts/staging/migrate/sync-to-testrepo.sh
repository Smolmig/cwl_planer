#!/usr/bin/env bash
# Kopiert Runner, geprüftes Migrationspaket und Workflow in einen Klon des Testrepos (committen/pushen macht der Aufrufer).
# Ergänzt nur: .github/workflows/migrate.yml, migrate/, migrations/, functions/ (Quellen der TEST-Functions). App-Dateien bleiben unberührt; das App-Deployment darf diese Pfade nicht löschen.
set -euo pipefail
src="$(cd "$(dirname "$0")" && pwd)"; dst="${1:?Aufruf: sync-to-testrepo.sh <testrepo-klon>}"
git -C "$dst" remote get-url origin | grep -q 'cwl-planer-test/cwl-planer-test.github.io' || { echo "Ziel ist nicht das Testrepo" >&2; exit 1; }
mkdir -p "$dst/.github/workflows" "$dst/migrate"
cp "$src/test-repo/migrate.yml" "$dst/.github/workflows/migrate.yml"
cp "$src/apply.cjs" "$src/guard.cjs" "$dst/migrate/"
node "$src/package.cjs" "$dst/migrations"
node "$src/../functions/build.cjs" "$dst/functions"
