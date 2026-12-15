#!/bin/sh
set -eu
node --input-type=module -e "import {verify} from './verify.mjs';verify()"
(cd ../open-contract/v2 && sh sdk-test.sh)
node check-original.mjs
sh check.sh --repair
old="$(mktemp -d /tmp/idreg.XXXXXXXX)"
node ../open-trial/stage.mjs "$old"
for a in h1 h2; do
  node run.mjs "$old" "$a" regression
  cmp "$old/regression$a/results.ndjson" "receipts/regression$a.ndjson"
done
n=0
for d in a b c d; do
  n=$((n+1))
  dir="$(mktemp -d /tmp/idtrial.XXXXXXXX)"
  node stage.mjs "$dir" "$d"
  for phase in first extended; do
    for a in h$n d$n; do
      node run.mjs "$dir" "$a" "$phase"
      tag="$phase$a"
      cmp "$dir/$tag/results.ndjson" "receipts/$tag.ndjson"
      case "$a" in h*) cmp "$dir/$tag/manifest.json" "receipts/$tag.json" ;; esac
    done
  done
done
python3 report.py
