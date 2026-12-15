#!/bin/sh
set -eu
tmp="$(mktemp -d)"
for src in submissions/*/h*; do
  target="$tmp/${src#submissions/}"
  mkdir -p "$target"
  cp "$src"/* ../hybrid/sdk.ts "$target/"
done
../../../../node_modules/.bin/tsc --noEmit --strict --target ES2022 --module ESNext \
  --moduleResolution Bundler --resolveJsonModule --skipLibCheck --typeRoots ../../node_modules/@types \
  "$tmp"/*/h*/*.ts
