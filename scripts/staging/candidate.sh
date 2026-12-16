#!/usr/bin/env bash
# Run only from a reviewed control checkout. Never execute PR code.
set -euo pipefail
[[ $1 =~ ^(main|[1-9][0-9]*)$ && $2 =~ ^[0-9a-f]{40}$ ]]
ref=refs/heads/main
if [[ $1 != main ]]; then ref="refs/pull/$1/head"; fi
git fetch --no-tags origin "$ref"
test "$(git rev-parse FETCH_HEAD)" = "$2"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/src/scripts/staging"
# Only plain root-level files. Ignore symlinks, submodules, scripts and CI from PR.
while IFS= read -r -d '' entry; do
  name=${entry#*$'\t'}
  [[ $entry == '100644 blob '* || $entry == '100755 blob '* ]] || continue
  [[ $name =~ ^[a-zA-Z0-9_-]+\.(mjs|js|css|png|svg|webmanifest)$ || $name == cloud-app.html || $name == cloud-version.json ]] || continue
  git cat-file blob "$2:$name" > "$tmp/src/$name"
done < <(git ls-tree -z "$2")
cp scripts/build_clashperk_staging_preview.cjs "$tmp/src/scripts/"
cp scripts/staging/build.cjs "$tmp/src/scripts/staging/"
node "$tmp/src/scripts/staging/build.cjs" "$3"
(cd "$3" && sha256sum -- * | sha256sum)
