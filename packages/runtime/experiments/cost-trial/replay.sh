#!/bin/sh
set -eu
for phase in initial change extension; do
  dir="$(mktemp -d /tmp/cost.XXXXXXXX)"
  node stage.mjs "$dir" "$phase"
  for arm in m1 d1 m2 d2; do
    src="submissions/$phase/$arm"
    cmp tools.json "$src/tools.json"
    if [ "$arm" = m1 ] || [ "$arm" = m2 ]; then
      out="$(mktemp -d /tmp/publish.XXXXXXXX)"
      cp "$src"/generate.* "$src/tools.json" "$out/"
      if [ "$arm" = m1 ]; then
        (cd "$out" && node generate.mjs)
      else
        (cd "$out" && python3 generate.py)
      fi
      cmp "$src/manifest.json" "$out/manifest.json"
    fi
    node grade.mjs "$dir" "$arm" "$phase"
    test ! -e "$dir/$arm.startup"
    cmp "receipts/$phase-$arm.ndjson" "$dir/$arm.results"
  done
done
python3 report.py
