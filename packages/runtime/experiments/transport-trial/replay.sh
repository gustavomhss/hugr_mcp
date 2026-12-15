#!/bin/sh
set -eu
node --input-type=module -e "import {verify} from './verify.mjs';verify()"
legacy="$(mktemp -d /tmp/transport.XXXXXXXX)"
node ../identity-trial/stage.mjs "$legacy" a
node smoke.mjs "$legacy"
n=0
for domain in a b c; do
  n=$((n+1))
  dir="$(mktemp -d /tmp/triple.XXXXXXXX)"
  node stage.mjs "$dir" "$domain"
  for phase in first extended; do
    for arm in h$n t$n d$n; do
      node run.mjs "$dir" "$arm" "$phase"
      tag="$phase$arm"
      cmp "$dir/$tag/results.ndjson" "receipts/$tag.ndjson"
      case "$arm" in h*) cmp "$dir/$tag/manifest.json" "receipts/$tag.json" ;; esac
    done
  done
done
python3 report.py
