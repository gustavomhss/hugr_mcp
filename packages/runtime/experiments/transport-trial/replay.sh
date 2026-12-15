#!/bin/sh
set -eu
node --input-type=module -e "import {verify} from './verify.mjs';verify()"
sh check.sh
legacy="$(mktemp -d /tmp/transport.XXXXXXXX)"
node ../identity-trial/stage.mjs "$legacy" a
node smoke.mjs "$legacy"

replay_domain() {
  domain="$1"
  n="$2"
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
}
if [ "${CI:-}" = true ];then
  replay_domain a 1 & a=$!
  replay_domain b 2 & b=$!
  replay_domain c 3 & c=$!
  wait "$a"
  wait "$b"
  wait "$c"
else
  replay_domain a 1
  replay_domain b 2
  replay_domain c 3
fi
node catalog.mjs
python3 report.py
