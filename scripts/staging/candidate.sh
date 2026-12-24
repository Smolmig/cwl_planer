#!/usr/bin/env bash
# Run only from a reviewed control checkout. Never execute PR code.
set -euo pipefail
export LC_ALL=C
[[ $2 =~ ^[0-9a-f]{40}$ && $3 == /* && ! -e $3 ]]
case "$1" in
  commit) ref=$2 ;;
  main) ref=refs/heads/main ;;
  branch:*) ref=refs/heads/${1#branch:}; git check-ref-format "$ref" ;;
  *) [[ $1 =~ ^[1-9][0-9]*$ ]]; ref="refs/pull/$1/head" ;;
esac
git fetch --no-tags origin "$ref"
test "$(git rev-parse FETCH_HEAD)" = "$2"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/src/scripts/staging/functions" "$tmp/src/scripts/staging/lab/sim" "$tmp/src/scripts/staging/mirror" "$tmp/src/supabase/functions/coc-stats-collector" "$tmp/src/supabase/functions/coc-cwl-status"
for f in index.ts strategic-{projection,opponents,standings,league-rules,group-strength}.mjs; do git cat-file blob "$2:supabase/functions/coc-cwl-status/$f" > "$tmp/src/supabase/functions/coc-cwl-status/$f"; done
for f in collector-core.mjs collector-roster.mjs collector-ranked-snapshot.mjs collector-grind-activity-sources.mjs collector-grind-battle-normalizer.mjs; do git cat-file blob "$2:supabase/functions/coc-stats-collector/$f" > "$tmp/src/supabase/functions/coc-stats-collector/$f"; done
git ls-tree -z "$2" > "$tmp/tree"
while IFS= read -r -d '' entry; do
  name=${entry#*$'\t'}
  [[ $entry == '100644 blob '* || $entry == '100755 blob '* ]] || continue
  [[ $name =~ ^[a-zA-Z0-9_-]+\.(mjs|js|css|png|svg|webmanifest)$ || $name == cloud-app.html || $name == cloud-version.json || $name == service-worker.js || $name == index.html || $name == CWL_Mitgliederliste_Vorlage.csv ]] || continue
  git cat-file blob "$2:$name" > "$tmp/src/$name"
done < "$tmp/tree"
cp scripts/build_clashperk_staging_preview.cjs "$tmp/src/scripts/"
cp scripts/staging/{build.cjs,origin.cjs} "$tmp/src/scripts/staging/"
cp scripts/staging/{check.html,check.mjs,Aurora.zip} "$tmp/src/scripts/staging/"
cp scripts/staging/functions/build.cjs "$tmp/src/scripts/staging/functions/"
cp scripts/staging/lab/{cwl-test-lab.mjs,cwl-lab-feed.mjs} "$tmp/src/scripts/staging/lab/"
cp scripts/staging/lab/sim/{cwl-lab-sim.mjs,cwl-lab-clash.mjs} "$tmp/src/scripts/staging/lab/sim/"
cp scripts/staging/mirror/live-export.sql "$tmp/src/scripts/staging/mirror/"
node "$tmp/src/scripts/staging/build.cjs" "$tmp/dist"
node scripts/staging/parity.cjs "$tmp/dist" "$tmp/src" ${CWL_STAGING_PWA_MODE:+--pwa}
schema=$(git rev-parse "$2:supabase/migrations")
control=$(sha256sum scripts/{build_clashperk_staging_preview.cjs,staging/{build.cjs,origin.cjs,parity.cjs,candidate.sh,check.html,check.mjs,Aurora.zip,functions/build.cjs,lab/cwl-test-lab.mjs,lab/cwl-lab-feed.mjs,lab/sim/cwl-lab-sim.mjs,lab/sim/cwl-lab-clash.mjs,mirror/live-export.sql}} | sha256sum | cut -d' ' -f1)
origin=$(node -p 'require("./scripts/staging/origin.cjs").stagingOrigin()')
printf '{"app":"%s","migrationTree":"%s","builder":"%s","stagingSchema":"%s","origin":"%s","pwaMode":"%s"}\n' "$2" "$schema" "$control" "${STAGING_SCHEMA:?}" "$origin" "${CWL_STAGING_PWA_MODE:-default}" > "$tmp/dist/stand.json"
[[ ${CWL_STAGING_PWA_MODE:-default} =~ ^(default|live-sw)$ ]]
[[ $STAGING_SCHEMA =~ ^[a-zA-Z0-9_-]{1,100}$ ]]
(cd "$tmp/dist" && shopt -s dotglob && sha256sum -- * > ../SHA256SUMS && mv ../SHA256SUMS .)
mkdir "$3"
cp -R "$tmp/dist" "$3/dist"
(cd "$3" && tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode='u=rwX,go=rX' -cf staging.tar dist && sha256sum staging.tar | tee staging.sha256)
