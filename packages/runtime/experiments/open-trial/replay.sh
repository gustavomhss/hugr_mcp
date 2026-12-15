#!/bin/sh
set -eu
dir="$(mktemp -d /tmp/open.XXXXXXXX)"
node --input-type=module -e "import {verify} from './verify.mjs';verify()"
../../../../node_modules/.bin/tsc -p ../open-contract
../../node_modules/.bin/tsx --test ../open-contract/test.ts
sh check.sh
node stage.mjs "$dir"
for phase in first extended; do
  for arm in h1 d1 h2 d2; do
    node grade.mjs "$dir" "$arm" "$phase"
    tag="$phase$arm"
    cmp "receipts/$tag.ndjson" "$dir/$tag/results.ndjson"
    case "$arm" in h*) cmp "receipts/$tag.json" "$dir/$tag/manifest.json" ;; esac
  done
done
node joint.mjs "$dir"
cmp receipts/joint.json "$dir/joint.json"
python3 report.py
