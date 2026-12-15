#!/bin/sh
set -eu
tmp="$(mktemp -d)"
ln -s "$(cd ../../node_modules && pwd)" "$tmp/node_modules"
for a in ha ta hb tb hc tc; do
  mkdir "$tmp/$a"
  cp "$a"/*.ts "$tmp/$a/"
  case "$a" in h*) cp ../open-contract/v2/sdk.ts "$tmp/$a/" ;; t*) cp ../transport-trial/transport.d.ts "$tmp/$a/" ;; esac
  for n in 1 2 3 4; do
    cat >> "$tmp/$a/probe.ts" <<EOF2
import * as d$n from './decision$n.js'
const test$n=(rows:import('./contract.js').Rows,input:{at:number}):import('zod').input<typeof d$n.output>=>d$n.decide(rows,input)
EOF2
  done
done
../../../../node_modules/.bin/tsc --noEmit --strict --target ES2022 --module ESNext \
  --moduleResolution Bundler --resolveJsonModule --skipLibCheck --typeRoots ../../node_modules/@types \
  "$tmp"/*/*.ts
