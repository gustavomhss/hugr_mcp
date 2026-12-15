#!/bin/sh
set -eu
node --test ../portable/test.mjs
for edition in first next; do
  dir="$(mktemp -d /tmp/port.XXXXXXXX)"
  node stage.mjs "$dir" "$edition"
  for arm in hugr raw1 raw2; do
    node grade.mjs "$dir" "$arm" "$edition"
    cmp "receipts/$edition-$arm.ndjson" "$dir/$arm.results"
  done
  if [ "$edition" = first ]; then
    echo "Separate diagnostic of known unsafe decisions under false attestation"
    node trust.mjs "$dir" > "$dir/trust.json"
    cat "$dir/trust.json"
    cmp receipts/trust.json "$dir/trust.json"
  fi
done
node report.mjs
