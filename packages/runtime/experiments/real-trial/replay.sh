#!/bin/sh
set -eu
# Run in this directory after installing the workspace and pinned servers.
dir="$(mktemp -d /tmp/hugr-real.XXXXXXXX)"
echo "Local replay directory $dir"
node ../swap-trial/stage.mjs "$dir" build
node automatic.mjs "$dir" discover
cmp receipts/request.json "$dir/auto/request.json"
cp receipts/proposals.json "$dir/auto/"
node ../swap/bind.mjs review "$dir/hosts.json" "$dir/auto"
cmp receipts/review-request.json "$dir/auto/review-request.json"
cp receipts/review.json "$dir/auto/"
node automatic.mjs "$dir" apply
cmp receipts/decisions.json "$dir/auto/decisions.json"
for arm in auto raw1 via1 raw2 via2; do
  node grade.mjs "$dir" "$arm"
  cmp "receipts/$arm.ndjson" "$dir/$arm.results"
done
node report.mjs
