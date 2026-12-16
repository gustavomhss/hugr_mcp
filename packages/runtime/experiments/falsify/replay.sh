#!/bin/sh
set -eu
node freeze.mjs
sh check.sh
trial() {
  arm="$1"
  name="$2"
  dir="$(mktemp -d /tmp/falsify.XXXXXXXX)"
  node --experimental-strip-types run.mjs "$dir" "$arm" "$name"
  cmp "$dir/score.json" "receipts/$name.json"
}
trial h h
trial t t
trial t guarded
# Repeat the scale probes, but clock timings are historical, not deterministic assertions.
node scale.mjs > "$(mktemp)"
python3 report.py
