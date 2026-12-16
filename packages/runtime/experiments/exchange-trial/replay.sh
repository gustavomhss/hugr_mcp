#!/bin/sh
set -eu
node freeze.mjs
node --test ../exchange/registry.test.mjs
node build.mjs --verify
node build.mjs --published --verify
dir="$(mktemp -d /tmp/exchange.XXXXXXXX)"
node run.mjs "$dir"
cmp "$dir/results.json" receipts/results.json
python3 report.py
