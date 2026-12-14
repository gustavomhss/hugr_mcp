#!/usr/bin/env bash
# Run only in a disposable Linux environment with Docker and the frozen runtime installed.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)/packages/runtime"
candidate="$PWD/providers/candidates/01-data"
test -f "$candidate/index.mjs"
test ! -e "$candidate/node_modules" && test ! -L "$candidate/node_modules"
command -v docker >/dev/null
docker info >/dev/null
scratch="$(mktemp -d)"
linked=0
cleanup() {
  if [ "$linked" -eq 1 ]; then rm "$candidate/node_modules"; fi
  rm -rf "$scratch"
}
trap cleanup EXIT
# No modification of repository manifests, lockfile or installed runtime.
npm install --prefix "$scratch" --ignore-scripts --no-audit --no-fund --no-save --save-exact \
  pg@8.23.1 mysql2@3.26.6 parquetjs-lite@0.8.7 mongodb@6.21.0 \
  @clickhouse/client@1.25.0 @aws-sdk/client-s3@3.1055.0
ln -s "$scratch/node_modules" "$candidate/node_modules"
linked=1
export HUGR_DATA_LOCAL_QUALIFY=1
node --import tsx --test "$candidate/adapters.test.mjs" "$candidate/composer.test.mjs" \
  "$candidate/transport-local.test.mjs" "$candidate/binder.test.mjs" "$candidate/drivers-local.qualify.mjs"
