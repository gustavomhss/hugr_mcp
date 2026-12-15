#!/bin/sh
set -eu
tmp="$(mktemp -d)"
ln -s "$(cd ../../node_modules && pwd)" "$tmp/node_modules"
for a in h1 h2 d1 d2; do
  mkdir "$tmp/$a"
  cp submissions/"$a"/*.ts ../open-contract/tools.json "$tmp/$a/"
  case "$a" in h*) cp ../open-contract/sdk.ts "$tmp/$a/" ;; esac
done
../../../../node_modules/.bin/tsc --noEmit --strict --target ES2022 --module ESNext \
  --moduleResolution Bundler --resolveJsonModule --skipLibCheck --typeRoots ../../node_modules/@types \
  "$tmp"/*/*.ts
