#!/bin/sh
set -eu
sh typecheck.sh
../../../../node_modules/.bin/tsc -p ../hybrid
../../node_modules/.bin/tsx --test ../hybrid/test.ts ../portable/test.mjs
for phase in initial change transfer reuse; do
  if [ "$phase" != reuse ]; then
    dir="$(mktemp -d /tmp/hybrid.XXXXXXXX)"
    node stage.mjs "$dir" "$phase"
  fi
  for author in h1 d1 h2 d2; do
    tag="$author"
    if [ "$phase" = transfer ]; then tag="t$author"; fi
    node grade.mjs "$dir" "$author" "$phase"
    test ! -e "$dir/$tag.startup"
    cmp "receipts/$phase-$author.ndjson" "$dir/$tag.results"
  done
done
python3 report.py
