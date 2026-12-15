#!/bin/sh
set -eu
tmp="$(mktemp -d)"
ln -s "$(cd ../../node_modules && pwd)" "$tmp/node_modules"
for a in h1 h2 h3 t1 t2 t3 d1 d2 d3; do
  mkdir "$tmp/$a"
  cp submissions/"$a"/*.ts ../open-contract/tools.json "$tmp/$a/"
  case "$a" in h*) cp ../open-contract/v2/sdk.ts "$tmp/$a/" ;; t*) cp transport.d.ts "$tmp/$a/" ;; esac
done
../../../../node_modules/.bin/tsc --noEmit --strict --target ES2022 --module ESNext \
  --moduleResolution Bundler --resolveJsonModule --skipLibCheck --typeRoots ../../node_modules/@types \
  "$tmp"/*/*.ts
