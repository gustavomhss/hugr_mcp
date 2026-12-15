#!/bin/sh
set -eu
node --input-type=module -e "import {verify} from './verify.mjs';verify()"
sh check.sh
domain() {
  d="$1"
  dir="$(mktemp -d /tmp/network.XXXXXXXX)"
  node stage.mjs "$dir" "$d"
  for phase in first extended; do
    for arm in h$d t$d;do
      tag=$phase$arm
      node run.mjs "$dir" "$arm" "$phase"
      cmp "$dir/$tag/results.ndjson" "receipts/$tag.ndjson"
      case "$arm" in h*) cmp "$dir/$tag/manifest.json" "receipts/$tag.json";; esac
    done
  done
}
if [ "${CI:-}" = true ];then
  domain a & a=$!
  domain b & b=$!
  domain c & c=$!
  wait "$a"
  wait "$b"
  wait "$c"
else
  for d in a b c;do domain "$d";done
fi
node network.mjs
python3 report.py
